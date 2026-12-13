// Tests run offline: a request a test didn't fake fails at once, so neither the tests nor CI depend on Northwind.
// Plain assignment, not vi.stubGlobal: vi.unstubAllGlobals() in the tests then restores this guard, not the real fetch.
// A plain Error (not a network TypeError) is one ky doesn't retry, so the failure is immediate.
globalThis.fetch = async (input) => {
    const url = input instanceof Request ? input.url : String(input);
    throw new Error(`Unexpected real network call to ${url}: fake fetch in this test.`);
};
