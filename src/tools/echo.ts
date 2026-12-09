import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

export function registerEcho(server: McpServer): void {
    server.registerTool(
        "echo",
        {
            title: "Echo",
            description: "Return the provided message unchanged.",
            inputSchema: {
                message: z.string().min(1).describe("The message to echo."),
            },
        },
        async ({ message }) => ({
            content: [{ type: "text", text: message }],
        }),
    );
}
