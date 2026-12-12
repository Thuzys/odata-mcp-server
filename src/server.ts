import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { openOrderStore } from "./orders/store.js";
import { registerCreateOrderDraft } from "./tools/create-order-draft.js";
import { registerGetProduct } from "./tools/get-product.js";
import { registerListCategories } from "./tools/list-categories.js";
import { registerSearchCustomers } from "./tools/search-customers.js";
import { registerSearchProducts } from "./tools/search-products.js";

/** Builds the server with every tool registered. Transport-agnostic: stdio, HTTP and tests all call this. */
export function createServer(): McpServer {
    const server = new McpServer({
        name: "odata-mcp-server",
        version: "0.0.0",
    });

    registerListCategories(server);
    registerSearchProducts(server);
    registerGetProduct(server);
    registerSearchCustomers(server);
    registerCreateOrderDraft(server, openOrderStore());

    return server;
}
