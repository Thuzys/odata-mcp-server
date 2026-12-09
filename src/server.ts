import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerEcho } from "./tools/echo.js";
import { registerSearchProducts } from "./tools/search-products.js";

/** Builds the server with every tool registered. Transport-agnostic: stdio, HTTP and tests all call this. */
export function createServer(): McpServer {
    const server = new McpServer({
        name: "odata-mcp-server",
        version: "0.0.0",
    });

    registerEcho(server);
    registerSearchProducts(server);

    return server;
}
