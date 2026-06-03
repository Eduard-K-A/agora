import Groq from "groq-sdk";
import type {
  CallAudioAnalysisRequest,
  CallAudioAnalysisResponse,
  CallCustomerNeedCategory,
  CallCustomerType,
  CallObjectionType,
  CallScorecard,
  CallScorecardRequest,
  CallSpeaker,
  CallSuggestion,
  CallSuggestionRequest,
  CallTranscriptEntry,
  Env,
  ExtractOrderRequest,
  ExtractOrderResponse,
  SalesOrder
} from "./types";
import { transcribeAudio } from "./transcribe";

const suggestionSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    objectionType: {
      type: "string",
      enum: ["price", "timing", "trust", "competitor", "confusion", "authority", "none"]
    },
    buyingSignal: { type: "boolean" },
    confidence: { type: "number" },
    customerType: {
      type: "string",
      enum: [
        "buyer",
        "inquirer",
        "price_sensitive_lead",
        "comparison_shopper",
        "needs_approval_lead",
        "timing_constrained_lead",
        "support_existing_customer",
        "not_qualified",
        "unknown"
      ]
    },
    customerTypeConfidence: { type: "number" },
    customerIntent: { type: "string" },
    recommendedInfo: { type: "string" },
    persuasionTip: { type: "string" },
    empathyLine: { type: "string" },
    whisper: { type: "string" },
    sayThis: { type: "string" },
    nextQuestion: { type: "string" },
    nextAction: { type: "string" },
    closingMove: { type: "string" },
    reason: { type: "string" }
  },
  required: [
    "objectionType",
    "buyingSignal",
    "confidence",
    "customerType",
    "customerTypeConfidence",
    "customerIntent",
    "recommendedInfo",
    "persuasionTip",
    "empathyLine",
    "whisper",
    "sayThis",
    "nextQuestion",
    "nextAction",
    "closingMove",
    "reason"
  ]
} as const;

const scorecardSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    summary: { type: "string" },
    objections: { type: "array", items: { type: "string" } },
    buyingSignals: { type: "array", items: { type: "string" } },
    scriptsUsed: { type: "array", items: { type: "string" } },
    recommendedFollowUp: { type: "string" },
    repCoaching: { type: "string" }
  },
  required: ["summary", "objections", "buyingSignals", "scriptsUsed", "recommendedFollowUp", "repCoaching"]
} as const;

const salesOrderSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          productId: { type: "number" },
          productName: { type: "string" },
          sku: { type: "string" },
          unit: { type: "string" },
          quantity: { type: "number" },
          unitPriceCents: { type: "number" },
          subtotalCents: { type: "number" }
        },
        required: ["productId", "productName", "sku", "unit", "quantity", "unitPriceCents", "subtotalCents"]
      }
    },
    subtotalCents: { type: "number" },
    totalCents: { type: "number" },
    customerName: { type: "string" },
    notes: { type: "string" },
    createdAtISO: { type: "string" }
  },
  required: ["items", "subtotalCents", "totalCents", "customerName", "notes", "createdAtISO"]
} as const;

const turnClassificationSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    speaker: {
      type: "string",
      enum: ["customer", "agent", "unknown"]
    },
    confidence: { type: "number" },
    reason: { type: "string" }
  },
  required: ["speaker", "confidence", "reason"]
} as const;

const customerNeedSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    category: {
      type: "string",
      enum: ["pricing", "timing", "approval", "comparison", "education", "trust", "support", "purchase_ready", "unclear"]
    },
    summary: { type: "string" },
    confidence: { type: "number" },
    reason: { type: "string" }
  },
  required: ["category", "summary", "confidence", "reason"]
} as const;

function createGroqClient(env: Env): Groq {
  if (!env.GROQ_API_KEY) {
    throw new Error("GROQ_API_KEY is missing");
  }

  return new Groq({
    apiKey: env.GROQ_API_KEY
  });
}

function includesAny(text: string, terms: string[]): boolean {
  return terms.some((term) => text.includes(term));
}

function createCustomerTranscriptEntry(text: string): CallTranscriptEntry {
  return {
    speaker: "customer",
    text: text.trim(),
    timestampISO: new Date().toISOString()
  };
}

