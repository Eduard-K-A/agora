import QRCode from "qrcode";
import type { CreatePaymentLinkRequest, CreatePaymentLinkResponse } from "./types";

type PayMongoLinkResponse = {
  data?: {
    attributes?: {
      checkout_url?: string;
      reference_number?: string;
    };
  };
  errors?: Array<{ detail?: string; title?: string }>;
};

export async function createPayMongoPaymentLink(
  input: CreatePaymentLinkRequest,
  secretKey: string | undefined
): Promise<CreatePaymentLinkResponse> {
  if (!secretKey) {
    throw new Error("PAYMONGO_SECRET_KEY is missing.");
  }

  const amount = Math.max(0, Math.round(input.amountCents));
  if (amount <= 0) {
    throw new Error("Payment amount must be greater than zero.");
  }

  const response = await fetch("https://api.paymongo.com/v1/links", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      data: {
        attributes: {
          amount,
          description: input.description,
          remarks: input.remarks ?? ""
        }
      }
    })
  });

  const body = (await response.json()) as PayMongoLinkResponse;
  if (!response.ok) {
    const message = body.errors?.map((error) => error.detail || error.title).filter(Boolean).join("; ");
    throw new Error(message || `PayMongo link creation failed with status ${response.status}.`);
  }

  const checkoutUrl = body.data?.attributes?.checkout_url;
  const referenceNumber = body.data?.attributes?.reference_number;
  if (!checkoutUrl || !referenceNumber) {
    throw new Error("PayMongo response did not include a checkout URL and reference number.");
  }

  const qrCodeBase64 = await QRCode.toDataURL(checkoutUrl, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 360
  });

  return {
    checkoutUrl,
    referenceNumber,
    qrCodeBase64
  };
}
