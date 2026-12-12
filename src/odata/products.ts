import { z } from "zod";
import { nextSkip, odataGet, odataGetEntity, odataString } from "./client.js";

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

/** A price as exact integer cents. More than 2 decimals is unexpected data, not something to round away silently. */
const PriceCents = z.number().transform((price, ctx) => {
    const cents = Math.round(price * 100);
    if (Math.abs(cents - price * 100) > 1e-6) {
        ctx.addIssue({ code: "custom", message: `Price ${price} has more than 2 decimals.` });
        return z.NEVER;
    }
    return cents;
});

const ProductsForOrder = z.object({
    // Northwind returns at most 20 rows per response; a nextLink means some products were cut off and would look missing.
    "@odata.nextLink": z.never().optional(),
    value: z.array(
        z.object({
            ProductID: z.number(),
            ProductName: z.string(),
            UnitPrice: PriceCents,
            UnitsInStock: z.number(),
            Discontinued: z.boolean(),
        }).transform((p) => ({
            id: p.ProductID,
            name: p.ProductName,
            unitPriceCents: p.UnitPrice,
            unitsInStock: p.UnitsInStock,
            discontinued: p.Discontinued,
        })),
    ),
});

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
    return { total, nextSkip: nextSkip(search.skip, page.value.length, total), products: page.value };
}

/** One product with its category and supplier, or `undefined` if no product has this ID. */
export function getProduct(id: number) {
    return odataGetEntity(`Products(${id})`, {
        $select: "ProductID,ProductName,UnitPrice,QuantityPerUnit,UnitsInStock,UnitsOnOrder,Discontinued",
        $expand: "Category($select=CategoryID,CategoryName),Supplier($select=SupplierID,CompanyName,Country)",
    }, ProductDetail);
}

/** The products with these IDs (at most 20), in one call. IDs that don't exist are simply absent from the result. */
export async function getProductsForOrder(ids: number[]) {
    const { value } = await odataGet("Products", {
        $select: "ProductID,ProductName,UnitPrice,UnitsInStock,Discontinued",
        // Northwind speaks OData 4.0, which has no `in` operator.
        $filter: ids.map((id) => `ProductID eq ${id}`).join(" or "),
    }, ProductsForOrder);
    return value;
}