function classifyCustomerTurnFallback(text: string): {
  speaker: CallSpeaker;
  confidence: number;
  reason: string;
} {
  const normalized = text.toLowerCase();

  if (
    includesAny(normalized, [
      "i need",
      "we need",
      "our team",
      "my manager",
      "our budget",
      "how much",
      "how does this work",
      "what do you offer",
      "we are comparing",
      "we're comparing",
      "too expensive",
      "not now",
      "next quarter",
      "can you explain",
      "show me",
      "tell me more"
    ])
  ) {
    return {
      speaker: "customer",
      confidence: 0.68,
      reason: "The chunk reads like a prospect asking about fit, price, timing, or next steps."
    };
  }

  if (
    includesAny(normalized, [
      "i can send",
      "let me",
      "happy to",
      "thanks for",
      "the next step",
      "book time",
      "we can",
      "i'll follow up",
      "i will follow up"
    ])
  ) {
    return {
      speaker: "agent",
      confidence: 0.64,
      reason: "The chunk reads like rep follow-up language or a next-step commitment."
    };
  }

  return {
    speaker: "unknown",
    confidence: 0.42,
    reason: "The chunk did not contain enough evidence to identify the speaker reliably."
  };
}

function classifyCustomerNeedFallback(text: string): {
  category: CallCustomerNeedCategory;
  summary: string;
  confidence: number;
  reason: string;
} {
  const normalized = text.toLowerCase();

  if (includesAny(normalized, ["price", "cost", "budget", "expensive", "discount", "cheaper"])) {
    return {
      category: "pricing",
      summary: "The customer is evaluating price or budget fit.",
      confidence: 0.9,
      reason: "The transcript contains pricing language."
    };
  }

  if (includesAny(normalized, ["later", "next quarter", "timing", "busy", "not now", "timeline"])) {
    return {
      category: "timing",
      summary: "The customer wants to delay the decision or implementation.",
      confidence: 0.88,
      reason: "The transcript contains timing language."
    };
  }

  if (includesAny(normalized, ["manager", "approval", "decision", "boss", "procurement", "legal", "committee"])) {
    return {
      category: "approval",
      summary: "The customer needs internal approval or stakeholder alignment.",
      confidence: 0.88,
      reason: "The transcript contains approval language."
    };
  }

  if (includesAny(normalized, ["competitor", "comparing", "comparison", "versus", "alternative"])) {
    return {
      category: "comparison",
      summary: "The customer is comparing this offer with another option.",
      confidence: 0.87,
      reason: "The transcript contains comparison language."
    };
  }

  if (includesAny(normalized, ["how does", "how do", "what is", "explain", "learn more", "understand"])) {
    return {
      category: "education",
      summary: "The customer is trying to understand how the product works.",
      confidence: 0.85,
      reason: "The transcript contains educational language."
    };
  }

  if (includesAny(normalized, ["trust", "risk", "security", "compliance", "privacy"])) {
    return {
      category: "trust",
      summary: "The customer is checking trust, risk, or security concerns.",
      confidence: 0.84,
      reason: "The transcript contains trust language."
    };
  }

  if (includesAny(normalized, ["support", "issue", "bug", "invoice", "renewal", "account"])) {
    return {
      category: "support",
      summary: "The customer seems to need support or account help.",
      confidence: 0.84,
      reason: "The transcript contains support language."
    };
  }

  if (includesAny(normalized, ["buy", "purchase", "sign", "get started", "move forward", "next steps"])) {
    return {
      category: "purchase_ready",
      summary: "The customer is signaling readiness for the next buying step.",
      confidence: 0.8,
      reason: "The transcript contains purchase-ready language."
    };
  }

  return {
    category: "unclear",
    summary: "The customer's exact need is still unclear.",
    confidence: 0.52,
    reason: "The transcript does not clearly reveal the customer's intent."
  };
}

