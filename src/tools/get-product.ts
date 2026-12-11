import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { errorResult, jsonResult, withErrorHandling } from "../middleware.js";
import { getProduct } from "../odata/products.js";

export function registerGetProduct(server: McpServer): void {
    server.registerTool(
        "get_product",
        {
            title: "Get product",
            description:
                "Get one product from the Northwind catalogue by its ID: unit price (Northwind does not state a currency), " +
                "packaging (quantityPerUnit), stock (unitsInStock, unitsOnOrder), whether it is discontinued, " +
                "its category and its supplier (company name and country). " +
                "If you don't know the ID, find it with search_products first.",
            inputSchema: {
                id: z.number().int().positive().describe("The product ID, as returned by search_products."),
            },
            outputSchema: {
                id: z.number().int(),
                name: z.string(),
                unitPrice: z.number(),
                quantityPerUnit: z.string().describe("How the product is packaged, e.g. '10 boxes x 20 bags'."),
                unitsInStock: z.number().int(),
                unitsOnOrder: z.number().int().describe("Units already ordered from the supplier, not yet in stock."),
                discontinued: z.boolean().describe("True if the product is no longer sold."),
                category: z.object({ id: z.number().int(), name: z.string() }),
                supplier: z.object({ id: z.number().int(), companyName: z.string(), country: z.string() }),
            },
            annotations: { readOnlyHint: true, openWorldHint: true },
        },
        withErrorHandling(async ({ id }) => {
            const product = await getProduct(id);
            return product
                ? jsonResult(product)
                : errorResult(`No product with ID ${id}. Use search_products to find valid product IDs.`);
        }),
    );
}
