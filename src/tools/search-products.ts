import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { jsonResult, withErrorHandling } from "../middleware.js";
import { searchProducts } from "../odata/products.js";

export function registerSearchProducts(server: McpServer): void {
    server.registerTool(
        "search_products",
        {
            title: "Search products",
            description:
                "Search the Northwind product catalogue. All filters are optional and combine with AND; " +
                "with no filters it lists every product. Discontinued products are left out unless includeDiscontinued is true. " +
                "Results are sorted by product ID and paged: you get at most `top` products, the `total` number of matches, " +
                "and `nextSkip` (pass it as `skip` to get the next page; null means this is the last page). " +
                "Each product has id, name, unitPrice (Northwind does not state a currency) and category name. " +
                "For stock, packaging and supplier, call get_product with the product's id.",
            inputSchema: {
                name: z.string().trim().min(1).max(100)
                    .regex(/^[\p{L}\p{N} '.,&-]+$/u, "Use only letters, numbers, spaces and ' . , & -")
                    .optional()
                    .describe("Case-insensitive part of the product name, e.g. 'chai' or 'sauce'."),
                categoryId: z.number().int().positive().optional()
                    .describe("Only products in this category. Get valid IDs from list_categories."),
                maxPrice: z.number().positive().optional()
                    .describe("Only products with a unit price at or below this amount."),
                includeDiscontinued: z.boolean().default(false)
                    .describe("Also return products that are no longer sold."),
                top: z.number().int().min(1).max(20).default(10)
                    .describe("Page size: how many products to return, 1 to 20."),
                skip: z.number().int().min(0).default(0)
                    .describe("How many matching products to skip. Use nextSkip from the previous result to get the next page."),
            },
            outputSchema: {
                total: z.number().int().describe("How many products match the filters, across all pages."),
                nextSkip: z.number().int().nullable()
                    .describe("Pass as skip to get the next page; null when this is the last page."),
                products: z.array(z.object({
                    id: z.number().int().describe("Pass to get_product for details."),
                    name: z.string(),
                    unitPrice: z.number(),
                    category: z.string().describe("Category name."),
                })),
            },
            annotations: { readOnlyHint: true, openWorldHint: true },
        },
        withErrorHandling(async (search) => jsonResult(await searchProducts(search))),
    );
}
