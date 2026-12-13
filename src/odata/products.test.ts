import { SchemaValidationError } from "ky";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getProduct, getProductsForOrder, searchProducts, type ProductSearch } from "./products.js";

afterEach(() => {
    vi.unstubAllGlobals();
});

const defaults: ProductSearch = { includeDiscontinued: false, top: 10, skip: 0 };

/** Fakes Northwind's Products response: `returned` rows out of `total` matches. */
function stubNorthwind(total: number, returned: number) {
    const value = Array.from({ length: returned }, (_, i) => ({
        "@odata.etag": 'W/"1,1"',
        ProductID: i + 1,
        ProductName: `Product ${i + 1}`,
        UnitPrice: 18,
        Category: { CategoryName: "Beverages" },
    }));
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ "@odata.count": total, value }));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
}

async function requestUrlFor(search: Partial<ProductSearch>): Promise<URL> {
    const fetchMock = stubNorthwind(0, 0);

    await searchProducts({ ...defaults, ...search });

    const request = fetchMock.mock.calls[0]?.[0];
    if (!(request instanceof Request)) {
        throw new Error("Expected fetch to receive a Request.");
    }
    return new URL(request.url);
}

describe("searchProducts query", () => {
    it("builds filters from validated criteria and escapes OData quotes", async () => {
        const url = await requestUrlFor({ name: "Bob's Chai", categoryId: 1, maxPrice: 20 });

        expect(url.searchParams.get("$filter")).toBe(
            "contains(ProductName,'Bob''s Chai') and CategoryID eq 1 and UnitPrice le 20 and Discontinued eq false",
        );
    });

    it("excludes discontinued products by default", async () => {
        const url = await requestUrlFor({});

        expect(url.searchParams.get("$filter")).toBe("Discontinued eq false");
    });

    it("omits $filter when there are no criteria and discontinued products are included", async () => {
        const url = await requestUrlFor({ includeDiscontinued: true });

        expect(url.searchParams.has("$filter")).toBe(false);
    });

    it("pages in a stable order and asks for the total count", async () => {
        const url = await requestUrlFor({ top: 5, skip: 10 });

        expect(Object.fromEntries(url.searchParams)).toMatchObject({
            $top: "5",
            $skip: "10",
            $orderby: "ProductID",
            $count: "true",
        });
    });
});

describe("searchProducts result", () => {
    it("renames Northwind fields and drops OData annotations", async () => {
        stubNorthwind(1, 1);

        const result = await searchProducts(defaults);

        expect(result.products).toEqual([{ id: 1, name: "Product 1", unitPrice: 18, category: "Beverages" }]);
    });

    it.each([
        // total, skip, returned, expected nextSkip
        [12, 0, 10, 10],
        [12, 10, 2, null],
        [10, 0, 10, null],
        [0, 0, 0, null],
        [12, 50, 0, null],
    ])("total %i, skip %i, %i returned: nextSkip is %s", async (total, skip, returned, nextSkip) => {
        stubNorthwind(total, returned);

        const result = await searchProducts({ ...defaults, skip });

        expect(result).toMatchObject({ total, nextSkip });
    });
});

describe("getProduct", () => {
    it("returns undefined when Northwind has no product with that ID", async () => {
        vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response("", { status: 404 })));

        await expect(getProduct(999)).resolves.toBeUndefined();
    });
});

describe("getProductsForOrder", () => {
    it("treats a cut-off response as unexpected data, instead of reporting the missing products as unknown", async () => {
        vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(Response.json({
            "@odata.nextLink": "Products?$skip=20",
            value: [],
        })));

        await expect(getProductsForOrder([1])).rejects.toBeInstanceOf(SchemaValidationError);
    });
});
