import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { jsonResult, withErrorHandling } from "../middleware.js";
import { searchCustomers } from "../odata/customers.js";
import { pageInput, pageOutput, searchText } from "./shared.js";

export function registerSearchCustomers(server: McpServer): void {
    server.registerTool(
        "search_customers",
        {
            title: "Search customers",
            description:
                "Find Northwind customers (companies) by name, to get the customer ID that create_order_draft needs. " +
                "With no companyName it lists every customer. Results are sorted by customer ID and paged: you get at most " +
                "`top` customers, the `total` number of matches, and `nextSkip` (pass it as `skip` for the next page; " +
                "null means this is the last page). Each customer has only id, companyName and country.",
            inputSchema: {
                companyName: searchText.optional()
                    .describe("Case-insensitive part of the company name, e.g. 'alfreds' or 'market'."),
                ...pageInput,
            },
            outputSchema: {
                ...pageOutput,
                customers: z.array(z.object({
                    id: z.string().describe("The 5-letter customer ID, e.g. ALFKI. Pass as customerId to create_order_draft."),
                    companyName: z.string(),
                    country: z.string(),
                })),
            },
            annotations: { readOnlyHint: true, openWorldHint: true },
        },
        withErrorHandling(async (search) => jsonResult(await searchCustomers(search))),
    );
}
