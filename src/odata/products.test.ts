import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchProducts } from "./products.js";

afterEach(() => {
    vi.unstubAllGlobals();
});

async function requestUrlFor(...args: Parameters<typeof fetchProducts>): Promise<URL> {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
        new Response('{"value":[]}', { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await fetchProducts(...args);

    const request = fetchMock.mock.calls[0]?.[0];
    if (!(request instanceof Request)) {
        throw new Error("Expected fetch to receive a Request.");
    }
    return new URL(request.url);
}

describe("fetchProducts filters", () => {
    it("builds filters from validated criteria and escapes OData quotes", async () => {
        const url = await requestUrlFor({ name: "Bob's Chai", maxPrice: 20 });

        expect(url.searchParams.get("$filter")).toBe(
            "contains(ProductName,'Bob''s Chai') and UnitPrice le 20",
        );
    });

    it("omits $filter when no criteria are provided", async () => {
        const url = await requestUrlFor();

        expect(url.searchParams.has("$filter")).toBe(false);
    });
});
