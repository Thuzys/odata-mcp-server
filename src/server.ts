import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { openOrderStore, type OrderStore } from "./orders/store.js";
import { registerCreateOrderDraft } from "./tools/create-order-draft.js";
import { registerGetProduct } from "./tools/get-product.js";
import { registerListCategories } from "./tools/list-categories.js";
import { registerSearchCustomers } from "./tools/search-customers.js";
import { registerSearchProducts } from "./tools/search-products.js";

/**
 * Builds the server with every tool registered. Transport-agnostic: stdio, HTTP and tests all call this.
 * Tests pass `openOrderStore(":memory:")` so they never touch data/orders.db.
 */
export function createServer(store: OrderStore = openOrderStore()): McpServer {
    const server = new McpServer({
        name: "odata-mcp-server",
        version: "0.0.0",
    });

    registerListCategories(server);
    registerSearchProducts(server);
    registerGetProduct(server);
    registerSearchCustomers(server);
    registerCreateOrderDraft(server, store);

    return server;
}
