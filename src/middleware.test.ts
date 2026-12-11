import { HTTPError, NetworkError, SchemaValidationError, TimeoutError, type NormalizedOptions } from "ky";
import { afterEach, describe, expect, it, vi } from "vitest";
import { withErrorHandling } from "./middleware.js";

afterEach(() => {
    vi.restoreAllMocks();
});

const request = new Request("https://services.odata.org/V4/Northwind/Northwind.svc/Products");
const httpError = (status: number, statusText: string) =>
    new HTTPError(new Response("", { status, statusText }), request, {} as NormalizedOptions);

const unavailable = "is unavailable right now";
const dontRetry = "retrying won't help";

describe("withErrorHandling", () => {
    it.each([
        ["HTTP 503", httpError(503, "Service Unavailable"), `${unavailable} (503 Service Unavailable)`],
        ["HTTP 429", httpError(429, "Too Many Requests"), `${unavailable} (429 Too Many Requests)`],
        ["a timeout", new TimeoutError(request), `${unavailable} (timed out)`],
        ["a network error", new NetworkError(request), `${unavailable} (network error)`],
        ["HTTP 400", httpError(400, "Bad Request"), `unexpected response (400 Bad Request). This is a server-side problem; ${dontRetry}`],
        ["unexpected data", new SchemaValidationError([{ message: "Required" }]), `unexpected response (unexpected data)`],
        ["a bug in our code", new TypeError("x is undefined"), `internal error. This is a server-side problem; ${dontRetry}`],
    ])("turns %s into a tool error the model can act on", async (_, error, expected) => {
        const log = vi.spyOn(console, "error").mockImplementation(() => {});

        const result = await withErrorHandling(async () => {
            throw error;
        })();

        expect(result.isError).toBe(true);
        expect(result.content).toEqual([{ type: "text", text: expect.stringContaining(expected) }]);
        expect(JSON.stringify(result)).not.toContain("https://"); // upstream URLs stay out of the model's context
        expect(log).toHaveBeenCalledWith(error); // the full error still reaches stderr
    });
});
