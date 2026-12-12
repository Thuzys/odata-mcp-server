import { z } from "zod";
import { nextSkip, odataGet, odataGetEntity, odataString } from "./client.js";

// Only these three fields are ever requested: Northwind customers also hold a contact person, phone and address,
// which an agent doesn't need (no personal data).
const CUSTOMER_FIELDS = "CustomerID,CompanyName,Country";

const Customer = z.object({
    CustomerID: z.string(),
    CompanyName: z.string(),
    Country: z.string(),
}).transform((c) => ({ id: c.CustomerID, companyName: c.CompanyName, country: c.Country }));

const CustomerPage = z.object({
    "@odata.count": z.number(),
    value: z.array(Customer),
});

export interface CustomerSearch {
    companyName?: string;
    top: number;
    skip: number;
}

export async function searchCustomers(search: CustomerSearch) {
    const params: Record<string, string> = {
        $select: CUSTOMER_FIELDS,
        $orderby: "CustomerID", // stable order for skip-based paging
        $count: "true",
        $top: String(search.top),
        $skip: String(search.skip),
    };
    if (search.companyName !== undefined) {
        params.$filter = `contains(CompanyName,${odataString(search.companyName)})`;
    }

    const page = await odataGet("Customers", params, CustomerPage);
    const total = page["@odata.count"];
    return { total, nextSkip: nextSkip(search.skip, page.value.length, total), customers: page.value };
}

/** The customer with this ID, or `undefined` if there is none. */
export function getCustomer(id: string) {
    return odataGetEntity(`Customers(${odataString(id)})`, { $select: CUSTOMER_FIELDS }, Customer);
}
