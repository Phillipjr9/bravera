# Bravera Bank — interactive banking sandbox

Bravera includes a marketing site and an interactive online-banking prototype. **It is not a live bank and it does not connect to real accounts or payment rails.** The account balances, transaction history, cards, Zelle, ACH/bill pay and wire screens are sample/sandbox data. A confirmation updates the local demo ledger only; no real payment, deposit, card authorization, or transfer is sent. Do not enter real credentials, account details, or payment information.

## Run locally

```bash
npm install
npm run dev:all
```

- App: [http://localhost:5173](http://localhost:5173)
- API health: [http://localhost:3001/api/health](http://localhost:3001/api/health)

Vite proxies `/api` to the local API. The API persists demo users and ledgers to `server/data/bank-store.json` (ignored by Git). If the API is unavailable, some UI preferences and demo actions use browser `localStorage`; this is not banking-grade persistence.

Separate processes:

```bash
npm run dev:api
npm run dev
```

## Demo sign-in

- User ID: `michael.anderson`
- Password: `bravera2024`
- Demo PIN: `1234`

These fixed credentials are for local prototyping only. Do not deploy them or use these seed accounts for real financial activity. New sandbox sign-ups receive a randomly generated 4-digit temporary PIN once at account creation. Existing accounts without a PIN receive one on their next successful password sign-in. Save the PIN to unlock the dashboard; a Super Admin can later replace it.

## Staff console

Staff sign-in is separate from customer sign-in: use `/admin` with a staff username and password, never a customer PIN. Configure the environment-root Super Administrator on the API server before starting it:

```bash
export BRAVERA_STAFF_SUPER_ADMIN_USER='your-root-admin-username'
export BRAVERA_STAFF_SUPER_ADMIN_PASSWORD='a-long-unique-password'
npm run dev:api
```

There are no built-in staff credentials. The environment-root account creates Limited Administrator and read-only Auditor accounts from **Staff & ownership**. Staff passwords are stored as salted scrypt hashes; customer ownership, staff records, and server audit events are saved in a separate `server/data/admin-store.json` file. Root credentials remain environment-only and cannot be edited from the UI. Do not commit or share environment secrets.

The current admin authorization store and sessions are designed for a single-process local simulator: staff sessions are in-memory and are revoked when that process restarts. Do not enable this for multi-instance/serverless deployments until staff, ownership, sessions, and audits have been migrated to shared transactional storage with concurrency controls. Limited staff see only owned customers; unowned customers remain root-only. Auditor accounts are read-only. UI-only case, limits, fee, and portfolio fixtures are not durable records and must not be mistaken for actual bank operations. No live bank or payment rails are connected.

This prototype is not a substitute for an identity provider, MFA, a bank core, regulated payment rails, fraud controls, tamper-evident audit retention, or production security review.

## Checks

```bash
npm run build
npx tsc --noEmit
npx tsc --noEmit -p server/tsconfig.json
npm test
```

`npx playwright test` runs the UI suite when a Playwright Chromium browser is installed. The current sandbox may not have that browser binary available.
