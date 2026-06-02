import { describe, expect, it } from "vitest";
import {
  clampOverlayOpacity,
  formatElapsedCallTime,
  getConnectionHealth,
  hasActiveSessionContent,
  type ConnectionSourceState
} from "./overlaySession";

describe("overlay session controls", () => {
  it("formats elapsed call time as MM:SS", () => {
    expect(formatElapsedCallTime(0)).toBe("00:00");
    expect(formatElapsedCallTime(9)).toBe("00:09");
    expect(formatElapsedCallTime(75)).toBe("01:15");
    expect(formatElapsedCallTime(3599)).toBe("59:59");
  });

  it("clamps overlay opacity to Electron's usable range", () => {
    expect(clampOverlayOpacity(0.1)).toBe(0.35);
    expect(clampOverlayOpacity(0.72)).toBe(0.72);
    expect(clampOverlayOpacity(1.2)).toBe(1);
  });

  it("maps source states to traffic-light health", () => {
    expect(getConnectionHealth("active")).toEqual({ tone: "connected", label: "Connected", color: "#16a34a" });
    expect(getConnectionHealth("starting")).toEqual({ tone: "connecting", label: "Connecting", color: "#f59e0b" });

    const disconnectedStates: ConnectionSourceState[] = ["idle", "blocked", "error"];
    for (const state of disconnectedStates) {
      expect(getConnectionHealth(state).tone).toBe("disconnected");
    }
  });

  it("detects whether clear session has visible content to remove", () => {
    expect(hasActiveSessionContent({ transcriptCount: 0, hasSuggestion: false, hasSummary: false, hasError: false })).toBe(false);
    expect(hasActiveSessionContent({ transcriptCount: 1, hasSuggestion: false, hasSummary: false, hasError: false })).toBe(true);
    expect(hasActiveSessionContent({ transcriptCount: 0, hasSuggestion: true, hasSummary: false, hasError: false })).toBe(true);
    expect(hasActiveSessionContent({ transcriptCount: 0, hasSuggestion: false, hasSummary: true, hasError: false })).toBe(true);
    expect(hasActiveSessionContent({ transcriptCount: 0, hasSuggestion: false, hasSummary: false, hasError: true })).toBe(true);
  });
});
