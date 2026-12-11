import { HTTPError } from "ky";
import { z } from "zod";
import { odataGet, odataString } from "./client.js";

// ponytail: schemas follow Northwind's live data (no nulls), not $metadata's nullable flags; a null fails as an unexpected response.

const ProductPage = z.object({
    "@odata.count": z.number(),
    value: z.array(
        z.object({
            ProductID: z.number(),
            ProductName: z.string(),
            UnitPrice: z.number(),
            Category: z.object({ CategoryName: z.string() }),
        }).transform((p) => ({
            id: p.ProductID,
            name: p.ProductName,
            unitPrice: p.UnitPrice,
            category: p.Category.CategoryName,
        })),
    ),
});

const ProductDetail = z.object({
    ProductID: z.number(),
    ProductName: z.string(),
    UnitPrice: z.number(),
    QuantityPerUnit: z.string(),
    UnitsInStock: z.number(),
    UnitsOnOrder: z.number(),
    Discontinued: z.boolean(),
    Category: z.object({ CategoryID: z.number(), CategoryName: z.string() }),
    Supplier: z.object({ SupplierID: z.number(), CompanyName: z.string(), Country: z.string() }),
}).transform((p) => ({
    id: p.ProductID,
    name: p.ProductName,
    unitPrice: p.UnitPrice,
    quantityPerUnit: p.QuantityPerUnit,
    unitsInStock: p.UnitsInStock,
    unitsOnOrder: p.UnitsOnOrder,
    discontinued: p.Discontinued,
    category: { id: p.Category.CategoryID, name: p.Category.CategoryName },
    supplier: { id: p.Supplier.SupplierID, companyName: p.Supplier.CompanyName, country: p.Supplier.Country },
}));

export interface ProductSearch {
    name?: string;
    categoryId?: number;
    maxPrice?: number;
    includeDiscontinued: boolean;
    top: number;
    skip: number;
}

export async function searchProducts(search: ProductSearch) {
    const clauses: string[] = [];
    if (search.name !== undefined) {
        clauses.push(`contains(ProductName,${odataString(search.name)})`);
    }
    if (search.categoryId !== undefined) {
        clauses.push(`CategoryID eq ${search.categoryId}`);
    }
    if (search.maxPrice !== undefined) {
        clauses.push(`UnitPrice le ${search.maxPrice}`);
    }
    if (!search.includeDiscontinued) {
        clauses.push("Discontinued eq false");
    }

    const params: Record<string, string> = {
        // Northwind ignores the nested $select in $expand unless there is a top-level $select too.
        $select: "ProductID,ProductName,UnitPrice",
        $expand: "Category($select=CategoryName)",
        $orderby: "ProductID", // stable order, or skip-based paging can repeat or miss products
        $count: "true",
        $top: String(search.top),
        $skip: String(search.skip),
    };
    if (clauses.length > 0) {
        params.$filter = clauses.join(" and ");
    }

    const page = await odataGet("Products", params, ProductPage);
    const total = page["@odata.count"];
    const nextSkip = search.skip + page.value.length;
    return {
        total,
        nextSkip: page.value.length > 0 && nextSkip < total ? nextSkip : null,
        products: page.value,
    };
}

/** One product with its category and supplier, or `undefined` if no product has this ID. */
export async function getProduct(id: number) {
    try {
        return await odataGet(`Products(${id})`, {
            $select: "ProductID,ProductName,UnitPrice,QuantityPerUnit,UnitsInStock,UnitsOnOrder,Discontinued",
            $expand: "Category($select=CategoryID,CategoryName),Supplier($select=SupplierID,CompanyName,Country)",
        }, ProductDetail);
    } catch (error) {
        if (error instanceof HTTPError && error.response.status === 404) {
            return undefined;
        }
        throw error;
    }
}
