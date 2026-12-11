import { z } from "zod";
import { odataGet } from "./client.js";

const CategoriesResponse = z.object({
    value: z.array(
        z.object({
            CategoryID: z.number(),
            CategoryName: z.string(),
            Description: z.string(),
        }).transform((c) => ({ id: c.CategoryID, name: c.CategoryName, description: c.Description })),
    ),
});

export async function listCategories() {
    // Top-level $select keeps the Picture column (a large base64 bitmap) out of the response.
    const { value } = await odataGet("Categories", { $select: "CategoryID,CategoryName,Description" }, CategoriesResponse);
    return value;
}
