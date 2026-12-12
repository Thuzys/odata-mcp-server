import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createOrderDraftInput } from "./create-order-draft.js";

const input = z.object(createOrderDraftInput);
const KEY = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

describe("create_order_draft input", () => {
    it("rejects the same product on two lines", () => {
        const result = input.safeParse({
            customerId: "ALFKI",
            lines: [{ productId: 1, quantity: 10 }, { productId: 1, quantity: 5 }],
            idempotencyKey: KEY,
        });

        expect(result.error?.issues.map((issue) => issue.message)).toEqual([
            "Product 1 appears on more than one line; combine them into one line.",
        ]);
    });

    it("normalises case, so a retry with 'alfki' or an upper-case key is the same request", () => {
        const parsed = input.parse({
            customerId: "alfki",
            lines: [{ productId: 1, quantity: 10 }],
            idempotencyKey: KEY.toUpperCase(),
        });

        expect(parsed).toMatchObject({ customerId: "ALFKI", idempotencyKey: KEY });
    });

    it("rejects a key that isn't UUID-shaped", () => {
        const result = input.safeParse({ customerId: "ALFKI", lines: [{ productId: 1, quantity: 1 }], idempotencyKey: "order-1" });

        expect(result.success).toBe(false);
    });
});
