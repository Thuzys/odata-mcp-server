import { createHash, randomUUID } from "node:crypto";
import { getCustomer } from "../odata/customers.js";
import { getProductsForOrder } from "../odata/products.js";
import type { OrderStore } from "./store.js";

/** Already validated and normalised by the tool's input schema (customer ID upper case, key lower case). */
export interface OrderRequest {
    customerId: string;
    lines: { productId: number; quantity: number }[];
    idempotencyKey: string;
}

/** Money is integer cents throughout: no floating-point arithmetic on amounts. */
export interface OrderDraft {
    draftId: string;
    status: "draft";
    customer: { id: string; companyName: string };
    lines: { productId: number; productName: string; unitPriceCents: number; quantity: number; lineTotalCents: number }[];
    totalCents: number;
    warnings: string[];
    createdAt: string;
}

export type CreateDraftResult = { draft: OrderDraft; replayed: boolean } | { error: string };

const KEY_REUSED =
    "This idempotencyKey was already used for a different order. " +
    "Use a new key for a new order; reuse a key only to retry the exact same request.";

/**
 * Idempotent: the same owner + key + payload always returns the same draft, even when two calls race.
 * 1. Known key: answer from the store, without calling Northwind.
 * 2. Otherwise validate against Northwind and build the draft.
 * 3. INSERT ... ON CONFLICT DO NOTHING. Not inserted means a parallel call stored first: answer as in 1.
 * A failed validation stores nothing, so the key can be reused once the request is fixed.
 */
export async function createOrderDraft(store: OrderStore, owner: string, request: OrderRequest): Promise<CreateDraftResult> {
    const requestHash = hashRequest(request);

    const known = replay(store, owner, request.idempotencyKey, requestHash);
    if (known) {
        return known;
    }

    const [customer, products] = await Promise.all([
        getCustomer(request.customerId),
        getProductsForOrder(request.lines.map((line) => line.productId)),
    ]);

    // Collect every problem, so the agent can fix them all in one retry.
    const problems: string[] = [];
    const warnings: string[] = [];
    const lines: OrderDraft["lines"] = [];
    if (!customer) {
        problems.push(`No customer with ID ${request.customerId}. Use search_customers to find valid customer IDs.`);
    }
    for (const { productId, quantity } of request.lines) {
        const product = products.find((p) => p.id === productId);
        if (!product) {
            problems.push(`No product with ID ${productId}. Use search_products to find valid product IDs.`);
        } else if (product.discontinued) {
            problems.push(`Product ${productId} is discontinued and can't be ordered; remove that line.`);
        } else {
            if (quantity > product.unitsInStock) {
                warnings.push(`Product ${productId}: ${quantity} requested, only ${product.unitsInStock} in stock.`);
            }
            lines.push({
                productId,
                productName: product.name,
                unitPriceCents: product.unitPriceCents,
                quantity,
                lineTotalCents: product.unitPriceCents * quantity,
            });
        }
    }
    if (!customer || problems.length > 0) {
        return { error: problems.join("\n") };
    }

    const draft: OrderDraft = {
        draftId: randomUUID(),
        status: "draft",
        customer: { id: customer.id, companyName: customer.companyName },
        lines,
        totalCents: lines.reduce((sum, line) => sum + line.lineTotalCents, 0),
        warnings,
        createdAt: new Date().toISOString(),
    };

    if (store.insert(owner, request.idempotencyKey, requestHash, draft)) {
        return { draft, replayed: false };
    }
    const raced = replay(store, owner, request.idempotencyKey, requestHash);
    if (!raced) {
        throw new Error("The insert conflicted, but no stored draft was found for the key.");
    }
    return raced;
}

/** The stored answer for this key, if any: the draft for the same payload, an error for a different one. */
function replay(store: OrderStore, owner: string, key: string, requestHash: string): CreateDraftResult | undefined {
    const stored = store.find(owner, key);
    if (!stored) {
        return undefined;
    }
    return stored.requestHash === requestHash ? { draft: stored.draft, replayed: true } : { error: KEY_REUSED };
}

/** Same customer, products and quantities give the same hash, whatever the line order. */
function hashRequest(request: OrderRequest): string {
    const canonical = {
        customerId: request.customerId,
        lines: request.lines
            .map(({ productId, quantity }) => ({ productId, quantity }))
            .sort((a, b) => a.productId - b.productId),
    };
    return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}
