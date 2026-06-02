import type {
  CallAudioAnalysisResponse,
  CallScorecard,
  CallSuggestion,
  CallTranscriptEntry,
  LiveConversationState,
  ScreenContextItem
} from "./types";

type ElySalesBridge = {
  requestCallSuggestion?: (input: {
    mode: "direct_coaching" | "call_copilot";
    latestUtterance: string;
    recentTranscript: CallTranscriptEntry[];
    screenContext: ScreenContextItem[];
    salesContext: Record<string, unknown>;
    conversationState?: LiveConversationState | null;
  }) => Promise<CallSuggestion>;
  requestCallSummary?: (input: {
    recentTranscript: CallTranscriptEntry[];
  }) => Promise<CallScorecard>;
  requestLiveCallAnalysis?: (input: {
    source: "mic" | "system";
    file: Blob;
    mimeType?: string;
    recentTranscript: CallTranscriptEntry[];
    screenContext: ScreenContextItem[];
    salesContext: Record<string, unknown>;
    conversationState?: LiveConversationState | null;
  }) => Promise<CallAudioAnalysisResponse>;
  requestTranscription?: (input: {
    file: Blob;
    mimeType?: string;
  }) => Promise<{ text: string }>;
};

function getBridge(): ElySalesBridge | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }

  return (window as Window & { elySales?: ElySalesBridge }).elySales;
}

export async function requestCallSuggestion(input: {
  mode: "direct_coaching" | "call_copilot";
  latestUtterance: string;
  recentTranscript: CallTranscriptEntry[];
  screenContext: ScreenContextItem[];
  salesContext: Record<string, unknown>;
  conversationState?: LiveConversationState | null;
}): Promise<CallSuggestion> {
  const bridge = getBridge();
  if (bridge?.requestCallSuggestion) {
    return bridge.requestCallSuggestion({
      mode: input.mode,
      latestUtterance: input.latestUtterance,
      recentTranscript: input.recentTranscript,
      screenContext: input.screenContext,
      salesContext: input.salesContext,
      conversationState: input.conversationState ?? undefined
    });
  }
  throw new Error("Ely Sales bridge is unavailable.");
}

export async function requestCallSummary(input: {
  recentTranscript: CallTranscriptEntry[];
}): Promise<CallScorecard> {
  const bridge = getBridge();
  if (bridge?.requestCallSummary) {
    return bridge.requestCallSummary({
      recentTranscript: input.recentTranscript
    });
  }
  throw new Error("Ely Sales bridge is unavailable.");
}

export async function requestScorecard(input: {
  recentTranscript: CallTranscriptEntry[];
}): Promise<CallScorecard> {
  return requestCallSummary(input);
}

export async function requestLiveCallAnalysis(input: {
  source: "mic" | "system";
  file: Blob;
  mimeType?: string;
  recentTranscript: CallTranscriptEntry[];
  screenContext: ScreenContextItem[];
  salesContext: Record<string, unknown>;
  conversationState?: LiveConversationState | null;
}): Promise<CallAudioAnalysisResponse> {
  const bridge = getBridge();
  if (bridge?.requestLiveCallAnalysis) {
    return bridge.requestLiveCallAnalysis({
      source: input.source,
      file: input.file,
      mimeType: input.mimeType,
      recentTranscript: input.recentTranscript,
      screenContext: input.screenContext,
      salesContext: input.salesContext,
      conversationState: input.conversationState ?? undefined
    });
  }
  throw new Error("Ely Sales bridge is unavailable.");
}

export async function requestTranscription(input: {
  file: Blob;
  mimeType?: string;
}): Promise<{ text: string }> {
  const bridge = getBridge();
  if (bridge?.requestTranscription) {
    return bridge.requestTranscription({
      file: input.file,
      mimeType: input.mimeType
    });
  }
  throw new Error("Ely Sales bridge is unavailable.");
}