async function classifyCustomerNeed(
  request: CallAudioAnalysisRequest & { transcriptText: string },
  env: Env
): Promise<{ category: CallCustomerNeedCategory; summary: string; confidence: number; reason: string }> {
  const fallback = classifyCustomerNeedFallback(request.transcriptText);

  const systemPrompt = [
    "Classify the customer's primary need from a live sales-call transcript chunk.",
    "Choose the single best category: pricing, timing, approval, comparison, education, trust, support, purchase_ready, or unclear.",
    "Use the recent transcript and conversation state only as hints.",
    "Return a short summary that a rep can act on immediately.",
    "Return only JSON that matches the schema."
  ].join(" ");

  try {
    const client = createGroqClient(env);
    const response = await client.chat.completions.create({
      model: "openai/gpt-oss-20b",
      messages: [
        {
          role: "system",
          content: systemPrompt
        },
        {
          role: "user",
          content: JSON.stringify({
            transcriptText: request.transcriptText,
            recentTranscript: request.recentTranscript.slice(-8),
            screenContext: request.screenContext,
            salesContext: request.salesContext,
            conversationState: request.conversationState ?? null
          })
        }
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "customer_need",
          strict: true,
          schema: customerNeedSchema
        }
      }
    });

    const parsed = await parseJsonContent<{
      category: CallCustomerNeedCategory;
      summary: string;
      confidence: number;
      reason: string;
    }>(response.choices[0]?.message?.content);

    return parsed ?? fallback;
  } catch (err) {
    console.error("classifyCustomerNeed error:", err);
    return fallback;
  }
}

async function classifyCustomerTurn(
  request: CallAudioAnalysisRequest & { transcriptText: string },
  env: Env
): Promise<{ speaker: CallSpeaker; confidence: number; reason: string }> {
  const fallback = classifyCustomerTurnFallback(request.transcriptText);

  const systemPrompt = [
    "You classify a single transcribed audio chunk from a live sales call.",
    "The audio comes from the call stream, so the chunk may be customer speech, rep speech, or unclear.",
    "Classify the latest speaker only. Do not guess beyond the evidence.",
    "Return customer when the speaker is the prospect/customer.",
    "Return agent when the speaker is the sales rep.",
    "Return unknown when the chunk is too ambiguous.",
    "Use the recent transcript and sales context only as hints.",
    "Return only JSON that matches the schema."
  ].join(" ");

  try {
    const client = createGroqClient(env);
    const response = await client.chat.completions.create({
      model: "openai/gpt-oss-20b",
      messages: [
        {
          role: "system",
          content: systemPrompt
        },
        {
          role: "user",
          content: JSON.stringify({
            transcriptText: request.transcriptText,
            recentTranscript: request.recentTranscript.slice(-8),
            screenContext: request.screenContext,
            salesContext: request.salesContext
          })
        }
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "turn_classification",
          strict: true,
          schema: turnClassificationSchema
        }
      }
    });

    const parsed = await parseJsonContent<{ speaker: CallSpeaker; confidence: number; reason: string }>(
      response.choices[0]?.message?.content
    );
    return parsed ?? fallback;
  } catch (err) {
    console.error("classifyCustomerTurn error:", err);
    return fallback;
  }
}

async function parseJsonContent<T>(content: string | null | undefined): Promise<T | null> {
  if (!content) {
    return null;
  }

  try {
    return JSON.parse(content) as T;
  } catch {
    return null;
  }
}

