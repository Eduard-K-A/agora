import { describe, expect, it } from "vitest";
import { splitIntoSentences } from "./sentenceUtils";

describe("splitIntoSentences", () => {
  it("returns one sentence for plain text", () => {
    expect(splitIntoSentences("We need pricing")).toEqual(["We need pricing"]);
  });

  it("splits a batched customer utterance into separate sentences", () => {
    expect(splitIntoSentences("We need pricing. Can you send the details? Thanks!")).toEqual([
      "We need pricing.",
      "Can you send the details?",
      "Thanks!"
    ]);
  });

  it("ignores extra whitespace and blank input", () => {
    expect(splitIntoSentences("  \n  ")).toEqual([]);
    expect(splitIntoSentences("We need pricing.\n\nCan you help?")).toEqual([
      "We need pricing.",
      "Can you help?"
    ]);
  });
});
