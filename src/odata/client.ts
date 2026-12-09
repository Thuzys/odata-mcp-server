import ky from "ky";

/** OData string literal: wraps in quotes and escapes `'` as `''`. Use for every user-supplied string in $filter. */
export function odataString(value: string): string {
    return `'${value.replaceAll("'", "''")}'`;
}

/**
 * Retries network errors, timeouts and 408/413/429/500/502/503/504 with exponential backoff and full jitter,
 * honouring Retry-After on 429/503. GET only: it's safe to retry.
 */
const northwind = ky.create({
    baseUrl: "https://services.odata.org/V4/Northwind/Northwind.svc/",
    timeout: 10_000,
    retry: { limit: 2, methods: ["get"], jitter: true, retryOnTimeout: true, maxRetryAfter: 5_000 },
});

export function odataGet(path: string, params: Record<string, string> = {}): Promise<unknown> {
    return northwind.get(path, { searchParams: params }).json();
}
