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

The staff console contains illustrative sample data. Server-side staff endpoints are disabled unless role-specific secrets are configured. To enable the server-side PIN-management API locally, set secrets before starting the API:

```bash
BRAVERA_STAFF_SUPER_ADMIN_SECRET='use-a-long-random-local-secret' npm run dev:api
```

The matching key can then authenticate as Super Admin in the staff console. Optional role variables are `BRAVERA_STAFF_COMPLIANCE_SECRET` and `BRAVERA_STAFF_TELLER_SECRET`. Never commit or publish these secrets. This prototype is not a substitute for an identity provider, MFA, a bank core, regulated payment rails, fraud controls, audit retention, or production security review.

## Checks

```bash
npm run build
npm run test:ledger
```

`npx playwright test` runs the UI suite when a Playwright Chromium browser is installed. The current sandbox may not have that browser binary available.
