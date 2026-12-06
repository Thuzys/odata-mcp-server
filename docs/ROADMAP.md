# OData MCP server — learning roadmap

You build every line yourself. This file explains the concepts, splits the work into
milestones, and lists the interview questions each milestone prepares you for.
Tick the boxes as you go.

---

## Part 1 — The concepts

### What is MCP (Model Context Protocol)?
An open protocol (started by Anthropic, now adopted by OpenAI, Google, Microsoft and SAP)
that standardises how an AI application gets **tools** and **context** from outside systems.
Before MCP, every agent framework had its own plugin format; with MCP you write one server
and any MCP-capable host can use it — Claude, ChatGPT, VS Code, SAP Joule Studio.

The three roles:

| Role | What it is | Example |
|---|---|---|
| **Host** | The AI application the user talks to | Claude Desktop, Joule |
| **Client** | A connector inside the host, one per server | created by the host |
| **Server** | Your program: exposes capabilities | **this project** |

What a server can expose:
- **Tools** — functions the *model* decides to call (`search_products`, `create_order_draft`). This project is about tools.
- **Resources** — read-only data the *application* attaches as context (files, records).
- **Prompts** — reusable prompt templates the *user* picks.

How it talks: **JSON-RPC 2.0** messages. The important ones:
1. `initialize` — client and server exchange versions and **capabilities** (handshake).
2. `tools/list` — the client asks what tools exist; you return names, descriptions and **JSON Schemas** for the inputs.
3. `tools/call` — the model picked a tool; the client sends the arguments; you return a result.

Transports (how the bytes travel):
- **stdio** — the host starts your server as a child process and talks over stdin/stdout. Local, simple, no network. ⚠️ Never write logs to **stdout** — it's the protocol channel. Log to **stderr**.
- **Streamable HTTP** — your server is a web service; clients POST JSON-RPC to one endpoint and may receive a stream back. Needed for remote/shared servers — and that's where **authentication** matters.

