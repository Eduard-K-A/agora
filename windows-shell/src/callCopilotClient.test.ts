import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  requestCallSuggestion,
  requestCallSummary,
  requestLiveCallAnalysis,
  requestTranscription
} from "./callCopilotClient";

describe("callCopilotClient", () => {
  const requestCallSuggestionMock = vi.fn();
  const requestCallSummaryMock = vi.fn();
  const requestLiveCallAnalysisMock = vi.fn();
  const requestTranscriptionMock = vi.fn();

  beforeEach(() => {
    requestCallSuggestionMock.mockReset();
    requestCallSummaryMock.mockReset();
    requestLiveCallAnalysisMock.mockReset();
    requestTranscriptionMock.mockReset();

    vi.stubGlobal("window", {
      elySales: {
        requestCallSuggestion: requestCallSuggestionMock,
        requestCallSummary: requestCallSummaryMock,
        requestLiveCallAnalysis: requestLiveCallAnalysisMock,
        requestTranscription: requestTranscriptionMock
      }
    });
  });

  it("requests a call suggestion through the Electron bridge", async () => {
    requestCallSuggestionMock.mockResolvedValue({
      objectionType: "price",
      buyingSignal: false,
      confidence: 0.86,
      customerType: "price_sensitive_lead",
      customerTypeConfidence: 0.86,
      customerIntent: "Understand whether value justifies the cost.",
      recommendedInfo: "Connect price to saved time and avoided manual work.",
      persuasionTip: "Anchor on measurable value before discussing discounts.",
      whisper: "Acknowledge the price concern, then reframe around saved time.",
      sayThis: "Totally fair. If the value lines up, I can help you choose the right package and move forward today.",
      nextAction: "Ask what budget range would make this easier to approve.",
      nextQuestion: "What budget range would make this easier to approve?",
      empathyLine: "Totally fair.",
      closingMove: "Reframe value, then move to a concrete next step.",
      reason: "test"
    });

    const suggestion = await requestCallSuggestion({
      mode: "call_copilot",
      latestUtterance: "that price is too high",
      recentTranscript: [],
      screenContext: [],
      salesContext: {
        companyName: "Ely Sales Agent",
        productName: "Ely Sales Agent",
        industry: "B2B software",
        prospectName: "Prospect",
        dealStage: "discovery",
        repGoal: "move the customer to a clear next step",
        targetCloseStep: "book a demo",
        knownObjections: ["price"],
        notes: "Prototype test call",
        tone: "concise, warm, confident"
      }
    });

    expect(suggestion.objectionType).toBe("price");
    expect(requestCallSuggestionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        latestUtterance: "that price is too high",
        mode: "call_copilot"
      })
    );
  });

  it("requests a live call analysis through the Electron bridge", async () => {
    requestLiveCallAnalysisMock.mockResolvedValue({
      transcriptText: "the price is too high",
      source: "system",
      speaker: "customer",
      speakerConfidence: 0.91,
      reason: "The transcript reads like a prospect objection.",
      ignored: false,
      transcriptEntry: {
        speaker: "customer",
        text: "the price is too high",
        timestampISO: "2026-05-27T04:00:00.000Z"
      },
      suggestion: {
        objectionType: "price",
        buyingSignal: false,
        confidence: 0.86,
        customerType: "price_sensitive_lead",
        customerTypeConfidence: 0.86,
        customerIntent: "Understand whether value justifies the cost.",
        recommendedInfo: "Connect price to saved time and avoided manual work.",
        persuasionTip: "Anchor on measurable value before discussing discounts.",
        empathyLine: "Totally fair.",
        whisper: "Acknowledge the price concern, then reframe around saved time.",
        sayThis: "Totally fair. If the value lines up, I can help you choose the right package and move forward today.",
        nextQuestion: "What budget range would make this easier to approve?",
        nextAction: "Ask what budget range would make this easier to approve.",
        closingMove: "Reframe value, then move to a concrete next step.",
        reason: "The customer raised a price concern."
      }
    });

    const analysis = await requestLiveCallAnalysis({
      source: "system",
      file: new Blob(["x".repeat(2048)]),
      recentTranscript: [],
      screenContext: [],
      salesContext: {
        companyName: "Ely Sales Agent",
        productName: "Ely Sales Agent",
        industry: "B2B software",
        prospectName: "Prospect",
        dealStage: "discovery",
        repGoal: "move the customer to a clear next step",
        targetCloseStep: "book a demo",
        knownObjections: ["price"],
        notes: "Prototype test call",
        tone: "concise, warm, confident"
      }
    });

    expect(analysis.speaker).toBe("customer");
    expect(requestLiveCallAnalysisMock).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "system",
        file: expect.any(Blob)
      })
    );
    expect((requestLiveCallAnalysisMock.mock.calls[0]?.[0].file as Blob).size).toBeGreaterThan(0);
  });

  it("requests audio transcription through the Electron bridge", async () => {
    requestTranscriptionMock.mockResolvedValue({ text: "hello there" });

    const transcription = await requestTranscription({
      file: new Blob(["x".repeat(2048)]),
    });

    expect(transcription.text).toBe("hello there");
    expect(requestTranscriptionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        file: expect.any(Blob)
      })
    );
    expect((requestTranscriptionMock.mock.calls[0]?.[0].file as Blob).size).toBeGreaterThan(0);
  });

  it("requests the call summary through the Electron bridge", async () => {
    requestCallSummaryMock.mockResolvedValue({
      summary: "The customer asked about pricing and next steps.",
      objections: ["price"],
      buyingSignals: ["asked about next steps"],
      scriptsUsed: [],
      recommendedFollowUp: "Send pricing options and schedule a follow-up.",
      repCoaching: "Confirm quantity before quoting."
    });

    const summary = await requestCallSummary({
      recentTranscript: [
        { speaker: "customer", text: "How much for 20 scanners?", timestampISO: "2026-05-27T04:00:00.000Z" }
      ]
    });

    expect(summary.summary).toContain("pricing");
    expect(requestCallSummaryMock).toHaveBeenCalledWith({
      recentTranscript: [
        { speaker: "customer", text: "How much for 20 scanners?", timestampISO: "2026-05-27T04:00:00.000Z" }
      ]
    });
  });
});
