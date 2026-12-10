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