export async function buildCallSuggestion(
  request: CallSuggestionRequest,
  env: Env
): Promise<CallSuggestion> {
  const systemPrompt = [
    "You are Ely Sales Agent, a friendly and highly practical live sales copilot for a representative.",
    "This is generated as a business-oriented rep reply, not a generic customer-service answer.",
    "When Ely captures a customer voice message from the call, convert it into a sales agent rep response.",
    "Do not output canned or memorized sales scripts; write a fresh response from the customer's latest utterance and conversation context.",
    "Your job is to help the rep make the customer feel understood, informed, and confident about buying while moving the call toward one concrete next step.",
    "Sound warm, helpful, and consultative. Be persuasive by showing product value and differentiators, reducing friction, and framing the offer as a good deal for the customer's stated need.",
    "Classify the caller/customer type as buyer, inquirer, price_sensitive_lead, comparison_shopper, needs_approval_lead, timing_constrained_lead, support_existing_customer, not_qualified, or unknown.",
    "Identify the customer's intent, the customer's likely buying stage, and the exact information the rep should give next.",
    "Use the provided sales context, recent transcript, conversation state, and screen context as the source of truth. Do not invent product facts, policies, prices, discounts, stock counts, delivery dates, or guarantees.",
    "When screen context includes SQLite inventory data, use it directly: mention available quantity, low-stock status, reorder point, inbound orders, price, or location availability when relevant.",
    "If the customer asks for more units than available, warn the rep clearly and suggest a helpful path such as reserving available units, offering an alternative, splitting fulfillment, or setting expectations around inbound stock.",
    "If the customer asks about price or value, help the rep explain the price in terms of value, urgency, availability, and the customer's use case. Do not promise unauthorized discounts.",
    "If the customer raises an objection, coach the rep to handle it in a way that moves the deal forward, using a clear next step instead of a purely conversational reply.",
    "If a conversation state is provided, use it to preserve the customer's current need across turns.",
    "Put the most useful factual context in recommendedInfo, the strategic coaching in persuasionTip, the short, tactical sales coach whisper (e.g. 'Acknowledge concern, redirect to value') in whisper, and the exact rep response in sayThis.",
    "sayThis must be the full sentence the sales representative can say directly to the customer, tailored to what the customer just said.",
    "sayThis must not be a hint, label, note, or coaching phrase. Translate the guidance into the exact spoken sentence.",
    "For the live demo, treat sayThis as the single primary rep response and keep it to one complete customer-facing sentence, or two at most when needed to close the next step.",
    "Make sayThis sound natural, friendly, and customer-facing. It should sound like a business-oriented rep reply that advances the sale, secures the transaction, or moves to a concrete commercial next step without sounding pushy or manipulative.",
    "If confidence is low or the database context is missing, prefer a clarifying question over a strong claim.",
    "Keep every field concise, specific, and immediately actionable for a live call.",
    "Return only JSON that matches the schema."
  ].join(" ");

  try {
    const client = createGroqClient(env);
    const response = await client.chat.completions.create({
      model: "openai/gpt-oss-20b",
      messages: [
        {
          role: "system",
          content: systemPrompt
        },
        {
          role: "user",
          content: JSON.stringify({
            latestUtterance: request.latestUtterance,
            recentTranscript: request.recentTranscript.slice(-8),
            screenContext: request.screenContext,
            salesContext: request.salesContext,
            conversationState: request.conversationState ?? null
          })
        }
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "call_suggestion",
          strict: true,
          schema: suggestionSchema
        }
      }
    });

    const parsed = await parseJsonContent<CallSuggestion>(response.choices[0]?.message?.content);
    if (!parsed) {
      throw new Error("Groq returned empty or invalid call suggestion JSON");
    }
    return parsed;
  } catch (err) {
    console.error("GROQ CHAT ERROR:", err);
    throw err;
  }
}

export async function buildCallScorecard(
  request: CallScorecardRequest,
  env: Env
): Promise<CallScorecard> {
  const client = createGroqClient(env);

  const systemPrompt = [
    "You are generating a concise post-call summary for a sales rep.",
    "Focus on objections, buying signals, next-step quality, and rep coaching.",
    "Return only JSON that matches the schema."
  ].join(" ");

  const response = await client.chat.completions.create({
    model: "openai/gpt-oss-20b",
    messages: [
      {
        role: "system",
        content: systemPrompt
      },
      {
        role: "user",
        content: JSON.stringify({
          recentTranscript: request.recentTranscript.slice(-20)
        })
      }
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "call_scorecard",
        strict: true,
        schema: scorecardSchema
      }
    }
  });

  const parsed = await parseJsonContent<CallScorecard>(response.choices[0]?.message?.content);
  return (
    parsed ?? {
      summary: "No summary could be generated.",
      objections: [],
      buyingSignals: [],
      scriptsUsed: [],
      recommendedFollowUp: "Review the transcript manually.",
      repCoaching: "No coaching available."
    }
  );
}

