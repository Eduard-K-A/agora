import { app, BrowserWindow, Menu, Tray, ipcMain, session, desktopCapturer } from "electron";
import fs from "node:fs";
import path from "node:path";
import { createPayMongoPaymentLink } from "./paymongoClient";
import { getInventoryContextForText, resolveBusinessStockDatabasePath, saveCallSummaryToSqlite, saveSalesOrderToSqlite } from "./sqliteBusinessData";
import type { AgoraSessionResponse, CreatePaymentLinkRequest, SaveCallSummaryRequest, SaveSalesOrderRequest } from "./types";
import { buildCallAudioAnalysis, buildCallScorecard, buildCallSuggestion, extractOrderFromTranscript } from "../../worker/src/callCopilot";
import { createAgoraSessionTokens } from "../../worker/src/agoraToken";
import { transcribeAudio } from "../../worker/src/transcribe";
import type { CallAudioAnalysisRequest, CallScorecardRequest, CallSuggestionRequest, ExtractOrderRequest } from "./types";

let overlayWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

type SerializedFilePayload = {
  bytes: ArrayBuffer;
  name: string;
  type: string;
};

type Env = {
  GROQ_API_KEY?: string;
  AGORA_APP_ID?: string;
  AGORA_APP_CERTIFICATE?: string;
  PAYMONGO_SECRET_KEY?: string;
};

function loadDevVarsFromFile(filePath: string) {
  if (!fs.existsSync(filePath)) {
    return;
  }

  const contents = fs.readFileSync(filePath, "utf8");
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed.slice(separatorIndex + 1).trim();
    if (key && !process.env[key]) {
      process.env[key] = value;
    }
  }
}

function loadDevelopmentEnv() {
  if (app.isPackaged) {
    return;
  }

  const candidatePaths = [
    path.resolve(app.getAppPath(), "..", "worker", ".dev.vars"),
    path.resolve(process.cwd(), "worker", ".dev.vars"),
    path.resolve(__dirname, "../../worker/.dev.vars")
  ];

  for (const candidate of candidatePaths) {
    loadDevVarsFromFile(candidate);
  }
}

function getGroqEnv(): Env {
  return {
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    AGORA_APP_ID: process.env.AGORA_APP_ID,
    AGORA_APP_CERTIFICATE: process.env.AGORA_APP_CERTIFICATE,
    PAYMONGO_SECRET_KEY: process.env.PAYMONGO_SECRET_KEY
  };
}

function resolveExportsDirectory(): string {
  return path.resolve(path.dirname(resolveBusinessStockDatabasePath()), "..", "exports");
}

function sanitizeFileName(fileName: string): string {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, "-").replace(/-+/g, "-").slice(0, 120) || "qr-payment.png";
}

async function saveQrCodeToDisk(fileName: string, base64Data: string): Promise<string> {
  const qrDirectory = path.join(resolveExportsDirectory(), "qr-codes");
  await fs.promises.mkdir(qrDirectory, { recursive: true });

  const normalized = base64Data.includes(",") ? base64Data.split(",").pop() ?? "" : base64Data;
  const targetPath = path.join(qrDirectory, sanitizeFileName(fileName));
  await fs.promises.writeFile(targetPath, Buffer.from(normalized, "base64"));
  return targetPath;
}

function fileFromPayload(payload: SerializedFilePayload): File {
  return new File([payload.bytes], payload.name, { type: payload.type });
}

function hideOverlayWindow() {
  overlayWindow?.hide();
}

function configureDisplayMediaHandler() {
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    console.log(`[Main] setDisplayMediaRequestHandler invoked. request.audioRequested: ${request.audioRequested}, videoRequested: ${request.videoRequested}`);
    if (!request.audioRequested) {
      console.warn("[Main] Audio not requested in display media request.");
      callback({});
      return;
    }

    desktopCapturer.getSources({ types: ["screen"] })
      .then((sources) => {
        console.log(`[Main] desktopCapturer found ${sources.length} screen sources.`);
        const primarySource = sources[0];
        if (!primarySource) {
          console.warn("[Main] No screen sources found for display media capture.");
          callback({});
          return;
        }
        console.log(`[Main] Using primary source: ${primarySource.name} (id: ${primarySource.id}) for loopback.`);
        callback({
          video: primarySource,
          audio: "loopback"
        });
      })
      .catch((err) => {
        console.error("[Main] Error getting sources from desktopCapturer:", err);
        callback({});
      });
  });
}

function restoreOverlayWindow() {
  if (!overlayWindow) {
    createOverlayWindow();
    return;
  }

  overlayWindow.show();
  overlayWindow.focus();
}

