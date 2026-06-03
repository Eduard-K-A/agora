export type {
  AgoraSessionResponse,
  AgoraRTCTokenResponse,
  AgoraRTMTokenResponse,
  CallCustomerType,
  CallObjectionType,
  CallScorecard,
  CallScorecardRequest,
  CallSessionStatus,
  CallSpeaker,
  CallSuggestion,
  CallSuggestionRequest,
  CallAudioAnalysisRequest,
  CallAudioAnalysisResponse,
  CallTranscriptEntry,
  CallCustomerNeedCategory,
  ExtractOrderRequest,
  ExtractOrderResponse,
  LiveCallAudioSource,
  LiveConversationState,
  CreatePaymentLinkRequest,
  CreatePaymentLinkResponse,
  RealtimeSessionTokenResponse,
  SalesContext,
  SalesOrder,
  SalesOrderItem,
  ScreenContextItem
} from "../../shared/contracts";

export type Env = {
  AGORA_APP_ID?: string;
  AGORA_APP_CERTIFICATE?: string;
  AGORA_CUSTOMER_ID?: string;
  AGORA_CUSTOMER_SECRET?: string;
  GROQ_API_KEY?: string;
  PAYMONGO_SECRET_KEY?: string;
};

export type TranscriptionResponse = {
  text: string;
};
