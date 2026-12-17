# Bravera Bank

Bravera marketing site and online banking on localhost.

## Run on localhost

```bash
npm install
npm run dev:all
```

- App: [http://localhost:5173](http://localhost:5173)
- API: [http://127.0.0.1:3001/api/health](http://127.0.0.1:3001/api/health)

Vite proxies `/api` to the API so the browser can stay on port 5173.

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
- **Playwright:** `npx playwright test` starts Vite on `127.0.0.1:5173`.

### Staff console

The staff console is available at `/#/admin`. For local development, run the API alongside the web app and configure `DATABASE_URL` for staff authentication. On Vercel, `api/[...path].ts` exposes the Express API as a serverless function at `/api/*`, which uses the project's configured `DATABASE_URL`; redeploy after changing this routing. The local customer demo store uses temporary function storage on Vercel and is not durable. Run `npm run db:migrate` first; migration creates staff records but does **not** set staff passwords. To initialize the password for an existing active staff record, provide `DATABASE_URL`, `BOOTSTRAP_STAFF_EMAIL` and a unique `BOOTSTRAP_STAFF_PASSWORD` (at least 12 characters) in the process environment, then run `npx tsx server/database/bootstrap-staff.ts`. The command refuses to overwrite an existing password. Use a secure secret manager rather than committing credentials or placing them in shell history.

Staff session token hashes, customer sessions for database-backed accounts, staff/customer audit entries, monitoring cases, customer access flags, card records, product controls, staff-created customer accounts, staff-added funding/history, and one-to-one messages are stored in Postgres. Run `npm run db:migrate` before deploying schema changes. Full Administrator and Admin share operational access; Admin can create customers, fund and add simulated transaction history to accounts they created, and chat one-to-one with those customers. Customer access/PIN, cases, cards, limits/fees, and audit access are also available to both roles. Full Administrator alone can create staff, edit staff details and roles, reset staff passwords, and activate/deactivate staff. Admin APIs restrict funding, transaction injection, and messaging to that Admin's own customers. The API prevents deactivation or demotion of the last active Full Administrator. When DATABASE_URL is configured, self-signup, customer sessions, accounts, and ledger operations are stored in Postgres; without it, local development uses a demo file store. This remains a simulator, not a production banking ledger. Card/product controls are administrative records and are not yet enforced by all customer-facing simulation flows. The audit log is bounded to the most recent 500 entries and is not a complete production banking audit trail. Do not use the console for real banking operations.

### Customer banking simulator

The customer dashboard is a simulation. Its account catalog and starting balances are sample data; no real funds move and no payments or card requests are sent to banking providers. The dashboard verifies the API session before mounting and scopes browser-local simulator data to the signed-in user. Previously saved unscoped browser data is not imported and remains in the browser until cleared.

Customer account and transaction API responses always come from the active API data store, and the dashboard does not use browser-cached ledgers as a history fallback. For database-backed customers, an empty Postgres result is authoritative and never falls back to file/demo fixtures. Legacy browser-cached ledgers are not rehydrated; they are removed after an authoritative request, and Refresh or PIN unlock fetches the current ledger again. The initial demo seed runs only when its migration record is absent, so redeploying does not recreate customer, account, card, or staff records that staff deleted.

The API maintains a file-backed simulated ledger per user, and the customer UI also includes browser-local simulations such as Zelle and card controls. If a ledger operation cannot be saved by the API, the dashboard warns that the change is browser-local. These are prototype systems, not an authoritative or production banking ledger. File-backed auth, development credentials, browser-local simulations, and the seeded Postgres data are not suitable for real banking use.

### Monitoring case queue

After running `npm run db:migrate`, the Monitoring tab supports a Postgres-backed manual case queue. Full Administrator and Compliance staff can create or dismiss cases; Admin staff can investigate and escalate; all authenticated staff can view cases and add notes. Case creation, status changes and notes are recorded in `audit_entries` in the same database transaction. This is not automated transaction monitoring, case assignment, or a SAR filing integration. It does not submit reports to any external authority. The audit log is still incomplete for other actions such as PIN changes.
