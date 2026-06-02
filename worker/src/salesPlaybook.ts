import type { CallObjectionType } from "./types";

export type PlaybookEntry = {
  objectionType: CallObjectionType;
  scriptId: string;
  whisper: string;
  sayThis: string;
  nextAction: string;
};

export const salesPlaybook: PlaybookEntry[] = [
  {
    objectionType: "price",
    scriptId: "price-reframe",
    whisper: "Acknowledge the price concern, then reframe around value and the next decision step.",
    sayThis: "Totally fair. If the value is there, I can help you confirm the right package and move forward from here.",
    nextAction: "Ask what budget range would make this easier to approve."
  },
  {
    objectionType: "timing",
    scriptId: "timing-urgency",
    whisper: "Confirm the timing concern, then convert it into a concrete follow-up date or trigger.",
    sayThis: "That makes sense. If timing is the only blocker, I can set a follow-up and keep the buying path open.",
    nextAction: "Probe for a concrete trigger or deadline."
  },
  {
    objectionType: "competitor",
    scriptId: "competitor-differentiate",
    whisper: "Stay calm, compare on outcomes, not features, and keep the conversation moving.",
    sayThis: "That’s helpful context. If I can show you where we fit best, I’d like to earn your business and move the deal forward.",
    nextAction: "Surface the evaluation criteria before positioning the product."
  },
  {
    objectionType: "none",
    scriptId: "next-step",
    whisper: "Keep momentum and move the call to a clear commercial next step.",
    sayThis: "That sounds promising. Let’s map the next step now so we can keep this moving toward a decision.",
    nextAction: "Ask for the next concrete action."
  }
];
