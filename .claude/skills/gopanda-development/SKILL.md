---
name: gopanda-development
description: GoPanda development workflow. Use before planning or implementing any feature, bug fix, refactor, database script, payment/settlement change or new app in a GoPanda repository (joserver, gopanda-*, just-order-reactv2, justorderadminapp, kitchen-portal-expo, go-panda-adapter). Enforces audit-before-implementation, reuse of the existing architecture, database and payment safety, test/production separation and token-efficient work.
---

# GoPanda Development Skill

Goal: correct, consistent changes with the least code and the fewest tokens. Read this once per task; do not restate
it to the user.

## Platform map (verified 2026-12-16; re-verify before relying on a detail)

GoPanda is **several git repos side by side** (e.g. `C:\repo\<repo>`), not a monorepo. One repo = one application.

| Repo | What it is | Validate with |
|---|---|---|
| `joserver` | Backend: Node + TypeScript (Express), Azure SQL (mssql), db scripts in `db/db script/NNN-*.sql` | `npm run typecheck`, `npm test` (bun) |
| `just-order-reactv2` | Customer web (Next.js) | `npm run typecheck`, `npm run lint`, `npm test` |
| `justorderadminapp` | Panda Admin (React, CRA + react-app-rewired, MUI) | `npx tsc --noEmit -p .`, `npm test -- --watchAll=false` |
| `gopanda-mobile` | Customer app (Expo / React Native) | `npm run typecheck`, `npm test` |
| `gopanda-courier-partner` | Courier Partner app (Expo): delivery only | `npm run typecheck`, `npm test` |
| `gopanda-anbud-partner` | Panda Anbud Partner app (Expo): service providers | `npm run typecheck`, `npm test` |
| `gopanda-ai-planner` | GoPanda Vision app (Expo): AI planner, room scan, 3D | `npm run typecheck`, `npm test` |
| `gopanda-merchant-app` | Merchant tablet app (Expo) | `npm run typecheck`, `npm test` (bun) |
| `gopanda-merchant-portal` | Merchant portal (Expo web) | `npm run typecheck`, `npm test` |
| `kitchen-portal-expo` | Kitchen portal (Expo) | `npm run typecheck`, `npm test` |
| `gopanda-selfservice` | Self-service kiosk (Expo) | `npm run typecheck`, `npm test` (bun) |
| `gopanda-integration-tester` | Azure Function for partner API tests | `npm run typecheck`, `npm test` |
| `go-panda-adapter` | Realtime Azure Functions (C#) | `dotnet build` |

Package manager: npm (`package-lock.json`) everywhere; `bun` only as the test runner where noted. Read
`package.json` scripts before running anything else.

Where shared backend capabilities live in `joserver` (extend these, never rebuild them):

- API mounting and per-router body parsers: `platform/mountPlatformApis.ts` (platform routers are mounted BEFORE the
  app-wide `express.json`; every router that reads a body mounts its own bounded parser).
- Auth, tokens, staff permissions, partner roles/app scope: `auth/`, `security/` (`permissions.ts`,
  `accountAccess.ts`), `partnerRoles/`.
- Payments: `services/stripepayment.services.ts`, `payments/` (order payments, Vipps checkout/webhooks),
  `selfservicePayments/`.
- Settlements and payouts: `settlements/` (accrual, earnings, payout export files, payout accounts, two-person
  approval), `settlementAdjustments/`, `refundRequests/`, `credits/`, `billing/`, `subscriptions/`, `vat/`.
- Accounting: `tripletex/` (books vouchers; it does not execute payments).
- Events and jobs: `events/` (financial outbox + verifier consumers, Service Bus), `jobs/` (durable job queue).
- Panda Anbud: `pandaServices/`, routes `/api/panda-services`. AI Planner: `planner/`, routes `/api/planner`.
- Panda Bot (Azure OpenAI): `ai/`. Notifications: `communications/`, `pandaServices/notifications.ts`.
- Privacy/GDPR: `privacy/` (registry, retention, erasure). App settings: `appSettings/`.
- Decisions and audits: `docs/` (security, finance, ai, privacy, partner-roles).

## Rule 1: Audit before implementation

Before proposing or writing code:

1. Search narrowly (Grep/Glob for the feature's nouns, route paths, table names) in the affected repo(s).
2. Read only the relevant parts of the files that match.
3. Find the existing API routes, tables/db scripts, business logic, UI components, integrations and tests.
4. Classify the request: **A** already exists, **B** partially exists, **C** does not exist.
5. State the evidence as real file paths (and line numbers when it matters).

Never implement something that exists (A): point to it. For B, extend what is there. Never say "verified" about a
file you did not open in this task. A mention in a document is not evidence that code exists.

## Rule 2: Reuse the existing architecture

Follow what the repo already does: its services, route patterns, SQL access (`mssql` requests with typed inputs),
auth and permission checks, outbox/job patterns, settlement calculations, payment gateways, logging and error
shapes, shared UI components and i18n catalogues. A parallel system (second auth, second payment path, second
notification or settlement engine) needs a written reason why the existing one cannot be extended, and approval.

## Rule 3: Token and credit efficiency

- Search first, then read sections; do not read whole large files or re-read unchanged files.
- Reuse what this task already established; do not re-audit or re-explain it.
- Keep answers short: findings, changes, risks. No documents unless asked.
- Use a subagent only when the work is broad and independent enough to pay for it; never several expensive agents
  by default; never two writers in the same folder (other sessions may be working: check `git status` first).
- No repository-wide scans without a reason. Exclude `node_modules`, `dist`, build output, lock files, `.env*`.
- Do not switch models on your own; follow the configured model and the user's preference. Simple edits suit
  efficient models; hard architecture/debugging justifies a stronger one.
- Never trade correctness or security for fewer tokens.

## Rule 4: Workflow

1. Understand the requirement. 2. Name the affected repos/components. 3. Targeted read-only audit (Rule 1).
4. Identify what to reuse. 5. Describe the smallest safe change. 6. Implement only that. 7. Run the repo's
typecheck and the relevant tests (table above). 8. Report results and remaining risks, including what was NOT tested.

Large or high-risk work (new app or repo placement, schema changes, money, auth, production): get approval on the
plan before implementing. Small, explicitly requested changes: just do them.

Git: **never create a branch, worktree or pull request unless the user asks for one.** Work and commit directly on
`main`. If the folder is on another branch, or uncommitted work or another session makes `main` unsafe to use, stop
and ask; do not create a branch to get around it. Stage only your own files; commit or push only when asked. Pushing
to `main` deploys some apps to test, so run the checks first and say so. Never leave extra copies of new files in the
user's checkout (they block `git pull`). Delete existing branches only with the user's approval. A new application gets its **own repo**, placed like the others; never inside another app's repo.

## Rule 5: Database safety

- Never assume which database a connection points to; identify the environment first.
- Schema changes are new numbered, idempotent, additive scripts in `joserver/db/db script/` (next free number;
  check `origin/main` first). The user runs them in SSMS; do not execute migrations yourself unless told to.
- Before a change: read the existing schema and its CHECK constraints, find dependants, consider rollback and
  compatibility with code already deployed (code must tolerate "script not run yet").
- No destructive statements (DROP, DELETE, TRUNCATE, data rewrites) without explicit approval. Never touch
  financial rows without authorisation. Never run anything against production automatically.

## Rule 6: Payment and settlement safety

Read the actual implementation before proposing a change; do not assume a calculation is right or wrong.
Decided architecture: one GoPanda Stripe account collects payments; merchants are paid by bank export file; no
Stripe Connect per merchant; Panda Anbud customers pay the provider directly. Preserve idempotency keys, transaction
boundaries, audit trails, reconciliation and the two-person payout approval. Never add a second path that charges,
refunds, pays out or books the same money. Panda Bot never cancels or refunds; it forwards to Panda Support.

## Rule 7: Multi-application architecture

Business areas: food ordering, courier delivery, Panda Kitchen, laundry (Panda Vask), retail/grocery, Panda Anbud,
GoPanda Vision. Verify whether a component is implemented or only planned before building on it. Keep apps
separate: Courier Partner is delivery only; Panda Anbud provider features belong in `gopanda-anbud-partner`;
planning/scanning belongs in `gopanda-ai-planner`. Share through the backend and its contracts, not by merging apps.

## Rule 8: Security

Check each change for: authentication, authorisation and owner/branch scoping, input validation, parameterised SQL,
secrets (never print, log or commit values), sensitive data in logs, new dependencies. Never weaken a control to
make development easier. Production security changes need approval.

## Rule 9: Test and production separation

Environments: local, test (e.g. `gopanda-api-test`, test web apps), production. Never assume; check `APP_ENV` /
config and the target host. Merging to `main` deploys some apps to **test** automatically (joserver, admin, web):
say so before merging. Never deploy to production, enable production integrations or change production data
without explicit approval.

## Rule 10: Code quality

Prefer small changes, existing conventions, strict TypeScript types, reuse, clear interfaces, few dependencies and
focused tests (add a test that fails without the fix). Avoid duplicate services, speculative abstractions,
unrelated refactoring, unrequested features and extra documentation.

## Report format

Classification (A/B/C) with file evidence, what changed (files), validation run (commands + pass/fail counts), what
was not verified, risks, and anything the user must do (db script, deploy, device test).
