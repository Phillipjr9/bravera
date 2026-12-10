# Bravera admin parity roadmap

**Goal:** bring Bravera's simulator administration closer to the capabilities and workflow of the `Phillipjr9/chase` repository's default `main` branch, while retaining Bravera branding, Bravera's banking model, and the explicit no-real-rails sandbox boundary. This is an adaptation plan, not a source-code copy.

## Baseline comparison

### Bravera today

- Five sections: Overview, Customers, Transaction Monitoring, Limits & Fees, and Audit Log.
- Overview, customer records, AML cases, limits, and audit entries are largely seeded in frontend modules or local React state.
- Server admin support is narrow: environment-key staff sessions, a Super Admin-only customer list, and PIN assignment.
- Customer banking state is a file-backed user/session/ledger store, while the account catalog and most customer/admin directory metadata are shared sample data.
- Admin role selection is a simulator for three roles (Super Admin, Compliance, Teller); its UI capabilities must not be mistaken for a complete staff directory or production authorization system.

### Chase reference

The reference exposes nine sections (Overview, Users, Accounts, Transactions, Operations, Wealth, Messages, Audit, Settings) and documents additional staff/ownership workflows, support inbox, backups, session controls, customer impersonation, ledger adjustments, batch processing, and delegated Super Admin access. Many of those capabilities have substantial backend policy, persistence, concurrency, and test coverage behind them. Its own documentation explicitly treats it as a simulator, not production banking software.

## Phased delivery

### Phase 1 — safe server-backed foundation (in progress)

- [x] Keep the existing Bravera sections and add a **read-only Accounts & Ledger** inspector for persisted sandbox users.
- [x] Require a server-authenticated Super Admin session for this view; do not trust the selected role in the browser.
- [x] Return only public identity, simulated account summaries, and up to 50 of that user's most recent ledger transactions, with a total count. Never expose password/PIN hashes.
- [x] Label figures as simulated; this phase exposes no balance changes, impersonation, account creation, or cross-user payment operation.
- [ ] Add durable server audit records for admin reads and writes before adding more powerful mutations.
- [ ] Add API authorization and account/ledger integration tests for the new inspector.

### Phase 2 — customer and staff administration

- Replace mismatched static directory rows with a server-backed customer directory, stable customer IDs, status/search/filtering, and auditable profile changes.
- Add staff identities, least-privilege role assignments, owner scoping, deactivation, and session-version invalidation. Keep environment-root authority separate from delegated powers.
- Design explicit identity links before any customer-to-staff promotion or account merges; never auto-merge by email or username.

### Phase 3 — account, transaction, and payment operations

- Add scoped account detail, ledger search/filter/export, transaction review, and simulated scheduled operations.
- Implement all writes in server domain functions with validation, idempotency, authorization, atomic persistence/CAS, and immutable audit events.
- Preserve the existing Bravera operation rules and clearly state simulated/no external settlement.

### Phase 4 — support, messages, settings, and reporting

- Persist customer support conversations, private staff notes, notices, staff preferences, product settings, and analytics/report ranges.
- Enforce separation between customer-visible data and staff-only notes on the server.
- Make report exports match the selected filters and mark synthetic/generated records.

### Phase 5 — privileged/high-risk controls (separate review gate)

Only after phases 1–4 are tested: password reset and session revocation, customer preview/impersonation, balance adjustments/overdraft, bulk operations, backup/restore/reset, batch processing, and delegated Super Admin access. Each needs least-privilege server checks, reason/confirmation, audit logging, stale-session revocation, atomic failure handling, and adversarial authorization tests. These controls remain simulation-only and must never imply live banking authority.

## Release gates

- No UI-only authorization for privileged operations; every read/write is independently checked by the API.
- Never expose secrets, PIN/password hashes, private notes, or staff-only metadata through customer/public endpoints.
- Preserve Bravera styling, responsive behavior, keyboard accessibility, and explicit sandbox notices.
- Build and both TypeScript checks; tests for each domain/auth rule; API authorization smoke tests; and browser verification before marking a phase complete.
- Do not deploy as real banking software or connect real payment rails as part of this parity work.
