# Bravera admin parity roadmap

**Goal:** adapt the limited-administrator and operational-administration patterns from `Phillipjr9/chase` while retaining Bravera branding, the simulator model, and a strict no-real-rails boundary. This is a phased adaptation, not a code copy or production banking authorization system.

## Baseline and boundaries

- Bravera’s existing admin Overview, AML cases, limits/fees, and much of Audit remain seeded/local demonstration data. Those controls do not mutate the customer bank ledger and must never be represented as live operations.
- Customer profiles and simulated ledgers live in the file-backed customer store. Staff records, customer-to-staff ownership assignments, and staff audit events now live separately in `server/data/admin-store.json`.
- The environment-configured Super Administrator is the root authority. Limited Administrator and Auditor records are created by root inside the staff console; passwords are scrypt-hashed. Staff sign-in is username/password only, separate from customer PIN login, with no default staff credentials.
- The staff session map is process-local. The JSON files use atomic replace for local writes, but this is **not** a multi-process/serverless database, cross-instance session service, or tamper-evident audit log.

## Implemented in the current phase

### Authentication and least-privilege staff directory

- [x] Stop trusting a browser-selected role. The API authenticates the submitted staff username/password and derives role and grants from the root environment or persisted staff record.
- [x] Add persisted Limited Administrator and read-only Auditor identities; do not return password hashes or salts.
- [x] Add root-managed staff creation, activation/deactivation, removal (blocked while customers remain assigned), and Super Administrator delegation controls.
- [x] Add full and per-power Super Administrator delegation (`allCustomers`, `manageStaff`, `promoteCustomers`, `assignOwners`, `overdraft`, `manageSettings`, `backupRestore`, `batchEngines`, `fullAudit`). Only the environment root can grant/change it; auditors cannot hold it; elevated staff accounts are root-managed.
- [x] Re-read each staff record on requests and invalidate staff sessions after staff updates, role/access changes, password resets, disablement, and removal.
- [x] Persist server audit events for staff authentication, customer/ledger reads, ownership changes, staff lifecycle operations, audit reads, and blocked access attempts.
- [x] Replace the old mock Customer table with the authenticated, server-scoped sandbox customer directory using stable customer IDs. Staff can only see owned customers unless granted `allCustomers`; unowned customers remain root-only. Cross-owner ledger requests return 404.
- [x] Add authorized staff-created sandbox customer profiles with random one-time temporary PINs and creator ownership by default.
- [x] Expose a read-only ledger inspector to staff with account-view capability and customer scope. PIN assignment is server-authorized and PIN values/hashes are never returned.
- [x] Add API integration coverage for authentication, ownership isolation, auditor write denial, delegated access, root-only grants, session invalidation, and audit records.

### Reference capability inventory checked against `Phillipjr9/chase`

The reference's Limited Administrator is an owned-customer operator, not just a read-only viewer. The inventory below was checked against its `admin-operations.md`, `super-admin-capabilities.md`, and authorization tests. **Only the items in the Implemented column above are currently server-backed in Bravera.** A permission checkbox or local UI interaction does not count as an implemented operation.

| Limited-admin capability in the reference | Bravera status |
| --- | --- |
| Create customer profiles and own them by default | Implemented; API permission-checked, with a one-time random initial PIN. |
| View owned customer/account directory and inspect owned ledgers | Implemented; stable-ID owner scope enforced server-side. |
| Assign/reset a customer PIN | Implemented as a grantable capability; not enabled for a new limited admin by default. |
| Edit customer profile/status, suspend/reactivate or delete an owned customer | Not implemented as server-backed admin operations. |
| Create/edit/delete customer accounts; lock/unlock accounts and cards; reissue a card | Not implemented. |
| Post simulated funding/credits/debits, edit or delete ledger transactions (with balance reconciliation/reversal), and generate simulated history | Not implemented as staff-authorized operations. Customer-originated simulated banking operations are not equivalent to staff permissions. |
| One-to-one customer support messaging, private staff notes, queue/status management, and staff support-contact settings | Not implemented. Customer messaging features do not yet provide this staff inbox or private-note boundary. |
| Limited-admin overview/desk availability and colleague chat coverage | Not implemented. |
| Capability and permission controls for customer creation, activity generation, messaging, account management, ledger editing, customer access, disputes, notices, and customer preview | Staff records persist these grants, but several named capabilities are dormant: there are no corresponding authorized server routes yet. Do not interpret a saved grant as an available operation. |
| Root/full-delegate cross-customer directory, staff controls, ownership assignment, and staff audit-trail access | Implemented for the current staff/ownership/audit APIs. Audit is an operational staff event log, not the reference's tamper-evident full-system trail. |
| Global settings / limits and fees | The settings view is still local demonstration state; `manageSettings` gates visibility only and there is no persistent server settings API. |

The reference also includes broader Super Administrator operations: account lifecycle and product settings, transaction and payment administration, scheduled/batch processing, disputes/refunds, customer notices, backup/restore/reset, richer analytics, tamper-evident audit and system telemetry, and support/contact governance. These are not implemented in Bravera unless specifically marked above; this is not a claim of feature parity. Money-affecting actions must remain simulated and require server-side ownership/capability checks, strict amount and account validation, explicit reason/confirmation, atomic balance-ledger reconciliation, and before/after audit evidence. Delete must reverse its transaction effect rather than silently erase history. No real payment rails are in scope.

### Super Administrator capability inventory checked against `Phillipjr9/chase`

This comparison covers the reference's root-only and delegatable Super Administrator scope, not just the limited-admin features above. Bravera's implemented admin API is currently concentrated in `/api/staff/*`; legacy portfolio, AML and limits screens are not equivalent to server-backed root operations.

