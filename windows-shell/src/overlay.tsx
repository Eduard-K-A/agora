import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import ElyIcon from "./assets/ElyIcon.png";
import {
  createPaymentLink,
  extractOrderFromTranscript,
  requestCallSuggestion,
  requestCallSummary,
  requestTranscription,
  saveQrCode,
  saveSalesOrder
} from "./callCopilotClient";
import { createAgoraSignalingSession } from "./agoraSignaling";
import { createAgoraVoiceSession, type AgoraVoiceSession } from "./agoraVoice";
import {
  createTranscriptEntry,
  startLiveAudioCapture,
  type LiveAudioCaptureSession,
  type LiveAudioCaptureStatus,
  type LiveAudioChunk,
  type LiveAudioSourceStatus
} from "./liveAudioCapture";
import {
  clampOverlayOpacity,
  formatElapsedCallTime,
  getConnectionHealth,
  hasActiveSessionContent,
  type ConnectionSourceState
} from "./overlaySession";
import { selectPrimaryResponse } from "./tipSelection";
import type {
  CallCustomerType,
  CallScorecard,
  CallSuggestion,
  CallTranscriptEntry,
  AgoraSessionResponse,
  LiveConversationState,
  SaveCallSummaryRequest,
  SaveCallSummaryResponse,
  SaveSalesOrderResponse,
  SalesOrder,
  ScreenContextItem
} from "./types";

type ElySalesBridge = {
  requestAgoraSession?: (payload?: { repId?: string }) => Promise<AgoraSessionResponse>;
  hideOverlay?: () => Promise<void>;
  resizeOverlay?: (width: number, height: number) => Promise<void>;
  setOverlayOpacity?: (opacity: number) => Promise<void>;
  getInventoryContext?: (text: string) => Promise<ScreenContextItem[]>;
  saveCallSummary?: (payload: SaveCallSummaryRequest) => Promise<SaveCallSummaryResponse>;
};

declare global {
  interface Window {
    elySales?: ElySalesBridge;
  }
}

type VoiceState = "idle" | "starting" | "listening" | "transcribing" | "suggesting" | "summarizing" | "error";
type UIState = "DASHBOARD" | "BUBBLE_LISTENING" | "BUBBLE_EXPANDED";
type MainPanelView = "coaching" | "transcript" | "summary" | "order";
type PaymentQrState = {
  checkoutUrl: string;
  referenceNumber: string;
  qrCodeBase64: string;
  savedPath?: string;
  testUrl?: string;
};
type AppRegionStyle = React.CSSProperties & {
  WebkitAppRegion?: "drag" | "no-drag";
};

const dragRegionStyle: AppRegionStyle = {
  WebkitAppRegion: "drag"
};

const noDragRegionStyle: AppRegionStyle = {
  WebkitAppRegion: "no-drag"
};

const initialCaptureStatus: LiveAudioCaptureStatus = {
  mic: "idle",
  system: "idle",
  warnings: []
};

const customerTypeLabels: Record<CallCustomerType, string> = {
  buyer: "Buyer",
  inquirer: "Inquirer",
  price_sensitive_lead: "Price-sensitive lead",
  comparison_shopper: "Comparison shopper",
  needs_approval_lead: "Needs-approval lead",
  timing_constrained_lead: "Timing-constrained lead",
  support_existing_customer: "Existing customer",
  not_qualified: "Not qualified",
  unknown: "Unknown"
};

function statusColor(status: LiveAudioSourceStatus): string {
  if (status === "active") return "#16a34a";
  if (status === "starting") return "#b45309";
  if (status === "blocked" || status === "error") return "#dc2626";
  return "#6b7280";
}

function speakerLabel(entry: CallTranscriptEntry): string {
  if (entry.speaker === "agent") return "Rep";
  if (entry.speaker === "customer") return "Customer";
  return "Unknown";
}

function formatCurrency(cents: number): string {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP"
  }).format(cents / 100);
}

function recalculateSalesOrder(order: SalesOrder): SalesOrder {
  const items = order.items.map((item) => {
    const quantity = Math.max(1, Math.round(item.quantity));
    const unitPriceCents = Math.max(0, Math.round(item.unitPriceCents));
    return {
      ...item,
      quantity,
      unitPriceCents,
      subtotalCents: quantity * unitPriceCents
    };
  });
  const subtotalCents = items.reduce((sum, item) => sum + item.subtotalCents, 0);
  return {
    ...order,
    items,
    subtotalCents,
    totalCents: subtotalCents
  };
}

function CaptureStatusBadge({ label, status }: { label: string; status: LiveAudioSourceStatus }) {
  const isLoading = status === "starting";
  const isError = status === "blocked" || status === "error";
  const isActive = status === "active";

  return (
    <div
      className={`capture-status${isLoading ? " is-loading" : ""}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 7,
        minHeight: 29,
        padding: "6px 10px",
        borderRadius: 999,
        background: isError
          ? "rgba(254,226,226,0.72)"
          : isLoading
            ? "rgba(254,243,199,0.66)"
            : "rgba(255,255,255,0.9)",
        border: isError
          ? "1px solid rgba(248,113,113,0.2)"
          : "1px solid rgba(255,255,255,0.62)",
        color: "#475569",
        fontSize: 12,
        lineHeight: 1.2,
        fontWeight: 500
      }}
    >
      <span
        className="capture-status-dot"
        style={{
          width: 7,
          height: 7,
          flexShrink: 0,
          borderRadius: 999,
          background: statusColor(status),
          boxShadow: isActive
            ? "0 0 8px rgba(34,197,94,0.72)"
            : isLoading
              ? "0 0 8px rgba(245,158,11,0.38)"
              : isError
                ? "0 0 7px rgba(239,68,68,0.32)"
                : "none"
        }}
      />
      <span>{label}:</span>
      <span style={{ color: isError ? "#b91c1c" : "#334155", fontWeight: 600, textTransform: "capitalize" }}>
        {status}
      </span>
    </div>
  );
}

function ConnectionHealthDot({ label, state }: { label: string; state: ConnectionSourceState }) {
  const health = getConnectionHealth(state);

  return (
    <div
      title={`${label}: ${health.label}`}
      aria-label={`${label}: ${health.label}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        minWidth: 0,
        color: "#475569",
        fontSize: 11,
        fontWeight: 650,
        whiteSpace: "nowrap"
      }}
    >
      <span
        style={{
          width: 8,
          height: 8,
          flexShrink: 0,
          borderRadius: 999,
          background: health.color,
          boxShadow: health.tone === "connected" ? "0 0 9px rgba(22,163,74,0.62)" : "none"
        }}
      />
      <span>{label}</span>
    </div>
  );
}

