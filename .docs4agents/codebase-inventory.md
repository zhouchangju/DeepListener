# Codebase Inventory

Compact project map for agent context. Source of truth: current code, not historical docs.

## Routes

| Route | Purpose | Key Files |
|---|---|---|
| `/` | Landing page | `page.tsx` |
| `/library` | Track management, upload, batch playback | `page.tsx`, `LibraryManager.tsx`, `TrackList.tsx`, `BatchAudioPlayer.tsx`, `useBatchPlayback.ts`, `NotesList.tsx`, `UploadButton.tsx`, `BatchUploadButton.tsx`, `track-actions.ts` |
| `/practice/[id]` | Main practice: waveform, sentence list, blind mode | `page.tsx`, `PracticeClient.tsx` |
| `/review` | FSRS spaced repetition review queue | `page.tsx`, `ReviewClient.tsx`, `ReviewCard.tsx`, `review-queue.ts`, `review-keyboard.ts`, `useReviewAudio.ts` |
| `/vault` | Saved sentence collection with FSRS stats | `page.tsx`, `VaultPageClient.tsx`, `VaultListClient.tsx`, `VaultListItem.tsx`, `VaultFilters.tsx`, `VaultPlayAllBar.tsx`, `vault-query.ts`, `vault-items.ts`, `useVaultPlayback.ts`, `ExportButtons.tsx` |
| `/dashboard` | Analytics: overview, workload, memory, behavior | `page.tsx`, `DashboardTabs.tsx`, `StatsCharts.tsx`, `MemoryCharts.tsx`, `BehaviorCharts.tsx`, `ReviewChart.tsx`, `analytics.ts`, `date-utils.ts`, `types.ts` |
| `/dashboard/symphony` | Symphony automation | `page.tsx` |
| `/setup` | Readiness evaluation plus explicit provider configuration/testing, local backup/restore, diagnostics, and Demo data controls | `page.tsx`, `ProviderConfigDialog.tsx`, `DataSafetyActions.tsx`, `DatabaseRecoveryDialog.tsx` |

## API Endpoints

| Endpoint | Purpose |
|---|---|
| `POST/PUT /api/upload` | Compatibility single/batch import surface backed by recoverable import jobs |
| `GET/POST /api/import-jobs` | List recoverable imports or stage one streamed media file |
| `GET/DELETE /api/import-jobs/[id]` | Inspect or cancel/remove one recoverable import |
| `POST /api/import-jobs/[id]/transcribe` | Process or retry an import with an optional provider choice |
| `POST /api/import-jobs/[id]/resume` | Compatibility alias for resuming transcription |
| `POST /api/import-jobs/[id]/subtitle` | Attach an SRT/VTT sidecar to a staged import |
| `PATCH/DELETE /api/track/[id]` | Track update/archive or permanent deletion |
| `PATCH /api/sentence/[id]` | Sentence text/formatting updates |
| `POST /api/review/grade` | FSRS algorithm grading |
| `POST /api/review/log` | Review session logging |
| `GET /api/review/count` | Current review navigation count |
| `POST /api/vault` | Create or update a sentence capture |
| `GET/PATCH/DELETE /api/vault/[id]` | Read, update, or delete one Vault item |
| `POST /api/vault/[id]/archive` | Vault archive toggle |
| `POST /api/vault/export` | Vault export |
| `POST /api/audio/export` | Audio export with ffmpeg |
| `POST /api/library/export` | Library export |
| `POST /api/study-time` | Study session logging |
| `GET /api/streak` | Navigation streak summary |
| `GET/POST/DELETE /api/demo` | Inspect, seed, or remove only the bundled Demo records |
| `GET/POST /api/backups` | List/create backups and stage, confirm, or discard restore operations |
| `GET /api/diagnostics` | Redacted runtime/readiness diagnostics |
| `GET/POST/DELETE /api/setup/provider` | Read provider status or save/remove a local provider credential |
| `POST /api/setup/provider/test` | User-consented provider connectivity test with a chosen sample |
| `GET/HEAD /api/media/[...path]` | Contained byte-range streaming for managed audio/video |
| `GET /api/symphony/state` | Symphony dashboard state |

## Components

### UI Primitives (src/components/ui/)
badge, button, card, dialog, dropdown-menu, progress, skeleton, sonner, textarea

