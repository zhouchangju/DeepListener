# DeepListener Evaluator Report

## Observation

| Field | Value |
|---|---|
| status | partial acceptance — cold production build pending |
| summary | Source remediation, static checks, full tests, root dependency audits, synthetic packaging contracts, and protected-data checks pass. The changed production artifact has not completed a fresh `npm run build`, so this sprint is not release-accepted. |
| next_actions | Run one fresh `npm run verify` in a clean build session; inspect the live NFT/standalone audit result. Before the next macOS package, upgrade `electron-builder` in an isolated branch and complete `.app`/DMG/startup/signing/notarization validation on real arm64 hardware. |
| artifacts | repository audit, safety profile, sprint contract, final diff, focused and full test evidence |

## Scope Reviewed

| Field | Value |
|---|---|
| Sprint contract | `SPR-001-contract.md` |
| Safety profile | `legacy-safety-profile.md` |
| Domain | Build Safety / Dependencies / Date Boundaries / Shadowing / React Effects / Documentation |
| Date | 2026-08-12 |
| Evaluator | AI Agent |

## Contract Checklist

| ID | Requirement | Result | Evidence |
|---|---|---|---|
| AC-001 | Standalone output boundary | partial | Fail-closed NFT/tree auditor, same-volume stale-output cleanup, restricted link materializer, and 18/18 standalone/Desktop synthetic tests pass. A fresh real `.next` artifact still requires cold-build validation. |
| AC-002 | Desktop runtime assets preserved | partial | Synthetic package audit requires Prisma Client, schema, query engine, non-empty migrations, exact manifest count, and no escaping links. Real Desktop packaging was not run because it depends on the pending production build. |
| AC-003 | Dependency advisories closed | partial | Root runtime/full audits: 0; Desktop runtime audit: 0; root `npm ls --all` and Desktop lock dry-run pass. Desktop packaging devDependencies retain 12 advisories (11 high, 1 critical) pending the isolated `electron-builder` 26 migration. |
| AC-004 | Date and recorder regressions | pass | Full suite: 542 total, 538 pass, 4 platform skips, 0 fail. Date suites pass 36/36 in Shanghai, 36/36 in Los Angeles, and 13/13 including DST in New York. Recorder focused suite passes 9/9. |
| AC-005 | Full repository gate | pending | `npm run lint`, `npx tsc --noEmit`, and `npm run test:ci` pass. `npm run build`/`npm run verify` were not rerun after three equivalent Turbopack trace failures reached the repository retry cap; the new cold-build path remains unverified. |
| AC-006 | Protected data unchanged | pass | Final size/mtime values exactly match the recorded baseline; upload/video directories still contain only `.gitkeep`; only `.env.example` exists. No migration, sync, deployment, release, or protected-file content read occurred. |

## Verification Evidence

- `npm run lint`: pass, zero warnings and zero errors.
- `npx tsc --noEmit`: pass.
- `npm run test:ci`: 542 tests; 538 pass, 4 platform skips, 0 fail.
- Standalone/Desktop focused contracts: 18/18 pass.
- Root `npm audit --omit=dev` and `npm audit`: 0 vulnerabilities.
- Desktop `npm audit --omit=dev`: 0 vulnerabilities.
- Desktop full audit: 12 packaging-only advisories; deliberately not hidden with a forced breaking update.
- `npm ci --prefix desktop --ignore-scripts --dry-run`: pass.
- `git diff --check`: pass; line-ending notices only.
- Independent final review: the stale-output and nested-link release blockers are closed; no new actionable finding.

## Protected-Data Comparison

| Resource | Baseline | Final | Result |
|---|---|---|---|
| `prisma/dev.db` | 147456 bytes; `2026-08-05T07:05:31.6625306Z` | same | unchanged |
| `settings/secrets.json` | 133 bytes; `2026-08-05T05:06:17.0964597Z` | same | unchanged |
| `settings/settings.json` | 376 bytes; `2026-08-05T05:06:17.0944696Z` | same | unchanged |
| `public/uploads/` | `.gitkeep` only | `.gitkeep` only | unchanged |
| `public/videos/` | `.gitkeep` only | `.gitkeep` only | unchanged |
| `.env*` names | `.env.example` only | `.env.example` only | unchanged |

## Acceptance Decision

The source remediation is accepted for review, but the sprint is **not accepted
for merge or release** until a fresh production build runs the integrated
materializer and boundary audit successfully. Desktop distribution additionally
remains blocked on the documented builder migration and native macOS validation.
