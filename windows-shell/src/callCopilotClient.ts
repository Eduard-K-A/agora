import type {
  CallAudioAnalysisResponse,
  CreatePaymentLinkRequest,
  CreatePaymentLinkResponse,
  ExtractOrderRequest,
  ExtractOrderResponse,
  CallScorecard,
  CallSuggestion,
  CallTranscriptEntry,
  LiveConversationState,
  SalesOrder,
  SaveSalesOrderResponse,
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
  extractOrder?: (input: ExtractOrderRequest) => Promise<ExtractOrderResponse>;
  saveSalesOrder?: (input: { salesOrder: SalesOrder }) => Promise<SaveSalesOrderResponse>;
  createPaymentLink?: (input: CreatePaymentLinkRequest) => Promise<CreatePaymentLinkResponse>;
  saveQrCode?: (fileName: string, base64Data: string) => Promise<string>;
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

export async function extractOrderFromTranscript(input: ExtractOrderRequest): Promise<ExtractOrderResponse> {
  const bridge = getBridge();
  if (bridge?.extractOrder) {
    return bridge.extractOrder(input);
  }
  throw new Error("Ely Sales bridge is unavailable.");
}

export async function saveSalesOrder(input: { salesOrder: SalesOrder }): Promise<SaveSalesOrderResponse> {
  const bridge = getBridge();
  if (bridge?.saveSalesOrder) {
    return bridge.saveSalesOrder(input);
  }
  throw new Error("Ely Sales bridge is unavailable.");
}

export async function createPaymentLink(input: CreatePaymentLinkRequest): Promise<CreatePaymentLinkResponse> {
  const bridge = getBridge();
  if (bridge?.createPaymentLink) {
    return bridge.createPaymentLink(input);
  }
  throw new Error("Ely Sales bridge is unavailable.");
}

export async function saveQrCode(fileName: string, base64Data: string): Promise<string> {
  const bridge = getBridge();
  if (bridge?.saveQrCode) {
    return bridge.saveQrCode(fileName, base64Data);
  }
  throw new Error("Ely Sales bridge is unavailable.");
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
