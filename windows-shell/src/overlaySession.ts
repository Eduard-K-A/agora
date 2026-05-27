import type { LiveAudioSourceStatus } from "./liveAudioCapture";

export type ConnectionSourceState = LiveAudioSourceStatus | "connecting" | "connected" | "disconnected";
export type ConnectionTone = "connected" | "connecting" | "disconnected";

export type ConnectionHealth = {
  tone: ConnectionTone;
  label: string;
  color: string;
};

export function formatElapsedCallTime(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

export function clampOverlayOpacity(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(1, Math.max(0.35, Number(value.toFixed(2))));
}

export function getConnectionHealth(state: ConnectionSourceState): ConnectionHealth {
  if (state === "active" || state === "connected") {
    return { tone: "connected", label: "Connected", color: "#16a34a" };
  }

  if (state === "starting" || state === "connecting") {
    return { tone: "connecting", label: "Connecting", color: "#f59e0b" };
  }

  return { tone: "disconnected", label: "Disconnected", color: "#dc2626" };
}

export function hasActiveSessionContent(input: {
  transcriptCount: number;
  hasSuggestion: boolean;
  hasSummary: boolean;
  hasError: boolean;
}): boolean {
  return input.transcriptCount > 0 || input.hasSuggestion || input.hasSummary || input.hasError;
}