### Feature Components (src/components/feature/)
- **AudioPlayer.tsx**: Main practice interface with waveform, sentence list, blind mode
- **ShadowingConsole.tsx**: Full-screen shadowing with dual waveforms, recording, comparison
- **shadowing/DictationPanel.tsx**: Listen-first sentence dictation with local word comparison (not AI cloze generation)
- **MiniWavePlayer.tsx**: Compact player for review cards
- **DiagnosisModal.tsx**: Error diagnosis for listening issues
- **DifficultySelector.tsx**: Difficulty level selection
- **NoteEditor.tsx**: Track note editing
- **RichTextNoteEditor.tsx**: Rich text note editing
- **ReviewNoteEditor.tsx**: Review-specific notes
- **EditVaultModal.tsx**: Vault item editing
- **RenameTrackModal.tsx**: Track rename
- **SpeedSelector.tsx**: Playback speed control
- **PWARegistration.tsx**: PWA service worker registration
- **audio-player/**: Extracted hooks and utilities from AudioPlayer
- **notation/**: Phonetic notation (stress, linking, reduction, elision)
- **shadowing/**: Shadowing-specific utilities
- **rich-text/**: Rich text editor utilities

### Application Shell And First Use

- `src/components/app-shell/`: navigation, streak/review indicators, keyboard help
- `src/components/onboarding/`: first-use guide and completion state
- `src/components/preferences/` + `src/components/i18n/`: language selection and legacy locale migration
- `src/components/readiness/`: database recovery presentation state

## Lib (src/lib/)

| Module | Purpose |
|---|---|
| `prisma.ts` | Prisma client singleton |
| `fsrs.ts` | FSRS-4.5 spaced repetition algorithm |
| `api-response.ts` | API response helpers |
| `api-schemas.ts` | Zod validation schemas |
| `audio-utils.ts` | Audio processing (ffmpeg export) |
| `client-download.ts` | Client-side file download |
| `client-response.ts` | Client response helpers |
| `domain-constants.ts` | Track status constants and helpers |
| `export-file-policy.ts` | Export file policy |
| `local-day.ts` | Local day boundary utilities |
| `sanitize-html.ts` | HTML sanitization |
| `text-utils.ts` | Text processing utilities |
| `upload-policy.ts` | Audio/video validation, size, storage, and path policy |
| `media-processing.ts` | FFmpeg audio extraction and embedded-subtitle handling |
| `media-storage.ts`, `runtime-paths.ts` | Portable media paths and Server/Desktop writable data-root resolution |
| `subtitle-utils.ts` | SRT parsing into timestamped sentence segments |
| `import-jobs/` | Operation-owned staging, retry/cancel, subtitle attachment, provider attempts, and idempotent activation |
| `backup-service.ts`, `migration-runner.ts`, `legacy-import.ts` | Manifest-backed backup/restore and backup-first Desktop migration/recovery |
| `settings-store.ts`, `secrets-store.ts` | Local settings and provider credential boundaries |
| `diagnostics.ts`, `setup-readiness.ts` | Redacted diagnostics and read-only readiness evaluation |
| `utils.ts` | General utilities |
| `transcription/` | Provider factory (deepgram, openai, google) |

## Database (Prisma/SQLite)

Models: Track, Category, TrackCategory, Sentence, ReviewItem, ReviewLog, StudySession, ErrorTag

Status flow: UNLEARNT → INTENSIVE → ANALYSIS → SHADOWING → SPEED_SHADOWING → PARAPHRASE → LEARNT

## Build & Test Commands

| Command | Use |
|---|---|
| `npm run dev` | Start dev server |
| `npm run build` | Production build (via scripts/next-build.mjs) |
| `npm run lint` | ESLint |
| `npm run test:ci` | Run all tests |
| `npm run verify` | CI-equivalent lint + full tests + build gate |
| `npm run verify:quick` | Lint + full tests for the inner loop |
| `node --import tsx --test <paths>` | Targeted tests |
| `npx prisma migrate dev` | Apply schema changes |
| `npm run sync` | Rsync uploads + db to remote (HIGH RISK) |

Provider selection is fail-closed: an unset `TRANSCRIPTION_PROVIDER` selects `deepgram`; an unsupported value is rejected rather than silently switching providers.

Protected local resources are `prisma/dev.db`, `public/uploads/`, `public/videos/`, and `.env*`. Desktop runtime/data work should use a disposable `DEEPLISTENER_DATA_DIR` unless protected-data access is explicitly authorized.

Last reviewed: 2026-08-12.
