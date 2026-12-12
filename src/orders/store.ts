import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { OrderDraft } from "./create-draft.js";

/** Resolved from this file, not the working directory: MCP hosts launch the server from anywhere. */
const DEFAULT_PATH = join(import.meta.dirname, "../../data/orders.db");

/**
 * Order drafts in SQLite, one row per (owner, idempotency key). The primary key is what makes idempotency hold
 * under concurrency: the database, not our code, decides which of two simultaneous requests stores its draft.
 */
export function openOrderStore(path = process.env.ORDERS_DB_PATH ?? DEFAULT_PATH) {
    if (path !== ":memory:") {
        mkdirSync(dirname(path), { recursive: true });
    }
    const db = new DatabaseSync(path);
    db.exec(`
        CREATE TABLE IF NOT EXISTS order_drafts (
            owner           TEXT NOT NULL,
            idempotency_key TEXT NOT NULL,
            request_hash    TEXT NOT NULL,
            draft_json      TEXT NOT NULL,
            created_at      TEXT NOT NULL,
            PRIMARY KEY (owner, idempotency_key)
        )
    `);

    // Always `?` parameters, never string concatenation: values are bound, so they can't change the SQL.
    const select = db.prepare(
        "SELECT request_hash, draft_json FROM order_drafts WHERE owner = ? AND idempotency_key = ?",
    );
    const insert = db.prepare(`
        INSERT INTO order_drafts (owner, idempotency_key, request_hash, draft_json, created_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (owner, idempotency_key) DO NOTHING
    `);

    return {
        find(owner: string, key: string): { requestHash: string; draft: OrderDraft } | undefined {
            const row = select.get(owner, key);
            return row && { requestHash: String(row.request_hash), draft: JSON.parse(String(row.draft_json)) };
        },

        /** Stores the draft unless this owner already used this key. Returns whether it was stored. */
        insert(owner: string, key: string, requestHash: string, draft: OrderDraft): boolean {
            const result = insert.run(owner, key, requestHash, JSON.stringify(draft), draft.createdAt);
            return result.changes === 1;
        },
    };
}

export type OrderStore = ReturnType<typeof openOrderStore>;
