# DeepListener Sprint Contract

## Sprint Metadata

| Field | Value |
|---|---|
| Sprint ID | SPR-001 |
| Mode | Adversarial |
| Session | 2026-08-12-repository-modernization |
| Domain | Build Safety / Dependencies / Date Boundaries / Shadowing / Documentation |
| Owner | AI Agent |
| Date | 2026-08-12 |

## Scope

| ID | In Scope | Expected Behavior |
|---|---|---|
| FEAT-001 | Standalone output boundary | generated server artifacts exclude local mutable data and repository-only material |
| FEAT-002 | Compatible security updates | production and full dependency audits are clean |
| FEAT-003 | Calendar-date boundary | filters cover exactly the requested local days and reject impossible dates |
| FEAT-004 | Recorder failure boundary | startup rejection is handled and the affected slice returns to idle |
| FEAT-005 | Current project documentation | documented structure, APIs, capabilities, and safety match source |

## Out Of Scope

| ID | Exclusion | Reason |
|---|---|---|
| OOS-001 | Prisma, provider SDK, ESLint, or Tailwind major migration | no validated need; separate compatibility work |
| OOS-002 | Active database/media/settings changes | protected user data |
| OOS-003 | Unreproducible historical bug reports or speculative refactors | insufficient evidence for safe behavior change |
| OOS-004 | Release publishing, sync, signing, notarization | no authorization and unrelated external state |

## Acceptance Checks

| ID | Requirement | Evidence |
|---|---|---|
| AC-001 | Standalone and all NFT manifests exclude protected/repository-only paths | build-integrated boundary audit |
| AC-002 | Desktop runtime assets and migrations remain complete | desktop package audit/contract tests |
| AC-003 | Dependency trees are compatible and audits are zero | `npm ls`, `npm audit --omit=dev`, `npm audit` |
| AC-004 | Date and recorder regressions pass | targeted tests |
| AC-005 | Full repository gate passes | `npm run verify` |
| AC-006 | Protected data metadata is unchanged | before/after path metadata |

## Rollback

Revert the scoped source/config/documentation files and restore package manifests
with their matching lockfiles. No database or media rollback is expected because
the contract forbids modifying those resources.
