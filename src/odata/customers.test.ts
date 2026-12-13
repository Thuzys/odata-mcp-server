import { afterEach, describe, expect, it, vi } from "vitest";
import { searchCustomers } from "./customers.js";

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("searchCustomers query", () => {
    it("filters by company name with OData quotes escaped", async () => {
        const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ "@odata.count": 0, value: [] }));
        vi.stubGlobal("fetch", fetchMock);

        await searchCustomers({ companyName: "Bob's", top: 10, skip: 0 });

        const request = fetchMock.mock.calls[0]?.[0] as Request;
        expect(new URL(request.url).searchParams.get("$filter")).toBe("contains(CompanyName,'Bob''s')");
    });
});
