import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { withErrorHandling } from "../middleware.js";
import { fetchProducts } from "../odata/products.js";

export function registerSearchProducts(server: McpServer): void {
    server.registerTool(
        "search_products",
        {
            title: "Search products",
            description: "Search Northwind products by optional name substring and maximum unit price.",
            inputSchema: {
                name: z.string().trim().min(1).max(100)
                .regex(/^[\p{L}\p{N} '.,&-]+$/u, "Use only letters, numbers, spaces and ' . , & -")
                .optional()
                    .describe("Product name or substring to search for."),
                maxPrice: z.number().positive().optional()
                    .describe("Only include products with a unit price at or below this amount."),
            },
        },
        withErrorHandling(async ({ name, maxPrice }) => {
            const products = await fetchProducts({ name, maxPrice });
            return {
                content: [{ type: "text", text: JSON.stringify(products, null, 2) ?? "null" }],
            };
        }),
    );
}