| Super Administrator capability in the reference | Bravera status |
| --- | --- |
| Environment-only root identity, separate username/password staff login, no root row to demote/delete | Implemented. There are no built-in staff credentials; root identity is derived from server environment variables. |
| Create/manage Limited Administrators and Auditors; reset password, change profile, disable/remove, invalidate sessions | Implemented for staff lifecycle. Staff records are persisted; staff name/username edits and access changes revoke that staff member's sessions. Removal is blocked while customers are assigned. |
| Grant full or individual Super Administrator powers; keep delegation root-only | Implemented and covered by API tests. Delegates cannot grant/revoke super access or manage elevated staff; auditors cannot be elevated. |
| Global customer list, set/reassign owner, create sandbox customer | Implemented using stable customer IDs and server-side authorization. Customer profile edit/status/delete, bulk operations, identity promotion/linking and customer session/password controls are not implemented. |
| Assign customer PIN; inspect customer ledgers | Implemented, scoped as appropriate, and never returns PIN secrets. This is read-only ledger inspection, not account or balance administration. |
| Root revoke all root sessions; staff session invalidation after staff changes | Implemented. Staff sessions are process-local; root-session revocation is limited to sessions in this server process. |
| Staff audit events and audit view | Implemented for staff/admin activity only. It is not the reference's complete immutable, hash-chained, system-wide forensic audit trail. |
| Manage customer accounts/cards, balances, ledger transactions, generated history, transfers, payees, schedules, disputes/refunds | Not implemented as Super Administrator server operations. No admin funding, account/card lock, ledger editing/deletion, or history generation API exists. |
| Customer support inbox, 1:1 messages, private notes, notices and support contacts | Not implemented as staff support operations. |
| Persistent global settings, limits/fees, backup/restore/reset, batch/month-end jobs | Not implemented. Existing limits/fees controls are local demonstration state; `manageSettings`, `backupRestore` and `batchEngines` delegation values do not create these APIs. |
| Full analytics, global transaction reports/exports, telemetry, wealth/rewards/credit controls | Not implemented as server-backed Super Administrator functions. |

The root has unrestricted customer scope for the implemented directory/PIN/audit/session functions. It does **not** currently have the broad Chase-style ability to inspect or mutate every banking subsystem, because those admin endpoints and data models do not exist in Bravera. That boundary is intentional until each operation has durable persistence, validation, scope checks, auditable failure handling, and simulator-only labeling.

### Remaining work in Phase 2

- [ ] Persist customer status/profile fields and auditable profile/status changes; current search filters the scoped directory in the browser.
- [ ] Add explicit reversible customer-to-staff identity links and promotion workflows. Never merge by matching email or username; protect collisions and preserve customer history.
- [ ] Add staff self-service preferences. Activity generation and staff messaging permissions remain disabled until those features have server endpoints.
- [ ] Migrate ownership and audit data to shared transactional storage before multi-instance deployment; add persistence failure and concurrency integration tests.

## Remaining phases

### Phase 3 — owned-customer controls, accounts, transactions, and payment operations

- Add customer profile/status editing and suspend/reactivate/delete controls, customer session revocation, and any preview/impersonation only behind explicit grants and customer ownership checks.
- Add owned-customer account create/edit/delete, lock/unlock and card replacement, with the customer API and every banking operation respecting account/customer lock state.
- Add safe simulated funding/credits/debits, transaction create/edit/delete (delete reconciles by reversal), and generated ledger history. Add reason/confirmation, amount bounds, sufficient-funds rules for limited administrators, idempotency/atomic failure behavior, and before/after audit events. Never allow accidental negative deposit balances through ordinary staff operations.
- Add scoped ledger search/filter/export, transaction review, and simulated scheduled operations only after reconciliation and ownership tests exist.
- Keep every write in server domain functions with strict validation, authorization, atomic persistence/CAS, and audit events. Never connect real payment rails.

### Phase 4 — support, messages, settings, and reporting

- Add a persisted one-to-one customer support inbox, customer-visible messages, private staff-only notes, status queues, read/unread state, and support-contact preferences. Keep private notes out of all customer/public APIs.
- Add desk availability/coverage only after clear ownership-versus-coverage semantics and audit behavior are defined; a cover assignment must not silently transfer customer ownership.
- Persist notices, staff preferences, product settings, and reports. Enforce customer-visible versus staff-only data separation on the server, and scope every inbox/report by ownership or an explicit delegation.
- Make exports respect active filters and identify synthetic records.

### Phase 5 — privileged/high-risk controls (separate review gate)

Per-customer session revocation, customer preview/impersonation, balance adjustments/overdraft, bulk operations, backup/restore/reset, and batch processing remain unimplemented. Environment-root revocation of all Super Administrator sessions is already available in Staff & ownership. Do not add them until phases 2–4 have durable, shared storage and adversarial authorization tests. Each operation needs least-privilege server checks, a reason and explicit confirmation, audit logging, stale-session revocation, atomic failure handling, and abuse-case tests. All remain simulator-only.

## Release gates

- No UI-only authorization for privileged operations; every API read/write independently checks identity, scope, permission, and capability.
- Never expose passwords, PIN hashes/values, private notes, or staff-only metadata through customer/public endpoints.
- Preserve responsive and accessible Bravera UI and explicit sandbox notices.
- Build, frontend/server TypeScript checks, domain and API authorization tests, API smoke tests, and browser verification before marking a phase complete.
- Do not deploy as real banking software or connect real payment rails as part of this parity work.
