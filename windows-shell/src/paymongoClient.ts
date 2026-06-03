import type { CreatePaymentLinkRequest, CreatePaymentLinkResponse } from "./types";

type PayMongoError = {
  detail?: string;
  title?: string;
};

type PayMongoPaymentIntentResponse = {
  data?: {
    id?: string;
    attributes?: {
      client_key?: string;
    };
  };
  errors?: PayMongoError[];
};

type PayMongoPaymentMethodResponse = {
  data?: {
    id?: string;
  };
  errors?: PayMongoError[];
};

type PayMongoAttachResponse = {
  data?: {
    id?: string;
    attributes?: {
      status?: string;
      next_action?: {
        code?: {
          image_url?: string;
          test_url?: string;
        };
        redirect?: {
          url?: string;
        };
      };
      payments?: Array<{
        id?: string;
        attributes?: {
          external_reference_number?: string;
          statement_descriptor?: string;
        };
      }>;
    };
  };
  errors?: PayMongoError[];
};

function payMongoAuthHeader(secretKey: string): string {
  return `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`;
}

async function parsePayMongoResponse<T extends { errors?: PayMongoError[] }>(
  response: Response,
  fallbackMessage: string
): Promise<T> {
  const body = (await response.json()) as T;
  if (!response.ok) {
    const message = body.errors?.map((error) => error.detail || error.title).filter(Boolean).join("; ");
    throw new Error(message || `${fallbackMessage} Status ${response.status}.`);
  }

  return body;
}

async function normalizeQrImageData(imageData: string): Promise<string> {
  if (imageData.startsWith("data:image/")) {
    return imageData;
  }

  if (/^https?:\/\//i.test(imageData)) {
    const response = await fetch(imageData);
    if (!response.ok) {
      throw new Error(`Unable to download PayMongo QR Ph image. Status ${response.status}.`);
    }

    const contentType = response.headers.get("content-type") || "image/png";
    const bytes = Buffer.from(await response.arrayBuffer());
    return `data:${contentType};base64,${bytes.toString("base64")}`;
  }

  return `data:image/png;base64,${imageData}`;
}

export async function createPayMongoPaymentLink(input: CreatePaymentLinkRequest, secretKey: string | undefined): Promise<CreatePaymentLinkResponse> {
  if (!secretKey) {
    throw new Error("PAYMONGO_SECRET_KEY is missing.");
  }

  const amount = Math.max(0, Math.round(input.amountCents));
  if (amount <= 0) {
    throw new Error("Payment amount must be greater than zero.");
  }

  const authHeader = payMongoAuthHeader(secretKey);
  const paymentIntentResponse = await fetch("https://api.paymongo.com/v1/payment_intents", {
    method: "POST",
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      data: {
        attributes: {
          amount,
          currency: "PHP",
          payment_method_allowed: ["qrph"],
          description: input.description,
          statement_descriptor: input.remarks ?? "Ely Sales Agent"
        }
      }
    })
  });

  const paymentIntent = await parsePayMongoResponse<PayMongoPaymentIntentResponse>(
    paymentIntentResponse,
    "PayMongo QR Ph payment intent creation failed."
  );
  const paymentIntentId = paymentIntent.data?.id;
  const clientKey = paymentIntent.data?.attributes?.client_key;
  if (!paymentIntentId || !clientKey) {
    throw new Error("PayMongo did not return a QR Ph payment intent id and client key.");
  }

  const paymentMethodResponse = await fetch("https://api.paymongo.com/v1/payment_methods", {
    method: "POST",
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      data: {
        attributes: {
          type: "qrph"
        }
      }
    })
  });

  const paymentMethod = await parsePayMongoResponse<PayMongoPaymentMethodResponse>(
    paymentMethodResponse,
    "PayMongo QR Ph payment method creation failed."
  );
  const paymentMethodId = paymentMethod.data?.id;
  if (!paymentMethodId) {
    throw new Error("PayMongo did not return a QR Ph payment method id.");
  }

  const attachResponse = await fetch(`https://api.paymongo.com/v1/payment_intents/${paymentIntentId}/attach`, {
    method: "POST",
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      data: {
        attributes: {
          client_key: clientKey,
          payment_method: paymentMethodId
        }
      }
    })
  });

  const attachedIntent = await parsePayMongoResponse<PayMongoAttachResponse>(
    attachResponse,
    "PayMongo QR Ph payment method attachment failed."
  );
  const qrImage = attachedIntent.data?.attributes?.next_action?.code?.image_url;
  if (!qrImage) {
    throw new Error("PayMongo did not return a QR Ph image. Check that QR Ph is enabled for this account.");
  }

  const payment = attachedIntent.data?.attributes?.payments?.[0];
  const referenceNumber =
    payment?.attributes?.external_reference_number ||
    payment?.id ||
    attachedIntent.data?.id ||
    paymentIntentId;

  return {
    checkoutUrl: attachedIntent.data?.attributes?.next_action?.redirect?.url ?? "",
    referenceNumber,
    qrCodeBase64: await normalizeQrImageData(qrImage),
    testUrl: attachedIntent.data?.attributes?.next_action?.code?.test_url
  };
}