function createTray() {
  if (tray) return;

  const icon = [
    path.join(app.getAppPath(), "src/assets/tray-icon.png"),
    path.join(__dirname, "../../src/assets/tray-icon.png"),
    path.join(process.resourcesPath, "assets/tray-icon.png")
  ].find((candidate) => fs.existsSync(candidate));

  if (!icon) {
    throw new Error("Tray icon not found at src/assets/tray-icon.png");
  }

  tray = new Tray(icon);
  tray.setToolTip("Ely Sales Agent");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Show Ely Sales Agent", click: restoreOverlayWindow },
      { type: "separator" },
      {
        label: "Quit",
        click: () => {
          isQuitting = true;
          app.quit();
        }
      }
    ])
  );
  tray.on("click", restoreOverlayWindow);
  tray.on("double-click", restoreOverlayWindow);
}

function createOverlayWindow() {
  const preloadPath = path.join(__dirname, "../preload/index.js");
  const overlayPath = path.join(__dirname, "../renderer/overlay.html");

  overlayWindow = new BrowserWindow({
    width: 420,
    height: 760,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    minWidth: 360,
    minHeight: 560,
    webPreferences: {
      preload: preloadPath
    }
  });

  overlayWindow.setMenuBarVisibility(false);
  overlayWindow.on("close", (event) => {
    if (isQuitting) return;

    event.preventDefault();
    overlayWindow?.show();
  });

  if (!app.isPackaged) {
    const devUrl = process.env.ELECTRON_RENDERER_URL 
      ? `${process.env.ELECTRON_RENDERER_URL}/overlay.html`
      : "http://localhost:5173/overlay.html";
    overlayWindow.loadURL(devUrl);
    return;
  }

  overlayWindow.loadFile(overlayPath);
}

ipcMain.handle("overlay:minimize", () => {
  hideOverlayWindow();
});

ipcMain.handle("overlay:resize-content", (_event, width: number, height: number) => {
  if (!overlayWindow) return;

  const nextWidth = Math.max(360, Math.ceil(width));
  const nextHeight = Math.max(240, Math.ceil(height));
  overlayWindow.setContentSize(nextWidth, nextHeight);
});

ipcMain.handle("overlay:set-opacity", (_event, opacity: number) => {
  if (!overlayWindow) return;

  const nextOpacity = Math.min(1, Math.max(0.35, opacity));
  overlayWindow.setOpacity(nextOpacity);
});

ipcMain.handle("business:get-inventory-context", (_event, text: string) => {
  return getInventoryContextForText(text);
});

ipcMain.handle("business:save-call-summary", (_event, payload: SaveCallSummaryRequest) => {
  return saveCallSummaryToSqlite(payload);
});

ipcMain.handle("business:save-sales-order", (_event, payload: SaveSalesOrderRequest) => {
  return saveSalesOrderToSqlite(payload);
});

ipcMain.handle("agora:create-session", (_event, payload?: { repId?: string }): AgoraSessionResponse => {
  return createAgoraSessionTokens(getGroqEnv(), {
    repId: payload?.repId
  });
});

ipcMain.handle("ai:call-suggest", async (_event, payload: CallSuggestionRequest) => {
  return buildCallSuggestion(payload, getGroqEnv());
});

ipcMain.handle("ai:call-summary", async (_event, payload: CallScorecardRequest) => {
  return buildCallScorecard(payload, getGroqEnv());
});

ipcMain.handle("ai:extract-order", async (_event, payload: ExtractOrderRequest) => {
  return extractOrderFromTranscript(payload, getGroqEnv());
});

ipcMain.handle("ai:transcribe", async (_event, payload: { file: SerializedFilePayload }) => {
  return transcribeAudio(fileFromPayload(payload.file), getGroqEnv());
});

ipcMain.handle("ai:call-ingest", async (_event, payload: CallAudioAnalysisRequest & { file: SerializedFilePayload }) => {
  return buildCallAudioAnalysis(
    {
      ...payload,
      file: fileFromPayload(payload.file)
    },
    getGroqEnv()
  );
});

ipcMain.handle("payment:create-link", async (_event, payload: CreatePaymentLinkRequest) => {
  return createPayMongoPaymentLink(payload, getGroqEnv().PAYMONGO_SECRET_KEY);
});

ipcMain.handle("payment:save-qr", async (_event, fileName: string, base64Data: string) => {
  return saveQrCodeToDisk(fileName, base64Data);
});

app.whenReady().then(() => {
  loadDevelopmentEnv();
  configureDisplayMediaHandler();
  createTray();
  createOverlayWindow();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createOverlayWindow();
  }
});

app.on("window-all-closed", () => {
  if (isQuitting || process.platform !== "darwin") {
    app.quit();
  }
});
