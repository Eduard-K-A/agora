export function splitIntoSentences(text: string): string[] {
  const normalized = text
    .replace(/\r\n/g, "\n")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) {
    return [];
  }

  const segments =
    normalized.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [normalized];

  return segments
    .map((segment) => segment.trim())
    .filter(Boolean);
}
