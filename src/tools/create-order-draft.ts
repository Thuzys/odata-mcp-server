import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { errorResult, jsonResult, withErrorHandling } from "../middleware.js";
import { createOrderDraft } from "../orders/create-draft.js";
import type { OrderStore } from "../orders/store.js";

export const createOrderDraftInput = {
    customerId: z.string().regex(/^[A-Za-z]{5}$/, "Customer IDs are 5 letters, e.g. ALFKI.")
        .describe("The customer's 5-letter ID, e.g. ALFKI. Find it with search_customers.")
        .transform((id) => id.toUpperCase()), // Northwind ignores case, so 'alfki' must hash like 'ALFKI'
    lines: z.array(z.object({
        productId: z.number().int().positive().describe("Product ID from search_products."),
        quantity: z.number().int().min(1).max(1000).describe("Units to order, 1 to 1000."),
    })).min(1).max(20) // also keeps the product check to one Northwind response (it returns at most 20 rows)
        .superRefine((lines, ctx) => {
            const seen = new Set<number>();
            for (const { productId } of lines) {
                if (seen.has(productId)) {
                    ctx.addIssue({
                        code: "custom",
                        message: `Product ${productId} appears on more than one line; combine them into one line.`,
                    });
                }
                seen.add(productId);
            }
        })
        .describe("What to order: one line per product, 1 to 20 lines."),
    idempotencyKey: z.guid()
        .describe(
            "A UUID you generate for this order, e.g. 7c9e6679-7425-40de-944b-e07fc1f90ae7. " +
            "Generate a NEW one for every new order. If a call fails or times out, retry with the SAME key " +
            "and the same customer and lines: you get the original draft back instead of a duplicate.",
        )
        .transform((key) => key.toLowerCase()),
};

export function registerCreateOrderDraft(server: McpServer, store: OrderStore): void {
    server.registerTool(
        "create_order_draft",
        {
            title: "Create order draft",
            description:
                "Create an order DRAFT for a Northwind customer. It is not an order yet: show it to the user to confirm. " +
                "Checks that the customer and every product exist and that no product is discontinued, and reports all " +
                "problems at once. A quantity above current stock still creates the draft, with a warning. " +
                "Prices are fixed at draft time. All money amounts are integer cents (unitPriceCents, lineTotalCents, " +
                "totalCents): divide by 100 when showing them; Northwind does not state a currency. " +
                "Safe to retry: the same idempotencyKey with the same customer and lines returns the original draft " +
                "with replayed: true instead of creating another.",
            inputSchema: createOrderDraftInput,
            outputSchema: {
                replayed: z.boolean()
                    .describe("True if this key was already used for this exact order: nothing new was created."),
                draftId: z.string(),
                status: z.literal("draft").describe("Not an order yet: a person must confirm it."),
                customer: z.object({ id: z.string(), companyName: z.string() }),
                lines: z.array(z.object({
                    productId: z.number().int(),
                    productName: z.string(),
                    unitPriceCents: z.number().int(),
                    quantity: z.number().int(),
                    lineTotalCents: z.number().int(),
                })),
                totalCents: z.number().int().describe("Order total in cents: divide by 100 for display."),
                warnings: z.array(z.string())
                    .describe("Things the person confirming should know, e.g. not enough stock."),
                createdAt: z.string().describe("When the draft was first created (ISO 8601)."),
            },
            annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
        },
        withErrorHandling(async (request, extra) => {
            // Keys are scoped per caller. Over stdio nobody authenticates: it's one local user.
            // With HTTP auth (Milestone 6), authInfo identifies the caller.
            const owner = extra.authInfo?.clientId ?? "local";
            const result = await createOrderDraft(store, owner, request);
            return "error" in result
                ? errorResult(result.error)
                : jsonResult({ replayed: result.replayed, ...result.draft });
        }),
    );
}
