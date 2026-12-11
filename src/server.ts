import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerGetProduct } from "./tools/get-product.js";
import { registerListCategories } from "./tools/list-categories.js";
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

    return server;
}
