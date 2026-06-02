import { describe, expect, it } from "vitest";
import { extractInventorySearchTerms, getInventoryContextForText } from "./sqliteBusinessData";

describe("sqliteBusinessData", () => {
  it("extracts inventory search terms from customer text", () => {
    expect(extractInventorySearchTerms("Can I buy 20 wireless barcode scanners?")).toEqual(
      expect.arrayContaining(["wireless", "barcode", "scanners", "scanner"])
    );
  });

  it("drops generic sales words from inventory search terms", () => {
    expect(extractInventorySearchTerms("The customer wants pieces of item stock")).toEqual([]);
  });

  it("queries the database successfully using WASM", async () => {
    const context = await getInventoryContextForText("wireless scanners");
    expect(Array.isArray(context)).toBe(true);
    if (context.length > 0) {
      expect(context[0].label).toContain("Inventory:");
      expect(context[0].summary).toContain("available");
    }
  });
});
