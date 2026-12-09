import { odataGet, odataString } from "./client.js";

export interface ProductSearchFilters {
    name?: string;
    maxPrice?: number;
}

export function fetchProducts(filters: ProductSearchFilters = {}): Promise<unknown> {
    const params: Record<string, string> = {
        $top: "3",
        $select: "ProductID,ProductName,UnitPrice",
    };

    const clauses: string[] = [];

    if (filters.name !== undefined) {
        clauses.push(`contains(ProductName,${odataString(filters.name)})`);
    }

    if (filters.maxPrice !== undefined) {
        clauses.push(`UnitPrice le ${filters.maxPrice}`);
    }

    if (clauses.length > 0) {
        params.$filter = clauses.join(" and ");
    }

    return odataGet("Products", params);
}
