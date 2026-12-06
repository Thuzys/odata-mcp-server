import { McpServer } from "@modelcontextprotocol/sdk/server/mcp";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({
    name: "odata-mcp-server",
    version: "0.0.0",
});

const MIN_MESSAGE_LENGTH = 1;

server.registerTool(
    "echo",
    {
        title: "Echo",
        description: "Return the provided message unchanged.",
        inputSchema: {
            message: z.string().describe("The message to echo.").min(MIN_MESSAGE_LENGTH),
        },
    },
    async ({ message }) => ({
        content: [{ type: "text", text: message }],
    }),
);

const transport = new StdioServerTransport();
await server.connect(transport);