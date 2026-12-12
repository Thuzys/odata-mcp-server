import { z } from "zod";

/** Free-text search input: bounded, and limited to characters real names use. Escaped with odataString before use. */
export const searchText = z.string().trim().min(1).max(100)
    .regex(/^[\p{L}\p{N} '.,&-]+$/u, "Use only letters, numbers, spaces and ' . , & -");

/** Paging inputs shared by the search tools. */
export const pageInput = {
    top: z.number().int().min(1).max(20).default(10)
        .describe("Page size: how many results to return, 1 to 20."),
    skip: z.number().int().min(0).default(0)
        .describe("How many matching results to skip. Use nextSkip from the previous result to get the next page."),
};

/** Paging outputs shared by the search tools. */
export const pageOutput = {
    total: z.number().int().describe("How many results match the filters, across all pages."),
    nextSkip: z.number().int().nullable()
        .describe("Pass as skip to get the next page; null when this is the last page."),
};