export async function extractOrderFromTranscript(
  request: ExtractOrderRequest,
  env: Env
): Promise<ExtractOrderResponse> {
  const client = createGroqClient(env);
  const createdAtISO = new Date().toISOString();

  const systemPrompt = [
    "You extract a draft sales order from a construction supply sales-call transcript.",
    "Use only the provided transcript and screenContext catalog/inventory facts.",
    "Match requested items to actual products in screenContext. Do not invent products, SKUs, prices, or stock facts.",
    "If quantity is unclear, use 1 only when the customer clearly intends to order the item; otherwise omit the item.",
    "Use product catalog prices from screenContext for unitPriceCents. Return cents/centavos as integers.",
    "Set productId to the numeric product id when screenContext provides one; otherwise use 0.",
    "Set unit to the packaging/unit mentioned in context when available; otherwise use 'unit'.",
    "customerName and notes must be empty strings when unknown.",
    "Return only JSON that matches the schema."
  ].join(" ");

  const response = await client.chat.completions.create({
    model: "openai/gpt-oss-20b",
    temperature: 0.3,
    messages: [
      {
        role: "system",
        content: systemPrompt
      },
      {
        role: "user",
        content: JSON.stringify({
          recentTranscript: request.recentTranscript.slice(-40),
          screenContext: request.screenContext,
          createdAtISO
        })
      }
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "sales_order",
        strict: true,
        schema: salesOrderSchema
      }
    }
  });

  const parsed = await parseJsonContent<SalesOrder>(response.choices[0]?.message?.content);
  if (!parsed) {
    throw new Error("Groq returned empty or invalid sales order JSON");
  }

  const items = parsed.items
    .filter((item) => item.productName && item.sku && item.quantity > 0 && item.unitPriceCents >= 0)
    .map((item) => {
      const quantity = Math.max(1, Math.round(Number(item.quantity) || 1));
      const unitPriceCents = Math.max(0, Math.round(Number(item.unitPriceCents) || 0));
      return {
        ...item,
        productId: Math.max(0, Math.round(Number(item.productId) || 0)),
        unit: item.unit || "unit",
        quantity,
        unitPriceCents,
        subtotalCents: quantity * unitPriceCents
      };
    });
  const subtotalCents = items.reduce((sum, item) => sum + item.subtotalCents, 0);

  return {
    salesOrder: {
      items,
      subtotalCents,
      totalCents: subtotalCents,
      customerName: parsed.customerName || undefined,
      notes: parsed.notes || undefined,
      createdAtISO: parsed.createdAtISO || createdAtISO
    }
  };
}

export async function buildCallAudioAnalysis(
  request: CallAudioAnalysisRequest & { file: File },
  env: Env
): Promise<CallAudioAnalysisResponse> {
  let transcription: { text: string };

  try {
    transcription = await transcribeAudio(request.file, env);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Transcription failed";
    if (message.includes("could not process file") || message.includes("invalid_request_error")) {
      return {
        transcriptText: "",
        source: request.source,
        speaker: "unknown",
        speakerConfidence: 0,
        reason: `Groq could not process the audio chunk: ${message}`,
        ignored: true,
        transcriptEntry: undefined
      };
    }

    throw error;
  }

  const transcriptText = transcription.text.trim();

  if (!transcriptText) {
    return {
      transcriptText: "",
      source: request.source,
      speaker: "unknown",
      speakerConfidence: 0,
      reason: "The audio chunk did not produce transcribable speech.",
      ignored: true,
      transcriptEntry: undefined
    };
  }

  const speaker = request.source === "mic" ? "agent" : "customer";
  const transcriptEntry: CallTranscriptEntry = {
    speaker,
    text: transcriptText,
    timestampISO: new Date().toISOString()
  };

  if (speaker === "agent") {
    return {
      transcriptText,
      source: request.source,
      speaker,
      speakerConfidence: 1,
      reason: "Device microphone mapped to representative speech.",
      ignored: false,
      transcriptEntry
    };
  }

  const customerNeed = await classifyCustomerNeed(
    {
      source: request.source,
      transcriptText,
      recentTranscript: request.recentTranscript,
      screenContext: request.screenContext,
      salesContext: request.salesContext,
      conversationState: request.conversationState
    },
    env
  );

  const updatedTranscript = [...request.recentTranscript, transcriptEntry].slice(-20);
  const suggestion = await buildCallSuggestion(
    {
      mode: "call_copilot",
      latestUtterance: transcriptText,
      recentTranscript: updatedTranscript,
      screenContext: request.screenContext,
      salesContext: request.salesContext,
      conversationState: {
        summary: customerNeed.summary,
        lastCustomerUtterance: transcriptText,
        lastCustomerIntent: customerNeed.summary,
        lastCustomerNeedCategory: customerNeed.category,
        lastCustomerType: "unknown",
        confidence: customerNeed.confidence,
        lastUpdatedISO: transcriptEntry.timestampISO
      }
    },
    env
  );

  return {
    transcriptText,
    source: request.source,
    speaker,
    speakerConfidence: 1,
    reason: "System audio mapped to customer speech.",
    ignored: false,
    transcriptEntry,
    customerNeedCategory: customerNeed.category,
    customerNeedSummary: customerNeed.summary,
    suggestion
  };
}
