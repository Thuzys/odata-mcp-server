import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { jsonResult, withErrorHandling } from "../middleware.js";
import { listCategories } from "../odata/categories.js";

export function registerListCategories(server: McpServer): void {
    server.registerTool(
        "list_categories",
        {
            title: "List product categories",
            description:
                "List every product category in the Northwind catalogue (there are only a few, so no paging), " +
                "each with its ID, name and a short description of what it contains. " +
                "Call this when the user asks for a kind of product (e.g. 'drinks', 'cheese', 'seafood') " +
                "and pass the matching category ID as categoryId to search_products.",
            outputSchema: {
                categories: z.array(z.object({
                    id: z.number().int().describe("Pass as categoryId to search_products."),
                    name: z.string(),
                    description: z.string().describe("What kind of products the category contains."),
                })),
            },
            annotations: { readOnlyHint: true, openWorldHint: true },
        },
        withErrorHandling(async () => jsonResult({ categories: await listCategories() })),
    );
}