function Overlay() {
  const appBridge = window.elySales;
  const shellRef = useRef<HTMLDivElement | null>(null);
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const [isListening, setIsListening] = useState(false);
  const [captureStatus, setCaptureStatus] = useState<LiveAudioCaptureStatus>(initialCaptureStatus);
  const [latestSuggestion, setLatestSuggestion] = useState<CallSuggestion | null>(null);
  const [callSummary, setCallSummary] = useState<CallScorecard | null>(null);
  const [savedSummary, setSavedSummary] = useState<SaveCallSummaryResponse | null>(null);
  const [salesOrder, setSalesOrder] = useState<SalesOrder | null>(null);
  const [originalUnitPrices, setOriginalUnitPrices] = useState<Record<string, number>>({});
  const [savedSalesOrder, setSavedSalesOrder] = useState<SaveSalesOrderResponse | null>(null);
  const [paymentQr, setPaymentQr] = useState<PaymentQrState | null>(null);
  const [isGeneratingSummary, setIsGeneratingSummary] = useState(false);
  const [isGeneratingOrder, setIsGeneratingOrder] = useState(false);
  const [isGeneratingPayment, setIsGeneratingPayment] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [transcript, setTranscript] = useState<CallTranscriptEntry[]>([]);
  const [latestUtterance, setLatestUtterance] = useState("");
  const [overlayOpacity, setOverlayOpacity] = useState(0.92);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [activeMainView, setActiveMainView] = useState<MainPanelView>("coaching");
  const [isViewMenuOpen, setIsViewMenuOpen] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [analysisDebug, setAnalysisDebug] = useState<{
    transcriptText: string;
    source: "mic" | "system";
    speaker: "agent" | "customer";
    speakerConfidence: number;
    reason: string;
    ignored: boolean;
    transcriptEntry?: CallTranscriptEntry;
  } | null>(null);

  const captureSessionRef = useRef<LiveAudioCaptureSession | null>(null);
  const agoraVoiceSessionRef = useRef<AgoraVoiceSession | null>(null);
  const agoraSignalingSessionRef = useRef<ReturnType<typeof createAgoraSignalingSession> | null>(null);
  const isListeningRef = useRef(false);
  const transcriptRef = useRef<CallTranscriptEntry[]>([]);
  const conversationStateRef = useRef<LiveConversationState | null>(null);
  const processingQueueRef = useRef<Promise<void>>(Promise.resolve());
  const customerSuggestionRequestIdRef = useRef(0);

  const salesContext = useMemo(
    () => ({
      companyName: "Ely Sales Agent",
      productName: "Ely Sales Agent",
      industry: "B2B software",
      prospectName: "Prospect",
      dealStage: "discovery",
      repGoal: "move the customer to a clear next step",
      targetCloseStep: "book a follow-up demo",
      knownObjections: [] as string[],
      notes: "Customer-only live call mode. Keep only customer turns and coach the rep toward the next step.",
      tone: "concise, warm, confident"
    }),
    []
  );

  const canListen =
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia &&
    !!navigator.mediaDevices?.getDisplayMedia;
  const transcriptPreview = useMemo(() => transcript.slice(-5), [transcript]);
  const displayedVoiceState: VoiceState =
    !isListening &&
    (voiceState === "starting" || voiceState === "listening" || voiceState === "transcribing" || voiceState === "suggesting")
      ? "idle"
      : voiceState;
  const displayedCaptureStatus: LiveAudioCaptureStatus = isListening ? captureStatus : initialCaptureStatus;
  const statusLabel =
    displayedVoiceState === "starting" || displayedVoiceState === "transcribing" || displayedVoiceState === "suggesting"
      ? "Listening"
      : displayedVoiceState === "summarizing"
        ? "Summarizing"
        : displayedVoiceState;
  const statusIsActive = displayedVoiceState !== "idle" && displayedVoiceState !== "error";
  const isListeningBusy =
    isListening && (voiceState === "starting" || voiceState === "transcribing" || voiceState === "suggesting");
  const statusPillClass =
    displayedVoiceState === "error"
      ? "status-pill is-error"
      : displayedVoiceState === "starting" ||
          displayedVoiceState === "transcribing" ||
          displayedVoiceState === "suggesting" ||
          displayedVoiceState === "summarizing"
        ? "status-pill is-processing"
        : statusIsActive
          ? "status-pill is-active"
          : "status-pill";
  const UI_STATE: UIState = !isListening
    ? "DASHBOARD"
    : latestSuggestion || callSummary || error || warnings.length > 0
      ? "BUBBLE_EXPANDED"
      : "BUBBLE_LISTENING";
  const isSphereActive = displayedCaptureStatus.mic === "active" || displayedCaptureStatus.system === "active";
  const isCustomerSpeaking = displayedCaptureStatus.system === "active";
  const workerConnectionState: ConnectionSourceState =
    displayedVoiceState === "starting" ||
    displayedVoiceState === "transcribing" ||
    displayedVoiceState === "suggesting" ||
    displayedVoiceState === "summarizing"
      ? "connecting"
      : displayedVoiceState === "error"
        ? "disconnected"
        : isListening
          ? "connected"
          : "disconnected";
  const canClearSession = hasActiveSessionContent({
    transcriptCount: transcript.length,
    hasSuggestion: !!latestSuggestion,
    hasSummary: !!callSummary,
    hasError: !!error || warnings.length > 0
  });
  const activeMainViewLabel =
    activeMainView === "coaching"
      ? "Live Coaching"
      : activeMainView === "transcript"
        ? "Call Transcript"
        : activeMainView === "summary"
          ? "Call Summary"
          : "Sales Order";
  const mainViewOptions: { id: MainPanelView; label: string }[] = [
    { id: "coaching", label: "Live Coaching" },
    { id: "transcript", label: "Call Transcript" },
    { id: "summary", label: "Call Summary" },
    { id: "order", label: "Sales Order" }
  ];

  function updateTranscript(entries: CallTranscriptEntry[]) {
    transcriptRef.current = entries;
    setTranscript(entries);
  }

  function updateCaptureStatus(status: LiveAudioCaptureStatus) {
    setCaptureStatus(status);
  }

  function handleHideWindow() {
    void appBridge?.hideOverlay?.();
  }

  function resetSessionState() {
    setWarnings([]);
    setLatestSuggestion(null);
    setCallSummary(null);
    setSavedSummary(null);
    setSalesOrder(null);
    setOriginalUnitPrices({});
    setSavedSalesOrder(null);
    setPaymentQr(null);
    setLatestUtterance("");
    setAnalysisDebug(null);
    setError(null);
    updateTranscript([]);
    conversationStateRef.current = null;
    customerSuggestionRequestIdRef.current += 1;
  }

  function teardownAgoraSessions() {
    const voiceSession = agoraVoiceSessionRef.current;
    const signalingSession = agoraSignalingSessionRef.current;
    agoraVoiceSessionRef.current = null;
    agoraSignalingSessionRef.current = null;

    if (voiceSession) {
      void voiceSession.leave().catch((error: unknown) => {
        console.error("[Overlay] Agora voice leave error:", error);
      });
    }

    if (signalingSession) {
      void signalingSession.disconnect().catch((error: unknown) => {
        console.error("[Overlay] Agora signaling disconnect error:", error);
      });
    }
  }

  function handleClearSession() {
    if (isListening) {
      handleStopListening();
    }

    resetSessionState();
    setElapsedSeconds(0);
  }

  function handleOpacityChange(value: number) {
    const nextOpacity = clampOverlayOpacity(value);
    setOverlayOpacity(nextOpacity);
    void appBridge?.setOverlayOpacity?.(nextOpacity);
  }

  async function loadInventoryContext(text: string): Promise<ScreenContextItem[]> {
    if (!appBridge?.getInventoryContext) {
      return [];
    }

    try {
      return await appBridge.getInventoryContext(text);
    } catch (err) {
      setWarnings((current) => [
        ...current,
        err instanceof Error ? `Inventory context unavailable: ${err.message}` : "Inventory context unavailable."
      ]);
      return [];
    }
  }

  async function generateCustomerFeedback(latestUtteranceText: string) {
    const requestId = customerSuggestionRequestIdRef.current + 1;
    customerSuggestionRequestIdRef.current = requestId;

    try {
      setVoiceState("suggesting");
      const inventoryContext = await loadInventoryContext(latestUtteranceText);
      const screenContext: ScreenContextItem[] = [
        {
          label: "Listening mode",
          summary: "Customer-only call stream."
        },
        {
          label: "Feedback cadence",
          summary: "One coaching suggestion per completed customer message."
        },
        ...inventoryContext
      ];
      const suggestion = await requestCallSuggestion({
        mode: "call_copilot",
        latestUtterance: latestUtteranceText,
        recentTranscript: transcriptRef.current,
        screenContext,
        salesContext,
        conversationState: conversationStateRef.current
      });

      if (customerSuggestionRequestIdRef.current !== requestId || !isListeningRef.current) {
        return;
      }

      conversationStateRef.current = {
        summary: `${suggestion.customerType}: ${suggestion.customerIntent}`,
        lastCustomerUtterance: latestUtteranceText,
        lastCustomerIntent: suggestion.customerIntent,
        lastCustomerNeedCategory: "unclear",
        lastCustomerType: suggestion.customerType,
        confidence: suggestion.customerTypeConfidence,
        lastUpdatedISO: new Date().toISOString()
      };
      setLatestSuggestion(suggestion);
      void agoraSignalingSessionRef.current?.publishSuggestion(suggestion).catch((error: unknown) => {
        console.error("[Overlay] Agora suggestion publish error:", error);
      });
    } catch (err) {
      if (customerSuggestionRequestIdRef.current === requestId) {
        setError(err instanceof Error ? err.message : "Customer feedback generation failed");
      }
    } finally {
      if (customerSuggestionRequestIdRef.current === requestId) {
        setVoiceState(isListeningRef.current ? "listening" : "idle");
      }
    }
  }

  async function processAudioChunk(chunk: LiveAudioChunk) {
    try {
      setError(null);
      setVoiceState("transcribing");

      const transcription = await requestTranscription({
        file: chunk.blob,
        mimeType: chunk.mimeType
      });

      const text = transcription.text.trim();
      const speaker = chunk.source === "mic" ? "agent" : "customer";
      const transcriptEntry = text
        ? createTranscriptEntry(speaker, text)
        : undefined;

      setAnalysisDebug({
        transcriptText: text,
        source: chunk.source === "mic" ? "mic" : "system",
        speaker,
        speakerConfidence: text ? 1 : 0,
        reason:
          chunk.source === "mic"
            ? "Device microphone mapped to representative speech."
            : "System audio mapped to customer speech.",
        ignored: !text,
        transcriptEntry
      });

      if (!text || !transcriptEntry) {
        setVoiceState(isListeningRef.current ? "listening" : "idle");
        return;
      }

      setLatestUtterance(transcriptEntry.text);
      const updatedTranscript = [...transcriptRef.current, transcriptEntry].slice(-30);
      updateTranscript(updatedTranscript);

      await generateCustomerFeedback(transcriptEntry.text);

      setVoiceState(isListeningRef.current ? "listening" : "idle");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Live call processing failed");
      setVoiceState("error");
    }
  }

  function enqueueAudioChunk(chunk: LiveAudioChunk) {
    processingQueueRef.current = processingQueueRef.current
      .then(() => processAudioChunk(chunk))
      .catch(() => undefined);
  }

  async function handleStartListening() {
    resetSessionState();
    setElapsedSeconds(0);
    customerSuggestionRequestIdRef.current = 0;

    if (!canListen) {
      setError("Customer audio capture is not available in this environment.");
      setVoiceState("error");
      return;
    }

    try {
      setVoiceState("starting");
      setIsListening(true);
      isListeningRef.current = true;

      if (!appBridge?.requestAgoraSession) {
        throw new Error("Agora session bridge is unavailable.");
      }

      const agoraSession = await appBridge.requestAgoraSession({ repId: "ely-sales" });
      const voiceSession = createAgoraVoiceSession(agoraSession);
      const signalingSession = createAgoraSignalingSession(agoraSession);

      agoraVoiceSessionRef.current = voiceSession;
      agoraSignalingSessionRef.current = signalingSession;

      await Promise.all([voiceSession.join(), signalingSession.connect()]);

      const session = await startLiveAudioCapture({
        audioFocus: "both",
        agoraSession: voiceSession,
        onChunk: enqueueAudioChunk,
        onStatusChange: updateCaptureStatus,
        onWarning: (warning) => setWarnings((current) => [...current, warning]),
        onError: (_source, sourceError) => {
          setWarnings((current) => [...current, `Customer audio warning: ${sourceError.message}`]);
        }
      });

      if (!isListeningRef.current) {
        session.stop();
        return;
      }

      captureSessionRef.current = session;
      updateCaptureStatus(session.status());
      setVoiceState("listening");
    } catch (err) {
      isListeningRef.current = false;
      setIsListening(false);
      captureSessionRef.current?.stop();
      captureSessionRef.current = null;
      teardownAgoraSessions();
      setError(err instanceof Error ? err.message : "Unable to start live call listening");
      setVoiceState("error");
    }
  }

  function handleStopListening() {
    isListeningRef.current = false;
    setIsListening(false);
    captureSessionRef.current?.stop();
    captureSessionRef.current = null;
    teardownAgoraSessions();
    customerSuggestionRequestIdRef.current += 1;
    setVoiceState("idle");
  }

  async function handleGenerateSummary() {
    if (transcript.length === 0 || isListening || isGeneratingSummary) return;

    setError(null);
    setIsGeneratingSummary(true);
    setVoiceState("summarizing");
    try {
      const result = await requestCallSummary({
        recentTranscript: transcript
      });
      setCallSummary(result);

      if (appBridge?.saveCallSummary) {
        const saved = await appBridge.saveCallSummary({
          summary: result,
          transcript,
          createdAtISO: new Date().toISOString()
        });
        setSavedSummary(saved);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Summary generation failed");
    } finally {
      setIsGeneratingSummary(false);
      setVoiceState(isListeningRef.current ? "listening" : "idle");
    }
  }

  async function handleGenerateSalesOrder() {
    if (transcript.length === 0 || isListening || isGeneratingOrder) return;

    setError(null);
    setPaymentQr(null);
    setIsGeneratingOrder(true);
    try {
      const inventoryContext = await loadInventoryContext(transcript.map((entry) => entry.text).join(" "));
      const result = await extractOrderFromTranscript({
        recentTranscript: transcript,
        screenContext: [
          {
            label: "Order extraction",
            summary: "Extract only items the customer clearly wants to order. Use catalog prices from inventory context."
          },
          ...inventoryContext
        ]
      });
      const nextOrder = recalculateSalesOrder(result.salesOrder);
      setSalesOrder(nextOrder);
      setOriginalUnitPrices(
        Object.fromEntries(nextOrder.items.map((item, index) => [`${item.sku}-${index}`, item.unitPriceCents]))
      );
      setActiveMainView("order");

      const saved = await saveSalesOrder({ salesOrder: nextOrder });
      setSavedSalesOrder(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sales order generation failed");
    } finally {
      setIsGeneratingOrder(false);
    }
  }

  function handleCancelPaymentConfirmation() {
    setSalesOrder(null);
    setSavedSalesOrder(null);
    setOriginalUnitPrices({});
    setPaymentQr(null);
  }

  function handleUnitPriceChange(itemIndex: number, value: string) {
    setSalesOrder((current) => {
      if (!current) return current;

      const pesos = Number(value);
      const unitPriceCents = Number.isFinite(pesos) ? Math.max(0, Math.round(pesos * 100)) : 0;
      return recalculateSalesOrder({
        ...current,
        items: current.items.map((item, index) => (index === itemIndex ? { ...item, unitPriceCents } : item))
      });
    });
  }

  async function handleGeneratePayment() {
    if (!salesOrder || salesOrder.items.length === 0 || isGeneratingPayment) return;

    const confirmedOrder = recalculateSalesOrder(salesOrder);
    setSalesOrder(confirmedOrder);
    setError(null);
    setIsGeneratingPayment(true);
    try {
      const saved = await saveSalesOrder({ salesOrder: confirmedOrder });
      setSavedSalesOrder(saved);

      const payment = await createPaymentLink({
        amountCents: confirmedOrder.totalCents,
        description: `Ely Sales Order #${saved.id}`,
        remarks: confirmedOrder.customerName
          ? `Customer: ${confirmedOrder.customerName}`
          : "Generated by Ely Sales Agent"
      });
      const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
      const savedPath = await saveQrCode(`qr-payment-${timestamp}.png`, payment.qrCodeBase64);
      setPaymentQr({ ...payment, savedPath });
      void appBridge?.resizeOverlay?.(520, 680);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment QR generation failed");
    } finally {
      setIsGeneratingPayment(false);
    }
  }

  function handleClosePaymentQr() {
    setPaymentQr(null);
    void appBridge?.resizeOverlay?.(460, 560);
  }

  useEffect(() => {
    return () => {
      isListeningRef.current = false;
      captureSessionRef.current?.stop();
      teardownAgoraSessions();
    };
  }, []);

  useEffect(() => {
    if (!isListening) return;

    const timer = window.setInterval(() => {
      setElapsedSeconds((current) => current + 1);
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isListening]);

  useEffect(() => {
    void appBridge?.setOverlayOpacity?.(overlayOpacity);
  }, [appBridge, overlayOpacity]);

  useEffect(() => {
    if (!appBridge?.resizeOverlay) return;

    if (UI_STATE === "DASHBOARD") {
      void appBridge.resizeOverlay(460, 560);
    } else if (UI_STATE === "BUBBLE_EXPANDED") {
      void appBridge.resizeOverlay(620, 560);
    } else {
      void appBridge.resizeOverlay(148, 150);
    }
  }, [UI_STATE, appBridge]);

  return (
    <div
      ref={shellRef}
      className={`overlay-shell ${UI_STATE === "DASHBOARD" ? "is-dashboard" : "is-bubble"}`}
      data-ui-state={UI_STATE}
      style={{
        width: UI_STATE === "DASHBOARD" ? 420 : UI_STATE === "BUBBLE_EXPANDED" ? 596 : 124,
        maxWidth: UI_STATE === "DASHBOARD" ? 420 : UI_STATE === "BUBBLE_EXPANDED" ? 596 : 124,
        height: "auto",
        maxHeight: UI_STATE === "DASHBOARD" ? "calc(100vh - 24px)" : "none",
        display: "flex",
        flexDirection: "column",
        overflow: UI_STATE === "BUBBLE_EXPANDED" ? "visible" : "hidden",
        margin: 12,
        padding: UI_STATE === "DASHBOARD" ? 14 : 0,
        paddingBottom: UI_STATE === "DASHBOARD" ? 14 : 0,
        borderRadius: UI_STATE === "DASHBOARD" ? 28 : UI_STATE === "BUBBLE_EXPANDED" ? 0 : 999,
        background: UI_STATE === "DASHBOARD" ? "rgba(246, 248, 251, 0.82)" : "transparent",
        color: "#172033",
        border: UI_STATE === "DASHBOARD" ? "1px solid rgba(226,232,240,0.72)" : "1px solid transparent",
        boxShadow: UI_STATE === "DASHBOARD" ? "0 22px 58px rgba(15,23,42,0.14), 0 4px 14px rgba(15,23,42,0.06)" : "none",
        backdropFilter: UI_STATE === "DASHBOARD" ? "blur(34px)" : "none",
        WebkitBackdropFilter: UI_STATE === "DASHBOARD" ? "blur(34px)" : "none",
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif",
        overflowWrap: "break-word",
        transition: "all 0.4s cubic-bezier(0.25, 1, 0.5, 1)"
      }}
    >
      {UI_STATE === "DASHBOARD" ? (
        <div className="dashboard-view" style={{ display: "flex", flexDirection: "column", maxHeight: "calc(100vh - 52px)", overflow: "hidden" }}>
      <div className="dashboard-header" style={{
        display: "grid",
        gridTemplateColumns: "38px minmax(0, 1fr)",
        alignItems: "center",
        gap: 10,
        ...dragRegionStyle
      }}>
        <div className="app-mark">
          {logoFailed ? (
            <span aria-hidden="true">ES</span>
          ) : (
            <img
              className="app-mark-image"
              src={ElyIcon}
              alt="Ely Sales Agent logo"
              onError={() => setLogoFailed(true)}
            />
          )}
        </div>
        <div style={{ minWidth: 0, overflowWrap: "break-word" }}>
          <div style={{ fontSize: 18, lineHeight: 1.2, fontWeight: 760, color: "#172033" }}>
            Ely Sales Agent
          </div>
          <div style={{ marginTop: 3, fontSize: 12, lineHeight: 1.35, color: "#647084" }}>
            Live customer-call coaching
          </div>
        </div>
        <div
          className="header-control-strip"
          style={{
            gridColumn: "1 / -1",
            paddingTop: 10,
            borderTop: "1px solid rgba(226,232,240,0.66)",
            ...noDragRegionStyle
          }}
        >
          <div className="header-control-group">
          <div className="view-menu">
            <button
              type="button"
              className="ui-button"
              onClick={() => setIsViewMenuOpen((current) => !current)}
              style={{
                width: 28,
                height: 28,
                padding: 0,
                border: "1px solid rgba(203,213,225,0.58)",
                borderRadius: 999,
                background: "rgba(255,255,255,0.92)",
                color: "#647084",
                boxShadow: "0 4px 14px rgba(15,23,42,0.05)",
                cursor: "pointer",
                fontSize: 16,
                lineHeight: 1,
                ...noDragRegionStyle
              }}
              aria-label="Switch main view"
              title="Switch main view"
              aria-expanded={isViewMenuOpen}
            >
              {"\u2261"}
            </button>
            {isViewMenuOpen && (
              <div className="view-menu-popover" role="menu">
                {mainViewOptions.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className={`view-menu-item${activeMainView === option.id ? " is-active" : ""}`}
                    onClick={() => {
                      setActiveMainView(option.id);
                      setIsViewMenuOpen(false);
                    }}
                    role="menuitem"
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className={statusPillClass}>
            <span className="status-dot" />
            <span>{statusLabel}</span>
            {statusIsActive && (
              <span className="audio-bars" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            )}
          </div>
          <div className="source-pill" title="Source: Agora">
            Source: Agora
          </div>
          <div className="source-pill" title={`Worker: ${getConnectionHealth(workerConnectionState).label}`}>
            <ConnectionHealthDot label="Worker" state={workerConnectionState} />
          </div>
          </div>
          <div className="window-control-group">
          <button
            type="button"
            className="ui-button"
            onClick={handleHideWindow}
            style={{
              width: 28,
              height: 28,
              padding: 0,
              border: "1px solid rgba(203,213,225,0.58)",
              borderRadius: 999,
              background: "rgba(255,255,255,0.92)",
              color: "#647084",
              boxShadow: "0 4px 14px rgba(15,23,42,0.05)",
              cursor: "pointer",
              lineHeight: 1,
              ...noDragRegionStyle
            }}
            aria-label="Minimize to tray"
            title="Minimize to tray"
          >
            -
          </button>
          <button
            type="button"
            className="ui-button window-close-button"
            onClick={handleHideWindow}
            style={{
              width: 28,
              height: 28,
              padding: 0,
              border: "1px solid rgba(203,213,225,0.58)",
              borderRadius: 999,
              background: "rgba(255,255,255,0.92)",
              color: "#647084",
              boxShadow: "0 4px 14px rgba(15,23,42,0.05)",
              cursor: "pointer",
              lineHeight: 1,
              ...noDragRegionStyle
            }}
            aria-label="Close to tray"
            title="Close to tray"
          >
            x
          </button>
          </div>
        </div>
      </div>

      <div className="scrollable-content" style={{ flex: "0 1 auto", overflowY: "auto", paddingRight: 4, display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="active-view-banner">
        <span>{activeMainViewLabel}</span>
      </div>

      <div
        className="control-panel"
        style={{
          padding: 12,
          ...noDragRegionStyle
        }}
      >
        <div
          className="control-actions"
        >
          <button
            type="button"
            className={`ui-button primary-control listening-toggle${isListening ? " is-active" : ""}`}
            onClick={isListening ? handleStopListening : handleStartListening}
            disabled={isListeningBusy}
            aria-pressed={isListening}
            style={{
              minHeight: 46,
              padding: "10px 13px",
              borderRadius: 14,
              border: "1px solid rgba(147,197,253,0.46)",
              background: "rgba(239,246,255,0.94)",
              color: "#2563eb",
              boxShadow: "inset 0 1px 0 rgba(255,255,255,0.94), 0 7px 18px rgba(59,130,246,0.12)",
              fontWeight: 750,
              cursor: "pointer",
              opacity: isListeningBusy ? 0.66 : 1,
              ...noDragRegionStyle
            }}
          >
            {voiceState === "starting" ? "Starting..." : isListening ? "Stop Listening" : "Start Listening"}
          </button>
          <button
            type="button"
            className="ui-button secondary-control"
            onClick={handleClearSession}
            disabled={!canClearSession && !isListening}
            style={{
              minHeight: 40,
              padding: "9px 12px",
              borderRadius: 14,
              border: "1px solid rgba(203,213,225,0.54)",
              background: "rgba(248,250,252,0.92)",
              color: "#334155",
              boxShadow: "inset 0 1px 0 rgba(255,255,255,0.72)",
              cursor: "pointer",
              opacity: !canClearSession && !isListening ? 0.42 : 1,
              ...noDragRegionStyle
            }}
          >
            Clear
          </button>
        </div>

        <div className="control-secondary-row">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <CaptureStatusBadge label="Rep mic" status={displayedCaptureStatus.mic} />
            <CaptureStatusBadge label="Customer stream" status={displayedCaptureStatus.system} />
          </div>
          <div
            title="Session timer"
            style={{
              minWidth: 62,
              padding: "7px 9px",
              borderRadius: 999,
              background: "rgba(248,250,252,0.92)",
              border: "1px solid rgba(203,213,225,0.54)",
              color: "#334155",
              fontSize: 13,
              fontVariantNumeric: "tabular-nums",
              fontWeight: 750,
              textAlign: "center"
            }}
          >
            {formatElapsedCallTime(elapsedSeconds)}
          </div>
        </div>

        <label
          className="opacity-control"
        >
          <span>
            <span style={{ display: "block", color: "#334155" }}>Overlay Opacity</span>
            <input
              type="range"
              min="0.35"
              max="1"
              step="0.01"
              value={overlayOpacity}
              onChange={(event) => handleOpacityChange(Number(event.currentTarget.value))}
              style={{ width: "100%", marginTop: 7, ...noDragRegionStyle }}
              aria-label="Overlay opacity"
            />
          </span>
          <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
            {Math.round(overlayOpacity * 100)}%
          </span>
        </label>
      </div>

      {activeMainView === "coaching" && (
        <>
      {latestSuggestion ? (
        <div
          className="coaching-card"
          style={{
            padding: 14
          }}
        >
          <div className="card-header-row">
            <div>
              <div className="card-title">Live Coaching</div>
              <div className="card-kicker">One tip per customer turn.</div>
            </div>
            <div className="confidence-pill">{Math.round(latestSuggestion.customerTypeConfidence * 100)}% confidence</div>
          </div>

          <div style={{ marginTop: 12 }} className="insight-block">
            <div className="coaching-meta-row">
              <div>
                <div className="field-label">Customer Intent</div>
                <div className="field-copy">{latestSuggestion.customerIntent}</div>
              </div>
              <span className="customer-pill">{customerTypeLabels[latestSuggestion.customerType]}</span>
            </div>
          </div>

          <div className="say-this-block">
            <div className="field-label">Rep response</div>
            <div className="field-copy">{selectPrimaryResponse(latestSuggestion)}</div>
          </div>

          <div className="support-grid">
            <div className="support-block">
              <div className="field-label">Customer type</div>
              <div className="field-copy">{customerTypeLabels[latestSuggestion.customerType]}</div>
            </div>
          </div>
        </div>
      ) : (
        <div className="coaching-card" style={{ padding: 14 }}>
          <div className="card-header-row">
            <div>
              <div className="card-title">Live Coaching</div>
              <div className="card-kicker">Suggestions will appear here once customer needs are detected.</div>
            </div>
          </div>
          {isListeningBusy && (
            <div className="empty-card" style={{ marginTop: 12 }}>
              Processing live audio and preparing guidance...
            </div>
          )}
        </div>
      )}
        </>
      )}


      {activeMainView === "transcript" && (
        <>
      {transcriptPreview.length > 0 ? (
        <div className="transcript-card" style={{ padding: 14 }}>
          <div className="transcript-header-row">
            <div>
              <div className="card-title">Call Transcript</div>
              <div className="card-kicker">Latest {transcriptPreview.length} turns</div>
            </div>
          </div>
          <div className="transcript-list">
            {transcriptPreview.map((entry, index) => (
              <div key={`${entry.timestampISO}-${index}`} className="transcript-turn">
                <span className={`speaker-label is-${entry.speaker}`}>{speakerLabel(entry)}</span>
                <span style={{ color: "#334155", fontSize: 12, lineHeight: 1.45 }}>{entry.text}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="transcript-card" style={{ padding: 14 }}>
          <div className="card-title">Call Transcript</div>
          <div className="empty-card" style={{ marginTop: 10 }}>
            Transcript will appear once the call starts.
          </div>
        </div>
      )}
        </>
      )}

      {activeMainView === "summary" && (
        <>
      {callSummary ? (
        <div className="summary-card" style={{ padding: 14 }}>
          <div className="card-header-row">
            <div className="card-title">Call Summary</div>
            <button
              type="button"
              className="ui-button secondary-control"
              onClick={handleGenerateSummary}
              disabled={transcript.length === 0 || isListening || isGeneratingSummary}
              style={{
                minHeight: 30,
                padding: "6px 10px",
                borderRadius: 999,
                border: "1px solid rgba(203,213,225,0.54)",
                background: "rgba(248,250,252,0.92)",
                color: "#334155",
                fontSize: 11,
                fontWeight: 650,
                opacity: transcript.length === 0 || isListening || isGeneratingSummary ? 0.42 : 1,
                ...noDragRegionStyle
              }}
            >
              {isGeneratingSummary ? "Generating..." : "Generate Summary"}
            </button>
          </div>
          <div className="field-copy" style={{ marginTop: 8 }}>{callSummary.summary}</div>
          <div className="field-copy" style={{ marginTop: 8, color: "#647084" }}>
            {callSummary.recommendedFollowUp}
          </div>
          <button
            type="button"
            className="ui-button order-action-button"
            onClick={handleGenerateSalesOrder}
            disabled={transcript.length === 0 || isListening || isGeneratingOrder}
            style={{ marginTop: 12, ...noDragRegionStyle }}
          >
            {isGeneratingOrder ? "Generating sales order..." : "Generate Sales Order"}
          </button>
          {savedSummary && (
            <div style={{ marginTop: 8, fontSize: 11, opacity: 0.62 }}>
              Saved to SQLite summary #{savedSummary.id}
            </div>
          )}
        </div>
      ) : (
        <div className="summary-card" style={{ padding: 14 }}>
          <div className="card-header-row">
            <div className="card-title">Call Summary</div>
            <button
              type="button"
              className="ui-button secondary-control"
              onClick={handleGenerateSummary}
              disabled={transcript.length === 0 || isListening || isGeneratingSummary}
              style={{
                minHeight: 30,
                padding: "6px 10px",
                borderRadius: 999,
                border: "1px solid rgba(203,213,225,0.54)",
                background: "rgba(248,250,252,0.92)",
                color: "#334155",
                fontSize: 11,
                fontWeight: 650,
                opacity: transcript.length === 0 || isListening || isGeneratingSummary ? 0.42 : 1,
                ...noDragRegionStyle
              }}
            >
              {isGeneratingSummary ? "Generating..." : "Generate Summary"}
            </button>
          </div>
          <div className="empty-card" style={{ marginTop: 10 }}>
            {isGeneratingSummary ? "Generating summary..." : "End the call to generate a summary."}
          </div>
          <button
            type="button"
            className="ui-button order-action-button"
            onClick={handleGenerateSalesOrder}
            disabled={transcript.length === 0 || isListening || isGeneratingOrder}
            style={{ marginTop: 12, ...noDragRegionStyle }}
          >
            {isGeneratingOrder ? "Generating sales order..." : "Generate Sales Order"}
          </button>
        </div>
      )}
        </>
      )}

      {activeMainView === "order" && (
        <div className="summary-card sales-order-card" style={{ padding: 14 }}>
          <div className="card-header-row">
            <div>
              <div className="card-title">Sales Order</div>
              <div className="card-kicker">Review prices before creating the payment QR.</div>
            </div>
            <button
              type="button"
              className="ui-button secondary-control"
              onClick={handleGenerateSalesOrder}
              disabled={transcript.length === 0 || isListening || isGeneratingOrder}
              style={{
                minHeight: 30,
                padding: "6px 10px",
                borderRadius: 999,
                border: "1px solid rgba(203,213,225,0.54)",
                background: "rgba(248,250,252,0.92)",
                color: "#334155",
                fontSize: 11,
                fontWeight: 650,
                opacity: transcript.length === 0 || isListening || isGeneratingOrder ? 0.42 : 1,
                ...noDragRegionStyle
              }}
            >
              {isGeneratingOrder ? "Generating..." : "Generate"}
            </button>
          </div>

          {!salesOrder && (
            <div className="empty-card" style={{ marginTop: 10 }}>
              {isGeneratingOrder ? "Extracting order items..." : "Generate a sales order from the call transcript."}
            </div>
          )}

          {salesOrder && (
            <>
              <div className="order-meta-grid">
                <div>
                  <div className="field-label">Customer</div>
                  <div className="field-copy">{salesOrder.customerName || "Not identified"}</div>
                </div>
                <div>
                  <div className="field-label">Created</div>
                  <div className="field-copy">{new Date(salesOrder.createdAtISO).toLocaleString()}</div>
                </div>
              </div>

              <div className="order-items">
                {salesOrder.items.map((item, index) => {
                  const originalUnitPriceCents = originalUnitPrices[`${item.sku}-${index}`] ?? item.unitPriceCents;
                  const originalPriceChanged = item.unitPriceCents !== originalUnitPriceCents;
                  return (
                    <div key={`${item.sku}-${index}`} className="order-item-row">
                      <div className="order-item-main">
                        <div className="order-item-title">{item.productName}</div>
                        <div className="order-item-subtitle">
                          {item.sku} · Qty {item.quantity} {item.unit}
                        </div>
                      </div>
                      <label className="order-price-field">
                        <span>Unit price</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={(item.unitPriceCents / 100).toFixed(2)}
                          onChange={(event) => handleUnitPriceChange(index, event.currentTarget.value)}
                        />
                      </label>
                      <div className="order-line-total">
                        <span>Subtotal</span>
                        <strong>{formatCurrency(item.subtotalCents)}</strong>
                        {originalPriceChanged && <small>Catalog {formatCurrency(originalUnitPriceCents)}</small>}
                      </div>
                    </div>
                  );
                })}
              </div>

              {salesOrder.notes && (
                <div className="order-notes">
                  <div className="field-label">Notes</div>
                  <div className="field-copy">{salesOrder.notes}</div>
                </div>
              )}

              <div className="order-total-row">
                <span>Total</span>
                <strong>{formatCurrency(salesOrder.totalCents)}</strong>
              </div>

              {savedSalesOrder && (
                <div className="order-save-note">Saved to SQLite sales order #{savedSalesOrder.id}</div>
              )}

              {!paymentQr && (
                <div className="order-confirm-actions">
                  <button
                    type="button"
                    className="ui-button order-action-button"
                    onClick={handleGeneratePayment}
                    disabled={salesOrder.items.length === 0 || salesOrder.totalCents <= 0 || isGeneratingPayment}
                    style={noDragRegionStyle}
                  >
                    {isGeneratingPayment ? "Generating QR..." : "Generate QR Payment"}
                  </button>
                  <button
                    type="button"
                    className="ui-button order-cancel-button"
                    onClick={handleCancelPaymentConfirmation}
                    disabled={isGeneratingPayment}
                    style={noDragRegionStyle}
                  >
                    Cancel
                  </button>
                </div>
              )}

              {paymentQr && (
                <div className="payment-qr-panel">
                  <img src={paymentQr.qrCodeBase64} alt="PayMongo payment QR code" />
                  <div className="payment-reference">Reference {paymentQr.referenceNumber}</div>
                  {paymentQr.checkoutUrl && (
                    <a href={paymentQr.checkoutUrl} target="_blank" rel="noreferrer">
                      Open PayMongo fallback link
                    </a>
                  )}
                  {paymentQr.savedPath && <div className="order-save-note">Saved QR to {paymentQr.savedPath}</div>}
                  <div className="payment-demo-status">
                    <span>{paymentQr.testUrl ? "PayMongo test mode available" : "PayMongo test simulator unavailable"}</span>
                    <strong>{formatCurrency(salesOrder.totalCents)}</strong>
                  </div>
                  <div className="payment-demo-actions">
                    <button
                      type="button"
                      className="ui-button order-action-button"
                      onClick={() => paymentQr.testUrl && window.open(paymentQr.testUrl, "_blank", "noopener,noreferrer")}
                      disabled={!paymentQr.testUrl}
                      style={noDragRegionStyle}
                    >
                      Open PayMongo Test Simulator
                    </button>
                  </div>
                  {!paymentQr.testUrl && (
                    <div className="order-save-note">
                      PayMongo only returns a QR Ph simulator URL when using test API keys.
                    </div>
                  )}
                  <button
                    type="button"
                    className="ui-button order-action-button"
                    onClick={handleClosePaymentQr}
                    style={{ marginTop: 10, ...noDragRegionStyle }}
                  >
                    Done
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {warnings.length > 0 && (
        <div className="toast-alert is-warning">
          {warnings.slice(-2).map((warning, index) => (
            <div key={`${warning}-${index}`}>{warning}</div>
          ))}
        </div>
      )}

      {error && (
        <div className="toast-alert is-error">
          {error}
        </div>
      )}

      <div className="helper-note" style={{ padding: "10px 12px", borderRadius: 16, fontSize: 11, color: "#647084", lineHeight: 1.45 }}>
        Live call listens to the rep microphone and customer system audio, keeps both transcript turns, and preserves the last recognized customer need across turns.
      </div>
      </div>
        </div>
      ) : (
        <div className={`bubble-stage ${UI_STATE === "BUBBLE_EXPANDED" ? "is-expanded" : ""}`}>
          <div
            className={`floating-sphere ${isCustomerSpeaking ? "is-customer-speaking" : isSphereActive ? "is-active" : "is-idle"}`}
            style={dragRegionStyle}
          >
            <div className="sphere-aura" />
            <div className="sphere-core">
              <span className="sphere-status-dot" />
              <span className="sphere-label">Ely</span>
              <span className="sphere-state">{statusLabel}</span>
              <span className="sphere-timer">{formatElapsedCallTime(elapsedSeconds)}</span>
            </div>
            <button
              type="button"
              className="ui-button sphere-stop listening-toggle is-active"
              style={noDragRegionStyle}
              onClick={isListening ? handleStopListening : handleStartListening}
              aria-pressed={isListening}
              aria-label="Stop listening"
              title="Stop listening"
            >
              Stop
            </button>
          </div>

          {UI_STATE === "BUBBLE_EXPANDED" && (
            <div className="bubble-response-panel" style={{ ...noDragRegionStyle, display: "flex", flexDirection: "column", overflow: "hidden" }}>
              <div className="response-header">
                <div>
                  <div className="response-eyebrow">Live insight</div>
                  <div className="response-title">Customer guidance</div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div
                    title="Session timer"
                    style={{
                      padding: "5px 8px",
                      borderRadius: 999,
                      background: "rgba(241,245,249,0.9)",
                      color: "#334155",
                      fontSize: 11,
                      fontVariantNumeric: "tabular-nums",
                      fontWeight: 750
                    }}
                  >
                    {formatElapsedCallTime(elapsedSeconds)}
                  </div>
                  <button
                    type="button"
                    className="ui-button secondary-control"
                    onClick={handleClearSession}
                    style={{
                      minHeight: 28,
                      padding: "5px 9px",
                      borderRadius: 999,
                      border: "1px solid rgba(255,255,255,0.62)",
                      background: "rgba(241,245,249,0.9)",
                      color: "#334155",
                      fontSize: 11,
                      fontWeight: 650,
                      ...noDragRegionStyle
                    }}
                  >
                    Clear
                  </button>
                </div>
              </div>

              {latestSuggestion && (
                <div key={`${latestSuggestion.sayThis}-${latestSuggestion.nextAction}`} className="response-stack response-refresh">
                  <div className="panel-primary">
                    <div className="response-meta">
                      <span className="response-chip">{customerTypeLabels[latestSuggestion.customerType]}</span>
                      <span className="response-confidence">
                        {Math.round(latestSuggestion.customerTypeConfidence * 100)}% confidence
                      </span>
                    </div>
                    <div className="response-block is-highlight">
                      <span>Rep response</span>
                      <p style={{ fontWeight: 600, color: "#1e3a8a" }}>{selectPrimaryResponse(latestSuggestion)}</p>
                    </div>
                  </div>
                  <div className="panel-scroll scrollable-content">
                    <div className="response-followup-grid">
                      <div className="response-block">
                        <span>Customer type</span>
                        <p>{customerTypeLabels[latestSuggestion.customerType]}</p>
                      </div>
                    </div>

                    <details className="response-details">
                      <summary>Call Transcript</summary>
                      <div className="response-details-body">
                        {transcriptPreview.length > 0 ? (
                          transcriptPreview.map((entry, index) => (
                            <div key={`${entry.timestampISO}-${index}`} className="mini-transcript-turn">
                              <strong>{speakerLabel(entry)}</strong>
                              <span>{entry.text}</span>
                            </div>
                          ))
                        ) : (
                          <div className="response-block">
                            <span>Transcript</span>
                            <p>Transcript will appear once the call starts.</p>
                          </div>
                        )}
                      </div>
                    </details>
                  </div>
                </div>
              )}

              {!latestSuggestion && isListeningBusy && (
                <div className="response-block response-refresh">
                  <span>Processing</span>
                  <p>Preparing live guidance...</p>
                </div>
              )}

              {callSummary && (
                <div key={callSummary.summary} className="response-block is-summary response-refresh">
                  <span>Scorecard summary</span>
                  <p>{callSummary.summary}</p>
                  <p>{callSummary.recommendedFollowUp}</p>
                </div>
              )}

              {warnings.length > 0 && (
                <div className="response-alert is-warning">{warnings.slice(-2).join(" ")}</div>
              )}
              {error && <div className="response-alert is-error">{error}</div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Overlay />);
