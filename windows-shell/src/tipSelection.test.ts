import { describe, expect, it } from "vitest";
import { selectPrimaryResponse } from "./tipSelection";

describe("selectPrimaryResponse", () => {
  it("prefers the rep-facing sayThis field", () => {
    expect(
      selectPrimaryResponse({
        objectionType: "none",
        buyingSignal: false,
        confidence: 0.5,
        customerType: "unknown",
        customerTypeConfidence: 0.5,
        customerIntent: "Understand the problem",
        recommendedInfo: "Share the product overview",
        persuasionTip: "Keep it short",
        empathyLine: "That makes sense",
        whisper: "Ask one clarifying question.",
        sayThis: "Say this",
        nextQuestion: "What matters most?",
        nextAction: "Book a follow-up",
        closingMove: "Close the loop",
        reason: "test"
      })
    ).toBe("Say this");
  });

  it("falls back through the remaining fields in order", () => {
    expect(
      selectPrimaryResponse({
        objectionType: "none",
        buyingSignal: false,
        confidence: 0.5,
        customerType: "unknown",
        customerTypeConfidence: 0.5,
        customerIntent: "Understand the problem",
        recommendedInfo: "Share the product overview",
        persuasionTip: "Keep it short",
        empathyLine: "That makes sense",
        whisper: "   ",
        sayThis: "Lead with the value proposition.",
        nextQuestion: "What matters most?",
        nextAction: "Book a follow-up",
        closingMove: "Close the loop",
        reason: "test"
      })
    ).toBe("Lead with the value proposition.");
  });

  it("returns an empty string when no rep-facing text is available", () => {
    expect(
      selectPrimaryResponse({
        objectionType: "none",
        buyingSignal: false,
        confidence: 0.5,
        customerType: "unknown",
        customerTypeConfidence: 0.5,
        customerIntent: "",
        recommendedInfo: "",
        persuasionTip: "",
        empathyLine: "",
        whisper: "   ",
        sayThis: "   ",
        nextQuestion: "",
        nextAction: "",
        closingMove: "",
        reason: "test"
      })
    ).toBe("");
  });
});
