import type { CallSuggestion } from "./types";

export function selectPrimaryResponse(suggestion: CallSuggestion): string {
  const candidates = [
    suggestion.sayThis,
    suggestion.whisper,
    suggestion.nextAction,
    suggestion.recommendedInfo,
    suggestion.customerIntent
  ];

  const selected = candidates.find((value) => value.trim().length > 0);
  return selected ?? "";
}