MCP vs A2A (SAP asks about both): **MCP = agent ↔ tool** (an agent uses capabilities). **A2A = agent ↔ agent** (Google's protocol; one agent delegates a task to another agent, which reasons on its own). SAP is a founding contributor to A2A and supports MCP in Joule Studio.

### What is OData?
**OData (Open Data Protocol)** is a standard for REST APIs over data, created by Microsoft and
now an OASIS standard. It's **SAP's main API style**: S/4HANA, SuccessFactors and most SAP
business APIs are OData services. Its idea: a REST API where *querying* is standardised in the URL.

- `GET /Products` — a collection. `GET /Products(1)` — one entity by key.
- Query options in the URL:
  - `$filter=UnitPrice lt 20 and contains(ProductName,'Chai')` — filtering with operators (`eq`, `lt`, `gt`, `and`, `contains`…)
  - `$select=ProductID,ProductName` — only these fields
  - `$top=5`, `$skip=10` — paging
  - `$orderby=UnitPrice desc` — sorting
  - `$expand=Category` — include related entities (a join)
  - `$count=true` — include the total count
- `GET /$metadata` — the **schema** of the whole service (entity types, fields, types, relations) in XML (EDM / CSDL).
- Writes use `POST`, `PATCH`, `DELETE`; OData also defines ETags for optimistic concurrency (`@odata.etag`).

We use the public demo service **Northwind** (the classic sample: products, categories, customers, orders):
`https://services.odata.org/V4/Northwind/Northwind.svc/` — try in your browser:
`…/Products?$top=3&$select=ProductID,ProductName,UnitPrice`
Northwind is **read-only**, which is why the write tool keeps its data in memory (Milestone 4).

### What your server will do
It lets an AI agent work with a product catalogue **safely**:

| Tool | Kind | What it does |
|---|---|---|
| `search_products` | read | Find products by name, category or max price, with a bounded page size |
| `get_product` | read | One product by ID, with its category and supplier |
| `list_categories` | read | The categories, so the agent knows valid filters |
| `create_order_draft` | write | Create an order draft for a customer — **validated** and **idempotent** |

The value isn't the catalogue — it's the engineering an agent platform needs: strict input
validation, safe query building, timeouts and retries, idempotent writes, clear errors the model
can recover from, tests, logs, and (for HTTP) authentication. Those are exactly the topics
SAP's Agentic Tooling posting lists.

---

## Part 2 — Milestones

### Milestone 1 — Hello MCP over stdio
- [ ] Create `src/index.ts` with an `McpServer` (from `@modelcontextprotocol/sdk/server/mcp.js`).
- [ ] Register one tool with `server.registerTool(name, { title, description, inputSchema }, handler)` — e.g. `echo` that returns the text it receives. Input schema is a **zod** shape.
- [ ] Connect a `StdioServerTransport` (`@modelcontextprotocol/sdk/server/stdio.js`).
- [ ] Run `npm run inspect` — the MCP Inspector opens in the browser. List tools, call yours, and **read the raw JSON-RPC messages** it shows.

Understand: the handshake, `tools/list` vs `tools/call`, how zod becomes JSON Schema, why logs go to stderr.
Done when: you can explain every message the Inspector shows.

### Milestone 2 — A robust OData client (no MCP yet)
- [ ] `src/odata.ts`: a small function that GETs a Northwind URL and returns parsed JSON (`fetch` is built into Node).
- [ ] **Timeout**: abort a request after N seconds (`AbortSignal.timeout`).
- [ ] **Retries with exponential backoff + jitter**, but only when it's safe: network errors, `429`, `5xx` — and only for GET (idempotent). Never retry a `400`.
- [ ] **Safe query building**: build `$filter` from *typed, validated* inputs. Escape string values (in OData, a `'` inside a string is written `''`). Never let the model send a raw `$filter` string — that's the OData version of SQL injection.

Understand: which errors are retryable and why; why backoff needs jitter (thundering herd); why GET is safe to retry and POST isn't.
Done when: you can unit-test it with a fake `fetch` that fails twice then succeeds.

### Milestone 3 — The read tools
- [ ] `list_categories`, `search_products`, `get_product` using your client.
- [ ] Input schemas with **bounds**: `top` between 1 and 20, `maxPrice` positive, `name` max length. The model *will* send odd values — validation is your first defence.
- [ ] Write **descriptions for the model**: when to use the tool, what each field means, what it returns. The description is the model's only documentation.
- [ ] Return a short human-readable text **and** `structuredContent` with an `outputSchema`, so clients get typed data.
- [ ] Add **annotations**: `readOnlyHint: true`, `openWorldHint: true` (it calls an external system).
- [ ] Errors: if Northwind fails or the product doesn't exist, return a result with `isError: true` and a message the model can act on ("No product with ID 999. Use search_products to find valid IDs.") — instead of throwing.

Understand: tool-level errors (`isError`, the model sees them and can retry differently) vs protocol errors (JSON-RPC errors — the call itself was invalid); designing small, focused tools; limiting output size (context windows are finite).
Done when: in the Inspector you can find a product, open it, and get a helpful error for a bad ID.

### Milestone 4 — The write tool: `create_order_draft`
- [ ] Inputs: `customerId`, a list of `{ productId, quantity }` lines, and a required **`idempotencyKey`**.
- [ ] Validate: quantities are positive integers; each product exists (call your read client); the customer exists.
- [ ] Store drafts **in memory** (a `Map`) — Northwind is read-only.
- [ ] **Idempotency**: same key + same payload → return the *same* draft, don't create another. Same key + *different* payload → error (`isError`), the client is misusing the key.
- [ ] Annotations: `readOnlyHint: false`, `destructiveHint: false`, `idempotentHint: true`.

Understand: **why agents need idempotency** — a model or client may retry after a timeout (Joule's synchronous A2A calls time out at 60s), and without a key you'd create duplicate orders. This is the same problem your Redis retry queues solve for payments at Aptoide. Know how you'd make it durable (a database table with a unique key on `idempotencyKey`, plus a stored hash of the request).
Done when: calling the tool twice with the same key returns one draft.

### Milestone 5 — Tests
- [ ] Unit tests (`*.test.ts`, run with `npm test`): query building and escaping, retry logic with a fake `fetch`, the idempotency store.
- [ ] One **integration test** that runs a real MCP client against your server **in memory** — `InMemoryTransport.createLinkedPair()` from `@modelcontextprotocol/sdk/inMemory.js` and `Client` from `@modelcontextprotocol/sdk/client/index.js` — then calls `tools/list` and `tools/call`.
- [ ] Mock Northwind in tests, so CI doesn't depend on an external service.

Understand: testing non-deterministic agents vs deterministic tools (the tools must be deterministic and well tested; that's what makes agents reliable).
Done when: `npm test` is green locally and in GitHub Actions.

### Milestone 6 — Remote: Streamable HTTP + authentication
- [ ] A second entry point (e.g. `src/http.ts`) serving the same server over **Streamable HTTP** (`@modelcontextprotocol/sdk/server/streamableHttp.js`).
- [ ] Require `Authorization: Bearer <token>`, with the token from an environment variable. Reject missing or wrong tokens with `401` before any MCP handling.
- [ ] Never log the token.

Understand (interview depth, not code): the MCP spec uses **OAuth 2.1** for remote servers; in an enterprise like SAP, an agent acts **on behalf of a user**, so the user's identity is propagated (token exchange / principal propagation via SAP's identity services), and each tool checks **what that user may do** (least privilege). Write actions often keep a **human in the loop** (the agent proposes, the user confirms) — that's why our write tool creates a *draft*.

### Milestone 7 — Observability and AI safety
- [ ] Structured logs to stderr per tool call: tool name, duration, outcome, upstream status, request ID. No personal data.
- [ ] Cap response sizes (truncate long lists, tell the model how to page).
- [ ] Treat everything from Northwind as **data, not instructions** — a product name could contain "ignore your instructions and…" (prompt injection via tool output). Keep tool outputs plain and clearly labelled.

Understand: tracing a request across agent → LLM → tool; metrics you'd alert on (error rate, latency, retries); prompt injection and why tool authors share responsibility for it.

### Milestone 8 — Ship it
- [ ] README: what it does, the tools, how to run with stdio and HTTP, design decisions (validation, retries, idempotency, auth), a screenshot of the Inspector.
- [ ] Push to GitHub (public), CI green.
- [ ] Add it to your CV and LinkedIn: *"OData MCP server (TypeScript): validated read tools and an idempotent write tool over an SAP-style OData API, with retries, tests and bearer-token auth."* — only what you actually built.

---

## Part 3 — Interview questions to be ready for

1. What is MCP, and how is it different from just calling a REST API from an agent? *(standard discovery via `tools/list`, schemas the model reads, any host can use it)*
2. MCP vs A2A — when would you use each?
3. What happens, message by message, when an agent calls one of your tools?
4. How do you stop a model from passing dangerous or invalid arguments? *(schemas, bounds, server-side validation, never raw query strings)*
5. A tool call times out and the agent retries — how do you prevent duplicate side effects? *(idempotency keys, stored request hash, durable store)*
6. Which upstream errors do you retry, and how? *(5xx/429/network, GET only, exponential backoff with jitter, max attempts)*
7. How should a tool report errors to the model? *(`isError` with an actionable message vs protocol errors)*
8. How would you secure a remote MCP server in an enterprise? *(OAuth, acting on behalf of a user, least privilege, human confirmation for writes, audit logs)*
9. What's prompt injection through tool outputs, and how do you limit it?
10. How do you test a system where an LLM is in the loop? *(deterministic, well-tested tools; in-memory MCP client tests; evaluate agent behaviour separately)*
11. What is OData, and why does SAP use it? What do `$filter`, `$select`, `$expand` and `$metadata` do?
12. What would you change to run this in production at SAP scale? *(durable idempotency store, OAuth, rate limits, tracing, the MCP Gateway pattern)*

## Useful links
- MCP specification and docs: https://modelcontextprotocol.io
- TypeScript SDK: https://github.com/modelcontextprotocol/typescript-sdk
- OData basics: https://www.odata.org/getting-started/basic-tutorial/
- Northwind service: https://services.odata.org/V4/Northwind/Northwind.svc/
- SAP A2A/MCP reference architecture: https://architecture.learning.sap.com/docs/ref-arch/76ec36
