import { afterEach, describe, expect, it, vi } from "vitest";
import { createPayMongoPaymentLink } from "./paymongoClient";

function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init
  });
}

describe("paymongoClient", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates a QR Ph payment and returns PayMongo's scannable QR image", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            id: "pi_test",
            attributes: {
              client_key: "pi_test_client"
            }
          }
        })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            id: "pm_test"
          }
        })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            id: "pi_test",
            attributes: {
              next_action: {
                code: {
                  image_url: "https://paymongo.test/qr.png",
                  test_url: "https://paymongo.test/qrph/simulate"
                }
              },
              payments: [
                {
                  id: "pay_test",
                  attributes: {
                    external_reference_number: "REF123"
                  }
                }
              ]
            }
          }
        })
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([137, 80, 78, 71]), {
          status: 200,
          headers: { "content-type": "image/png" }
        })
      );

    const result = await createPayMongoPaymentLink(
      {
        amountCents: 12500,
        description: "Ely Sales Order #1",
        remarks: "Customer: Test"
      },
      "sk_test_123"
    );

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.paymongo.com/v1/payment_intents");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({
      data: {
        attributes: {
          amount: 12500,
          currency: "PHP",
          payment_method_allowed: ["qrph"]
        }
      }
    });
    expect(fetchMock.mock.calls[1][0]).toBe("https://api.paymongo.com/v1/payment_methods");
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toMatchObject({
      data: {
        attributes: {
          type: "qrph"
        }
      }
    });
    expect(fetchMock.mock.calls[2][0]).toBe("https://api.paymongo.com/v1/payment_intents/pi_test/attach");
    expect(JSON.parse(String(fetchMock.mock.calls[2][1]?.body))).toMatchObject({
      data: {
        attributes: {
          client_key: "pi_test_client",
          payment_method: "pm_test"
        }
      }
    });
    expect(result.referenceNumber).toBe("REF123");
    expect(result.qrCodeBase64).toBe("data:image/png;base64,iVBORw==");
    expect(result.testUrl).toBe("https://paymongo.test/qrph/simulate");
  });
});
