# Bravera Bank

Bravera marketing site and online banking on localhost.

## Run on localhost

```bash
npm install
npm run dev:all
```

- App preview: [http://localhost:3001](http://localhost:3001)
- API health: [http://127.0.0.1:3002/api/health](http://127.0.0.1:3002/api/health)

Vite proxies `/api` to the API so the browser can stay on port 3001.

Separate processes:

```bash
npm run dev:api
npm run dev
```

## Login

- User ID: `michael.anderson`
- Password: `bravera2024`

Sign-in, signup, transfers, deposits, and bill pay are stored in `server/data/bank-store.json`. If the API is down, the UI still works from `localStorage`.

## Troubleshooting

- **Blank page / port in use:** stop other Vite processes, then rerun `npm run dev:all`.
- **Login fails:** confirm the API is up at `/api/health`, then use the credentials above.
- **Transfers not persisted after refresh:** the API must be running so `/api/operations` can save the ledger.
- **Playwright:** `npx playwright test` starts Vite on `127.0.0.1:3001` and the API on `127.0.0.1:3002`.

### Staff console

The staff console is available at `/#/admin`. For local development, run the API alongside the web app and configure `DATABASE_URL` for staff authentication. On Vercel, `api/[...path].ts` exposes the Express API as a serverless function at `/api/*`, which uses the project's configured `DATABASE_URL`; redeploy after changing this routing. The Vercel build only builds static assets and never mutates the database. Apply `npm run db:migrate` as a separate, deliberate database operation before deploying schema-dependent code. Migrations do not seed demo customers or staff by default. For an isolated local database only, opt into sample Postgres rows with both `BRAVERA_SEED_DEMO_DATA=true` and `NODE_ENV=development`. Migration creates no staff passwords. To initialize an existing active staff record, provide `DATABASE_URL`, `BOOTSTRAP_STAFF_EMAIL` and a unique `BOOTSTRAP_STAFF_PASSWORD` (at least 12 characters) in the process environment, then run `npx tsx server/database/bootstrap-staff.ts`. The command refuses to overwrite an existing password. Use a secure secret manager rather than committing credentials or placing them in shell history.

Staff session token hashes, customer sessions for database-backed accounts, staff/customer audit entries, monitoring cases, customer access flags, card records, product controls, staff-created customer accounts, staff-added funding/history, and one-to-one messages are stored in Postgres. Run `npm run db:migrate` before deploying schema changes. Full Administrator and Admin share customer/account operational capabilities. Full Administrators can operate across all customers; Admins are scoped to customers currently assigned to their staff account. Within that scope, Admins can create customers, edit profiles, reset customer passwords, change customer PIN/access status, open and manage accounts, add funding and simulated transaction history, correct or remove transactions, review/refund disputes, and chat with customers. Admins can also set an exact account balance (including a negative balance) with a required reason; every balance change, statement transaction, and staff audit entry is recorded through the protected server APIs. Cards, limits/fees, cases, and audit access are also available to both roles. Customer/account deletion is permitted only within the operator's customer scope and remains subject to the account safeguards in the API. Full Administrator alone can reassign customer ownership, change global customer-support contacts, create staff, edit staff details and roles, reset staff passwords, and activate/deactivate staff. The server enforces customer scope on customer-targeted operations; a Limited Admin cannot access or modify customers assigned to someone else. The API prevents deactivation or demotion of the last active Full Administrator. When DATABASE_URL is configured, self-signup, customer sessions, accounts, and ledger operations are stored in Postgres; without it, local development uses a demo file store. This remains a demonstration environment, not a production banking ledger. Card/product controls are administrative records and are not yet enforced by all customer-facing simulation flows. The audit log is bounded to the most recent 500 entries and is not a complete production banking audit trail. Do not use the console for real banking operations.

### Customer banking demo

The customer dashboard is a demonstration. Its account catalog and starting balances are sample data; no real funds move and no payments or card requests are sent to banking providers. The dashboard verifies the API session before mounting and scopes browser-local demo data to the signed-in user. Previously saved unscoped browser data is not imported and remains in the browser until cleared.

Database-backed full account numbers are encrypted with AES-256-GCM at rest. Set the same 64-character hex `ACCOUNT_NUMBER_ENCRYPTION_KEY` in the API runtime and migration environment (generate one with `openssl rand -hex 32` and keep it in a secret manager). Legacy account rows without an authoritative full number remain masked; the stored suffix is never treated as a complete number.

Customer account and transaction API responses always come from the active API data store, and the dashboard does not use browser-cached ledgers as a history fallback. For database-backed customers, an empty Postgres result is authoritative and never falls back to file/demo fixtures. Legacy browser-cached ledgers are removed rather than rehydrated; Refresh, active-window refreshes, and PIN unlock fetch the current ledger again. Demo seeds are disabled in production and, for explicitly opted-in local development, run only when the initial migration record is absent so reruns do not recreate deleted customer, account, card, or staff records.

Without `DATABASE_URL`, local development uses file-backed auth and ledger adapters. Explicit preview mode retains sample accounts and browser-local simulations such as Zelle and card controls; signed-in database-backed operations do not fall back to those previews or to browser-cached history when a request fails. These are prototype systems, not an authoritative production banking ledger. File-backed auth, development credentials, browser-local simulations, and seeded Postgres data are not suitable for real banking use.

### Monitoring case queue

After running `npm run db:migrate`, the Monitoring tab supports a Postgres-backed manual case queue. Full Administrator, Admin, and Compliance staff can create, investigate, escalate, and dismiss cases; all authenticated staff can view cases and add notes. Case creation, status changes and notes are recorded in `audit_entries` in the same database transaction. This is not automated transaction monitoring, case assignment, or a SAR filing integration. It does not submit reports to any external authority. The audit log is still incomplete for other actions such as PIN changes.
