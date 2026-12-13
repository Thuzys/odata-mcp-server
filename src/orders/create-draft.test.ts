import { SchemaValidationError } from "ky";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubNorthwind } from "../test/fake-northwind.js";
import { createOrderDraft, type OrderRequest } from "./create-draft.js";
import { openOrderStore, type OrderStore } from "./store.js";

const KEY = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const request = (overrides: Partial<OrderRequest> = {}): OrderRequest => ({
    customerId: "ALFKI",
    lines: [{ productId: 1, quantity: 10 }, { productId: 2, quantity: 3 }],
    idempotencyKey: KEY,
    ...overrides,
});

let store: OrderStore;
beforeEach(() => {
    store = openOrderStore(":memory:");
});
afterEach(() => {
    vi.unstubAllGlobals();
});

describe("createOrderDraft", () => {
    it("creates a draft with prices and totals in exact cents", async () => {
        stubNorthwind();

        const result = await createOrderDraft(store, "local", request());

        expect(result).toMatchObject({
            replayed: false,
            draft: {
                status: "draft",
                customer: { id: "ALFKI", companyName: "Alfreds Futterkiste" },
                lines: [
                    { productId: 1, productName: "Chai", unitPriceCents: 1800, quantity: 10, lineTotalCents: 18000 },
                    { productId: 2, productName: "Chang", unitPriceCents: 2135, quantity: 3, lineTotalCents: 6405 },
                ],
                totalCents: 24405,
                warnings: [],
            },
        });
    });

    it("still creates the draft when stock is short, with a warning", async () => {
        stubNorthwind();

        const result = await createOrderDraft(store, "local", request({ lines: [{ productId: 1, quantity: 50 }] }));

        expect(result).toMatchObject({ draft: { warnings: ["Product 1: 50 requested, only 39 in stock."] } });
    });

    it("answers a retry from the store, even with the lines reordered, without calling Northwind", async () => {
        const fetchMock = stubNorthwind();
        const first = await createOrderDraft(store, "local", request());
        fetchMock.mockClear();

        const retry = await createOrderDraft(store, "local", request({ lines: [...request().lines].reverse() }));

        expect(retry).toEqual({ draft: "draft" in first ? first.draft : undefined, replayed: true });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("rejects a key reused for a different order", async () => {
        stubNorthwind();
        await createOrderDraft(store, "local", request());

        const reused = await createOrderDraft(store, "local", request({ lines: [{ productId: 1, quantity: 11 }] }));

        expect(reused).toEqual({ error: expect.stringContaining("already used for a different order") });
    });

    it("scopes keys per owner", async () => {
        stubNorthwind();

        const alice = await createOrderDraft(store, "alice", request());
        const bob = await createOrderDraft(store, "bob", request());

        expect(alice).toMatchObject({ replayed: false });
        expect(bob).toMatchObject({ replayed: false });
        expect("draft" in alice && "draft" in bob && alice.draft.draftId !== bob.draft.draftId).toBe(true);
    });

    it("reports every problem at once and stores nothing, so the key can be reused", async () => {
        stubNorthwind();

        const invalid = await createOrderDraft(store, "local", request({
            customerId: "ZZZZZ",
            lines: [{ productId: 999, quantity: 1 }, { productId: 5, quantity: 1 }],
        }));
        const fixed = await createOrderDraft(store, "local", request());

        expect(invalid).toEqual({
            error: [
                "No customer with ID ZZZZZ. Use search_customers to find valid customer IDs.",
                "No product with ID 999. Use search_products to find valid product IDs.",
                "Product 5 is discontinued and can't be ordered; remove that line.",
            ].join("\n"),
        });
        expect(fixed).toMatchObject({ replayed: false });
    });

    it("treats a price with more than 2 decimals as unexpected data", async () => {
        stubNorthwind();

        await expect(createOrderDraft(store, "local", request({ lines: [{ productId: 3, quantity: 1 }] })))
            .rejects.toBeInstanceOf(SchemaValidationError);
    });

    it("creates one draft when two calls with the same key race", async () => {
        stubNorthwind();

        // Both calls pass the "known key?" check before either reaches the INSERT.
        const results = await Promise.all([
            createOrderDraft(store, "local", request()),
            createOrderDraft(store, "local", request()),
        ]);

        const drafts = results.map((r) => ("draft" in r ? r : undefined));
        expect(drafts[0]?.draft.draftId).toBeDefined();
        expect(drafts[1]?.draft.draftId).toBe(drafts[0]?.draft.draftId);
        expect(drafts.map((d) => d?.replayed).sort()).toEqual([false, true]);
    });
});
