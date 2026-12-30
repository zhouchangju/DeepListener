# Repository Audit — 2026-08-12

## Scope and Safety

Discovery and remediation covered repository structure, current documentation,
application and Desktop source, tests, build/CI configuration, dependency
metadata, date boundaries, and Shadowing recording. The active database,
credential contents, uploaded media, and local videos were never opened.
Protected resources were compared by path metadata only. No migration, sync,
deployment, release, or credential operation ran.

The final decision is **partially accepted**: all non-build gates pass, while a
fresh production artifact has not yet exercised the new integrated standalone
boundary audit.

## Remediation Summary

### [P1] Standalone output crossed the local-data boundary — remediated in source, cold build pending

The baseline standalone artifact traced `prisma/dev.db`, settings files, tests,
and documentation. The build path now:

- excludes mutable data, media, settings, tests, and repository-only documents
  from route and instrumentation traces;
- disables the production Turbopack filesystem cache that could recreate stale
  unsafe trace input;
- requires current NFT manifests and rejects forbidden or project-root-escaping
  entries;
- audits the full standalone tree and requires the Prisma Client, schema, query
  engine, and Desktop migration assets;
- materializes only links under `standalone/.next/node_modules` whose complete
  reachable source graph stays inside this project's `node_modules`;
- rejects broken, nested escaping, cyclic, or unknown links before any mutation;
- keeps old standalone cleanup on the checkout volume and restores/fails closed
  if bounded deletion cannot finish, rather than abandoning a potentially
  sensitive copy in OS temp storage.

Synthetic boundary, cleanup, materializer, and Desktop contracts pass 18/18.
Two release-blocking gaps found in final review (persistent cleanup failure and
nested-link dereference) were reproduced, fixed, retested, and independently
re-reviewed. A real cold `npm run build` remains required before merge/release.

### [P1] Reachable root dependency advisories — resolved

Compatible updates include Next/SWC/Next ESLint 16.3.0, React/React DOM 19.2.8,
Undici 7.29.0, UUID 13.0.2, js-yaml 4.3.1, and React Hooks ESLint 7.1.1.
`zod` is now a production dependency; development-only packages were classified
accordingly; unused proxy/type packages were removed. The root lock uses the
official npm registry.

Both root audits report 0 vulnerabilities and `npm ls --all` exits successfully.
The React Hooks update exposed 17 effect-state warnings; the affected UI now
uses keyed state ownership, cancellable async subscriptions, item-scoped state,
or external-store snapshots. Final lint has zero warnings.

### [P1] Desktop install was not reproducible — resolved, toolchain advisories deferred

`desktop/package-lock.json` is now tracked and a clean lockfile dry-run passes.
Desktop runtime audit is 0. The full Desktop audit still reports 12 advisories
(11 high, 1 critical) in the packaging-only `electron-builder` 25 chain.
The available fix is a breaking move to 26.15.3; it is a release prerequisite,
not a safe blind lockfile update. It needs real macOS arm64 `.app`, DMG, launch,
ASAR, signing, and notarization validation before the next package.

### [P1] Date-only values mixed UTC and local calendars — resolved for local/Desktop use

Strict local calendar parsing now rejects impossible dates, including normalized
values such as `2026-02-31`. Library, Vault, audio/text exports, Dashboard target
dates, chart labels, and heatmap labels use consistent local-day semantics.
Invalid and reversed Vault URL ranges are ignored safely.

Verification passes 36/36 under Asia/Shanghai, 36/36 under
America/Los_Angeles, and 13/13 under America/New_York, including 23-hour and
25-hour DST days. The current contract intentionally means the runtime device's
local calendar. A remote server/browser split requires a persisted user IANA
timezone and is tracked separately rather than inferred from a transient offset.

### [P1] Shadowing microphone failures and races — resolved

The recording controller now handles permission denial, synchronous
`getUserMedia` throws, recorder errors, rapid restart, sentence changes,
unmount/disposal, late permission promises, stale recorder events, timeout
cleanup, and stream release. Workflow failure returns only the affected slice to
idle without duplicate error messages. Focused recorder tests pass 9/9.

### [P1] Current documentation and agent context drift — resolved

Tier-1 docs, README files, architecture, setup/desktop guidance, maintenance,
requirements, TODOs, agent inventory, safety rules, and NOTICE now match current
routes, Provider behavior, import/recovery/backup flows, Dashboard defaults,
Dictation support, video protection, and dependency roles. Historical Tier-3
records remain untouched as provenance.

### [P2] Avoidable synchronous effect-state cascades — resolved

The dependency update surfaced pre-existing React effect patterns across
Dashboard, import/recovery, onboarding, Setup, Practice, Review, Vault, and edit
modals. State is now reset by keyed sessions or item identity, initial network
loads are cancellable, and bridge capabilities use an external-store snapshot.
This preserves refresh and lazy-load behavior while eliminating all 17 warnings.

## Final Verification

| Check | Result |
|---|---|
| `npm run lint` | pass; 0 warnings/errors |
| `npx tsc --noEmit` | pass |
| `npm run test:ci` | 542 total; 538 pass; 4 platform skips; 0 fail |
| Root runtime/full audits | 0 / 0 vulnerabilities |
| Desktop runtime audit | 0 vulnerabilities |
| Desktop full audit | 12 packaging-only advisories; deferred breaking migration |
| Desktop lockfile dry-run | pass |
| Cross-timezone date tests | Shanghai 36/36; Los Angeles 36/36; New York 13/13 |
| Standalone/Desktop synthetic contracts | 18/18 pass |
| `git diff --check` | pass; line-ending notices only |
| Protected-data metadata | exactly matches baseline |
| `npm run build` / `npm run verify` | not completed after retry cap; cold validation pending |

## Deferred With Evidence

- `electron-builder` 26.15.3: breaking native packaging migration, required
  before the next Desktop distribution and gated by real macOS validation.
- `fluent-ffmpeg`: upstream-deprecated; replacement must regress import,
  subtitle probing, export, timeouts, exit codes, and path escaping together.
- `lightningcss-wasm` 1.33.x: production-build dependency; evaluate only with
  the next permitted cold build and standalone audit.
- Major Prisma, Deepgram, OpenAI, ESLint, TypeScript, Undici, UUID, and other
  major upgrades: separate compatibility/migration work, not automatic cleanup.
- Remote browser/server timezone divergence: requires an explicit user timezone
  model across UI, queries, and aggregation.
- Historical harness records, unreproduced bug notes, and large files without a
  task-local behavioral reason are not deleted or rewritten merely for tidiness.

## Acceptance

Code and documentation remediation are ready for review. Merge/release remains
blocked until a fresh `npm run verify` proves the real standalone artifact, and
Desktop distribution remains additionally blocked until its packaging-only
dependency migration and native release checks are complete.
