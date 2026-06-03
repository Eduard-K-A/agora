import { contextBridge, ipcRenderer } from "electron";
import type { CreatePaymentLinkRequest, SaveCallSummaryRequest, SaveSalesOrderRequest } from "./types";

type SerializedFilePayload = {
  bytes: ArrayBuffer;
  name: string;
  type: string;
};

function isSerializedFilePayload(value: unknown): value is SerializedFilePayload {
  if (!value || typeof value !== "object") {
    return false;
  }

  const payload = value as Partial<SerializedFilePayload>;
  return payload.bytes instanceof ArrayBuffer && typeof payload.name === "string" && typeof payload.type === "string";
}

async function normalizeFilePayload(file: Blob | SerializedFilePayload, mimeType?: string): Promise<SerializedFilePayload> {
  if (isSerializedFilePayload(file)) {
    return file;
  }

  const resolvedType = mimeType || file.type || "audio/webm";
  const bytes = await file.arrayBuffer();
  return {
    bytes,
    name:
      file instanceof File && file.name
        ? file.name
        : resolvedType.startsWith("audio/")
          ? resolvedType.includes("wav")
            ? "call.wav"
            : resolvedType.includes("ogg")
              ? "call.ogg"
              : resolvedType.includes("mp4")
                ? "call.m4a"
                : "call.webm"
          : "call.webm",
    type: resolvedType
  };
}

const bridge = {
  requestAgoraSession: (payload?: { repId?: string }) => ipcRenderer.invoke("agora:create-session", payload),
  minimizeOverlay: () => ipcRenderer.invoke("overlay:minimize"),
  hideOverlay: () => ipcRenderer.invoke("overlay:minimize"),
  resizeOverlay: (width: number, height: number) => ipcRenderer.invoke("overlay:resize-content", width, height),
  setOverlayOpacity: (opacity: number) => ipcRenderer.invoke("overlay:set-opacity", opacity),
  getInventoryContext: (text: string) => ipcRenderer.invoke("business:get-inventory-context", text),
  saveCallSummary: (payload: SaveCallSummaryRequest) => ipcRenderer.invoke("business:save-call-summary", payload),
  saveSalesOrder: (payload: SaveSalesOrderRequest) => ipcRenderer.invoke("business:save-sales-order", payload),
  requestCallSuggestion: (payload: unknown) => ipcRenderer.invoke("ai:call-suggest", payload),
  requestCallSummary: (payload: unknown) => ipcRenderer.invoke("ai:call-summary", payload),
  extractOrder: (payload: unknown) => ipcRenderer.invoke("ai:extract-order", payload),
  createPaymentLink: (payload: CreatePaymentLinkRequest) => ipcRenderer.invoke("payment:create-link", payload),
  saveQrCode: (fileName: string, base64Data: string) => ipcRenderer.invoke("payment:save-qr", fileName, base64Data),
  requestTranscription: async (payload: { file: Blob | SerializedFilePayload; mimeType?: string }) =>
    ipcRenderer.invoke("ai:transcribe", { file: await normalizeFilePayload(payload.file, payload.mimeType) }),
  requestLiveCallAnalysis: async (payload: { file: Blob | SerializedFilePayload; mimeType?: string; [key: string]: unknown }) =>
    ipcRenderer.invoke("ai:call-ingest", {
      ...payload,
      file: await normalizeFilePayload(payload.file, payload.mimeType)
    })
};

contextBridge.exposeInMainWorld("elySales", bridge);
