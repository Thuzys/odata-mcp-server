import { vi } from "vitest";

// Fake Northwind data. Prices like 21.35 are where floating-point maths goes wrong (21.35 * 3 = 64.05000000000001).
const CUSTOMERS = [{ CustomerID: "ALFKI", CompanyName: "Alfreds Futterkiste", Country: "Germany" }];
const PRODUCTS = [
    { ProductID: 1, ProductName: "Chai", UnitPrice: 18, UnitsInStock: 39, Discontinued: false },
    { ProductID: 2, ProductName: "Chang", UnitPrice: 21.35, UnitsInStock: 17, Discontinued: false },
    { ProductID: 3, ProductName: "Odd Price", UnitPrice: 9.999, UnitsInStock: 5, Discontinued: false },
    { ProductID: 5, ProductName: "Chef Anton's Gumbo Mix", UnitPrice: 21.35, UnitsInStock: 0, Discontinued: true },
];

/**
 * Fakes the two Northwind calls an order draft makes, from the data above:
 * `Customers('ID')` key lookups and `ProductID eq … or …` filters.
 */
export function stubNorthwind() {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
        const url = new URL((input as Request).url);
        const customerId = decodeURIComponent(url.pathname).match(/Customers\('(\w+)'\)$/)?.[1];
        if (customerId) {
            const customer = CUSTOMERS.find((c) => c.CustomerID === customerId);
            return customer ? Response.json(customer) : new Response("", { status: 404 });
        }
        const ids = [...(url.searchParams.get("$filter") ?? "").matchAll(/ProductID eq (\d+)/g)].map((m) => Number(m[1]));
        return Response.json({ value: PRODUCTS.filter((p) => ids.includes(p.ProductID)) });
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
}
