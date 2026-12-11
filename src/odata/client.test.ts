import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { odataGet, odataString } from "./client.js";

const anyJson = z.unknown();

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe("odataGet retries", () => {
    it.each([429, 503])("retries HTTP %i responses", async (status) => {
        vi.useFakeTimers();
        vi.spyOn(Math, "random").mockReturnValue(0.5);
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response("", { status }))
            .mockResolvedValueOnce(new Response('{"value":[]}', { status: 200 }));
        vi.stubGlobal("fetch", fetchMock);

        const result = odataGet("Products", {}, anyJson);
        await vi.runAllTimersAsync();

        await expect(result).resolves.toEqual({ value: [] });
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("retries network errors", async () => {
        vi.useFakeTimers();
        vi.spyOn(Math, "random").mockReturnValue(0.5);
        const fetchMock = vi.fn()
            .mockRejectedValueOnce(new TypeError("fetch failed"))
            .mockResolvedValueOnce(new Response('{"value":[]}', { status: 200 }));
        vi.stubGlobal("fetch", fetchMock);

        const result = odataGet("Products", {}, anyJson);
        await vi.runAllTimersAsync();

        await expect(result).resolves.toEqual({ value: [] });
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("gives up after 3 attempts", async () => {
        vi.useFakeTimers();
        vi.spyOn(Math, "random").mockReturnValue(0.5);
        const fetchMock = vi.fn(async () => new Response("", { status: 503, statusText: "Service Unavailable" }));
        vi.stubGlobal("fetch", fetchMock);

        const result = expect(odataGet("Products", {}, anyJson)).rejects.toThrow("503 Service Unavailable");
        await vi.runAllTimersAsync();

        await result;
        expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it.each([
        [429, "2", 2_000],
        [503, "3600", 5_000],
    ])("on HTTP %i with Retry-After: %s, waits %ims before retrying", async (status, retryAfter, expectedDelay) => {
        vi.useFakeTimers();
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response("", { status, headers: { "Retry-After": retryAfter } }))
            .mockResolvedValueOnce(new Response('{"value":[]}', { status: 200 }));
        vi.stubGlobal("fetch", fetchMock);

        const result = odataGet("Products", {}, anyJson);

        await vi.advanceTimersByTimeAsync(expectedDelay - 1);
        expect(fetchMock).toHaveBeenCalledTimes(1);

        await vi.advanceTimersByTimeAsync(1);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        await expect(result).resolves.toEqual({ value: [] });
    });

    it.each([
        [400, "Bad Request"],
        [501, "Not Implemented"],
    ])("does not retry HTTP %i responses", async (status, statusText) => {
        const fetchMock = vi.fn(async () => new Response("", { status, statusText }));
        vi.stubGlobal("fetch", fetchMock);

        await expect(odataGet("Products", {}, anyJson)).rejects.toThrow(`${status} ${statusText}`);
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});

describe("odataString", () => {
    it("quotes and escapes single quotes", () => {
        expect(odataString("Bob's Chai")).toBe("'Bob''s Chai'");
    });
});
