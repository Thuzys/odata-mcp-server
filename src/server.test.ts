import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openOrderStore } from "./orders/store.js";
import { createServer } from "./server.js";
import { stubNorthwind } from "./test/fake-northwind.js";

// A real MCP client talks to the real server through an in-memory transport: the same JSON-RPC messages a host
// sends (initialize, tools/list, tools/call), including the SDK's input and output validation. Only Northwind is fake.
let client: Client;
beforeEach(async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await createServer(openOrderStore(":memory:")).connect(serverTransport);
    client = new Client({ name: "test-client", version: "0.0.0" });
    await client.connect(clientTransport);
});
afterEach(async () => {
    await client.close();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

/** Northwind answers every request with this JSON. */
function northwindReturns(body: unknown) {
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json(body));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
}

const readOnly = { readOnlyHint: true, openWorldHint: true };

describe("MCP server", () => {
    it("lists every tool with its safety annotations", async () => {
        const { tools } = await client.listTools();

        expect(Object.fromEntries(tools.map((tool) => [tool.name, tool.annotations]))).toEqual({
            list_categories: readOnly,
            search_products: readOnly,
            get_product: readOnly,
            search_customers: readOnly,
            create_order_draft: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
        });
    });

    // The server checks each result against the tool's outputSchema, so a mismatch would come back as isError.
    it.each([
        [
            "list_categories", {},
            { value: [{ CategoryID: 1, CategoryName: "Beverages", Description: "Soft drinks, coffees, teas" }] },
            { categories: [{ id: 1, name: "Beverages", description: "Soft drinks, coffees, teas" }] },
        ],
        [
            "search_products", { name: "chai" },
            { "@odata.count": 1, value: [{ ProductID: 1, ProductName: "Chai", UnitPrice: 18, Category: { CategoryName: "Beverages" } }] },
            { total: 1, nextSkip: null, products: [{ id: 1, name: "Chai", unitPrice: 18, category: "Beverages" }] },
        ],
        [
            "get_product", { id: 1 },
            {
                ProductID: 1, ProductName: "Chai", UnitPrice: 18, QuantityPerUnit: "10 boxes x 20 bags",
                UnitsInStock: 39, UnitsOnOrder: 0, Discontinued: false,
                Category: { CategoryID: 1, CategoryName: "Beverages" },
                Supplier: { SupplierID: 1, CompanyName: "Exotic Liquids", Country: "UK" },
            },
            {
                id: 1, name: "Chai", unitPrice: 18, quantityPerUnit: "10 boxes x 20 bags",
                unitsInStock: 39, unitsOnOrder: 0, discontinued: false,
                category: { id: 1, name: "Beverages" },
                supplier: { id: 1, companyName: "Exotic Liquids", country: "UK" },
            },
        ],
        [
            "search_customers", { companyName: "alfreds" },
            { "@odata.count": 1, value: [{ CustomerID: "ALFKI", CompanyName: "Alfreds Futterkiste", Country: "Germany" }] },
            { total: 1, nextSkip: null, customers: [{ id: "ALFKI", companyName: "Alfreds Futterkiste", country: "Germany" }] },
        ],
    ])("%s returns structured content that matches its outputSchema", async (name, args, northwind, expected) => {
        northwindReturns(northwind);

        const result = await client.callTool({ name, arguments: args });

        expect(result.isError).toBeFalsy();
        expect(result.structuredContent).toEqual(expected);
    });

    it("rejects invalid arguments as a tool error, without calling Northwind", async () => {
        const fetchMock = northwindReturns({});

        const result = await client.callTool({ name: "search_products", arguments: { top: 99 } });

        expect(result.isError).toBe(true);
        expect(result.content).toEqual([{ type: "text", text: expect.stringContaining("Input validation error") }]);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("tells the model to try again later when Northwind stays unavailable", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(Math, "random").mockReturnValue(0); // ky's full jitter waits random() * backoff: no waiting
        const fetchMock = vi.fn<typeof fetch>(async () => new Response("", { status: 503, statusText: "Service Unavailable" }));
        vi.stubGlobal("fetch", fetchMock);

        const result = await client.callTool({ name: "list_categories", arguments: {} });

        expect(result.isError).toBe(true);
        expect(result.content).toEqual([{ type: "text", text: expect.stringContaining("try again in a minute") }]);
        expect(fetchMock).toHaveBeenCalledTimes(3); // the first attempt and 2 retries
    });

    it("answers a retried create_order_draft with the original draft, without creating another", async () => {
        const fetchMock = stubNorthwind();
        const call = {
            name: "create_order_draft",
            arguments: {
                customerId: "ALFKI",
                lines: [{ productId: 1, quantity: 2 }],
                idempotencyKey: "7c9e6679-7425-40de-944b-e07fc1f90ae7",
            },
        };

        const first = await client.callTool(call);
        const retry = await client.callTool(call);

        expect(first.structuredContent).toMatchObject({ replayed: false, status: "draft", totalCents: 3600 });
        expect(retry.structuredContent).toEqual({ ...(first.structuredContent as object), replayed: true });
        expect(fetchMock).toHaveBeenCalledTimes(2); // customer and products, for the first call only
    });
});
