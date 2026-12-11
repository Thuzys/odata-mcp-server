import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { HTTPError, NetworkError, SchemaValidationError, TimeoutError } from "ky";
import { RETRYABLE_STATUSES } from "./odata/client.js";

/** Success result: the data as `structuredContent`, and the same data as compact JSON text for the model. */
export function jsonResult(data: Record<string, unknown>): CallToolResult {
    return { structuredContent: data, content: [{ type: "text", text: JSON.stringify(data) }] };
}

/** Tool-level error: the model sees it and can act on it (unlike a JSON-RPC protocol error). */
export function errorResult(message: string): CallToolResult {
    return { isError: true, content: [{ type: "text", text: message }] };
}

/**
 * Turns a thrown error into a tool-level error with a message that tells the model whether retrying makes sense.
 * Upstream details (URLs, response bodies) stay out of the model's context; the full error goes to stderr.
 * Wrap every tool handler with it.
 */
// ponytail: wrapped per handler, so nothing enforces it and it doesn't know the tool name.
// Move to one registerTool(server, name, config, handler) helper when Milestone 7 logs need the name.
export function withErrorHandling<Args extends unknown[]>(
    handler: (...args: Args) => Promise<CallToolResult>,
): (...args: Args) => Promise<CallToolResult> {
    return async (...args) => {
        try {
            return await handler(...args);
        } catch (error) {
            console.error(error); // stderr: stdout is the MCP channel
            return errorResult(messageForAgent(error));
        }
    };
}

function messageForAgent(error: unknown): string {
    const status = error instanceof HTTPError ? `${error.response.status} ${error.response.statusText}` : undefined;

    if (error instanceof TimeoutError || error instanceof NetworkError ||
        (error instanceof HTTPError && RETRYABLE_STATUSES.includes(error.response.status))) {
        const reason = status ?? (error instanceof TimeoutError ? "timed out" : "network error");
        return `Northwind, the product catalogue service, is unavailable right now (${reason}). ` +
            "Retries were already attempted; try again in a minute.";
    }
    if (error instanceof HTTPError || error instanceof SchemaValidationError) {
        return `Northwind returned an unexpected response (${status ?? "unexpected data"}). ` +
            "This is a server-side problem; retrying won't help.";
    }
    return "The tool failed with an internal error. This is a server-side problem; retrying won't help.";
}
