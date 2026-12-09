import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

/**
 * Turns a thrown error into a tool-level error (`isError: true`) the model can read and react to,
 * instead of a protocol error. Wrap every tool handler with it.
 */
export function withErrorHandling<Args extends unknown[]>(
    handler: (...args: Args) => Promise<CallToolResult>,
): (...args: Args) => Promise<CallToolResult> {
    return async (...args) => {
        try {
            return await handler(...args);
        } catch (error) {
            return {
                isError: true,
                content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }],
            };
        }
    };
}
