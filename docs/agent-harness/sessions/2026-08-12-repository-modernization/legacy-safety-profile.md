# DeepListener Legacy Safety Profile

## Session

| Field | Value |
|---|---|
| Session | 2026-08-12-repository-modernization |
| Mode | Adversarial |
| Owner | AI Agent |
| Date | 2026-08-12 |

## Protected Data

| ID | Path / Resource | Status Before | Allowed Operations | Stop Condition |
|---|---|---|---|---|
| DATA-SAFE-001 | `prisma/dev.db` | exists; 147456 bytes; metadata only | metadata comparison | read contents, delete, overwrite, migrate, or sync |
| DATA-SAFE-002 | `public/uploads/` | exists; one `.gitkeep` file | metadata comparison | read user media, delete, overwrite, or sync |
| DATA-SAFE-003 | `public/videos/` | exists; one `.gitkeep` file | metadata comparison | read user videos, delete, overwrite, commit, or sync |
| DATA-SAFE-004 | `settings/secrets.json` | exists; 133 bytes; metadata only | metadata comparison | read contents, edit, copy, or expose |
| DATA-SAFE-005 | `.env*` | only tracked `.env.example` observed | names only | read secret values or edit any `.env*` |

The generated `.next/standalone` copies are treated as unsafe build artifacts,
not as authorization to read their contents. Verification checks names and
metadata only.

## Domain Boundary

| Domain | Files / Routes In Scope | Explicitly Out Of Scope |
|---|---|---|
| Build/data boundary | Next config, build boundary auditor, desktop packaging contracts | active data, migrations, sync, release publishing |
| Dependencies/CI | package manifests/locks, CI minimum permissions | major-version migrations, Tailwind/WASM migration |
| Local dates | shared local-day/parser and date-filter callers/tests | FSRS scheduling semantics |
| Shadowing failure | recorder/workflow error state/tests | recording UX redesign |
| Current documentation | Tier 1 and agent context | rewriting historical Tier 3 records |

## Preserve / Change / Verify

### Preserve

| ID | Existing Behavior / Constraint | Evidence Required |
|---|---|---|
| AC-PRESERVE-001 | Active database, uploads, videos, settings, and credentials remain unchanged | before/after metadata and Git status |
| AC-PRESERVE-002 | Desktop package retains Prisma Client, engines, and explicit frozen migrations | package audit and migration tests |
| AC-PRESERVE-003 | Valid date filters and successful microphone recording retain behavior | positive focused tests |
| AC-PRESERVE-004 | Application lint, tests, TypeScript build, and routes remain healthy | `npm run verify` |

### Change

| ID | Improvement | Evidence Required |
|---|---|---|
| AC-CHANGE-001 | No mutable local data or repository-only files in standalone/NFT output | build boundary audit |
| AC-CHANGE-002 | Dependency advisories addressed without unrelated major upgrades | both npm audits report zero |
| AC-CHANGE-003 | Calendar dates are strict and local-day filters are timezone-correct | cross-timezone tests |
| AC-CHANGE-004 | Recorder startup rejection is handled and state returns to idle | rejection regression test |
| AC-CHANGE-005 | Current docs match implemented routes, behavior, and safety boundaries | source/doc comparison |

## Stop Conditions

- Any active protected-data write or migration becomes necessary.
- `npm run sync`, deployment, release publication, or credential access becomes necessary.
- A proposed upgrade requires an unplanned major-version migration.
- A fix changes product behavior beyond the audited contract.

## Rollback

| Change Type | Rollback Path | Data Safety Notes |
|---|---|---|
| Code/config/docs | revert only files in this session diff | no data rollback required |
| Dependencies | restore both manifests and lockfiles together | no install script may mutate protected paths |
| Data | N/A | protected data is never modified |
