import ky, { HTTPError, type StandardSchemaV1, type StandardSchemaV1InferOutput } from "ky";

/** OData string literal: wraps in quotes and escapes `'` as `''`. Use for every user-supplied string in $filter. */
export function odataString(value: string): string {
    return `'${value.replaceAll("'", "''")}'`;
}

/** HTTP statuses worth retrying (ky's defaults). The error middleware uses the same list to tell the agent "try later". */
export const RETRYABLE_STATUSES = [408, 413, 429, 500, 502, 503, 504];

/**
 * Retries network errors, timeouts and RETRYABLE_STATUSES with exponential backoff and full jitter,
 * honouring Retry-After on 429/503. GET only: it's safe to retry.
 */
const northwind = ky.create({
    baseUrl: "https://services.odata.org/V4/Northwind/Northwind.svc/",
    timeout: 10_000,
    retry: {
        limit: 2,
        methods: ["get"],
        statusCodes: RETRYABLE_STATUSES,
        jitter: true,
        retryOnTimeout: true,
        maxRetryAfter: 5_000,
    },
});

/**
 * GETs a Northwind path and validates the JSON body with `schema` (Northwind is an external system: untrusted input).
 * Throws ky's HTTPError / TimeoutError / NetworkError, or SchemaValidationError if the body doesn't match.
 */
export function odataGet<Schema extends StandardSchemaV1>(
    path: string,
    params: Record<string, string>,
    schema: Schema,
): Promise<StandardSchemaV1InferOutput<Schema>> {
    return northwind.get(path, { searchParams: params }).json(schema);
}

/** Like odataGet for one entity by key, e.g. `Products(1)`: `undefined` when it doesn't exist (404). */
export async function odataGetEntity<Schema extends StandardSchemaV1>(
    path: string,
    params: Record<string, string>,
    schema: Schema,
): Promise<StandardSchemaV1InferOutput<Schema> | undefined> {
    try {
        return await odataGet(path, params, schema);
    } catch (error) {
        if (error instanceof HTTPError && error.response.status === 404) {
            return undefined;
        }
        throw error;
    }
}

/** The `skip` for the next page of a paged search, or null when this page is the last. */
export function nextSkip(skip: number, returned: number, total: number): number | null {
    return returned > 0 && skip + returned < total ? skip + returned : null;
}
