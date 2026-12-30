# DeepListener Current Architecture

Last updated: 2026-08-12

This document describes the current codebase implementation. For product behavior, see [requirement.md](./requirement.md). For day-to-day operations, see [maintenance.md](./maintenance.md).

## i18n (Internationalization)

DeepListener uses `next-intl` in **without i18n routing** mode. URL paths remain unchanged; the locale is resolved server-side from:

1. `NEXT_LOCALE` cookie (set by the LanguageToggle)
2. `Accept-Language` request header (with proper q-value parsing)
3. Fallback to `en`

Supported locales: `en` (default) and `zh-CN`.

**Key files:**
- `src/i18n/config.ts` — locale constants and type
- `src/i18n/locale.ts` — `resolveLocale()` pure function
- `src/i18n/request.ts` — next-intl `getRequestConfig`
- `src/i18n/client.ts` — cookie helpers and legacy migration
- `src/i18n/domain-message-keys.ts` — TrackStatus → message key mapping
- `messages/en.json`, `messages/zh-CN.json` — translation strings

**Translation boundary:** Domain/data values (TrackStatus enums, trackType/trackTopic values, analytics bin keys) are never translated at the source. Translation happens at the UI display boundary via `useTranslations()` or `getTranslations()`.

**global-error.tsx** runs outside NextIntlClientProvider and has its own minimal inline en/zh-CN fallback dictionary.

## Runtime Shape

```mermaid
flowchart LR
  User["User"]

  subgraph Browser["Browser"]
    Nav["AppShell<br/>navigation + first-use guide"]
    PracticeUI["Practice Workbench<br/>audio/video + waveform + ShadowingConsole"]
    VaultUI["Vault UI<br/>filters + pagination + play all"]
    DashboardUI["Dashboard UI<br/>tabs + charts"]
    Theme["ThemeProvider + ThemeToggle<br/>system default + manual override"]
    TimeTracking["TimeTrackingProvider<br/>10s heartbeat"]
  end

  subgraph NextApp["Next.js 16 App Router"]
    Pages["Server Components<br/>library / practice / review / vault / dashboard"]
    Api["Route Handlers<br/>src/app/api/**"]
    Schemas["Zod API schemas<br/>src/lib/api-schemas.ts"]
  end

  subgraph Data["Local Data"]
    Prisma["Prisma Client"]
    SQLite["SQLite<br/>prisma/dev.db by default"]
    Uploads["public/uploads/<br/>audio + derived audio"]
    Videos["public/videos/<br/>local-only originals"]
  end

  subgraph External["External Tools And Providers"]
    STT["Transcription providers<br/>OpenAI / Deepgram / Google"]
    FFmpeg["ffmpeg<br/>audio export"]
    Symphony["Symphony local runner"]
  end

  User --> Nav
  Theme --> Nav
  Theme --> PracticeUI
  Theme --> VaultUI
  Theme --> DashboardUI
  Nav --> Pages
  Pages --> PracticeUI
  Pages --> VaultUI
  Pages --> DashboardUI
  PracticeUI --> Api
  VaultUI --> Api
  DashboardUI --> Api
  TimeTracking --> Api
  Api --> Schemas
  Api --> Prisma
  Prisma --> SQLite
  Api --> Uploads
  Api --> Videos
  Uploads --> PracticeUI
  Api --> STT
  Api --> FFmpeg
  Symphony --> Api
```

## App Routes

| Route | Current purpose | Main files |
| --- | --- | --- |
| `/` | Product landing page explaining the sentence-level learning loop, local-first boundary, and first-use entry points. | `src/app/page.tsx` |
| `/setup` | Read-only readiness evaluation for Node.js, SQLite, media storage, FFmpeg, provider status, and network exposure, plus clearly user-triggered provider configuration/testing, backup/restore, diagnostics, and Demo controls. | `src/app/setup/**`, `src/lib/setup-readiness.ts`, `src/lib/backup-service.ts` |
| `/library` | Upload, archive, filter, note, select, batch-play, and export tracks. | `src/app/library/**` |
| `/practice/[id]` | Sentence-level audio/video practice, waveform, blind mode, diagnosis capture, generic track notes, shadowing. | `src/app/practice/[id]/**`, `src/components/feature/AudioPlayer.tsx` |
| `/review` | Due-item SRS review queue with FSRS grading and short-interval relearning. | `src/app/review/**` |
| `/vault` | Captured sentence management with filters, pagination, edit modal, play all, archive, delete, text/audio export. | `src/app/vault/**` |
| `/dashboard` | Analytics tabs, progress cards, study log, retention and workload charts. | `src/app/dashboard/**` |
| `/dashboard/symphony` | Local Symphony runtime status dashboard. | `src/app/dashboard/symphony/page.tsx` |

The root layout wraps every page in `NextIntlClientProvider`, `ThemeProvider`, and `TimeTrackingProvider`, then delegates navigation, language selection, shortcuts, and the first-use guide to `AppShell`.

## Appearance And Theme System

DeepListener supports both light and dark appearance modes.

Current implementation:

- `src/components/theme/ThemeProvider.tsx` wraps `next-themes` with `attribute="class"`, `defaultTheme="system"`, and `enableSystem`.
- `src/components/theme/ThemeToggle.tsx` exposes the top-right icon button in the sticky nav. It toggles between the resolved light and dark modes after client mount to avoid hydration mismatch.
- `src/app/globals.css` defines semantic light/dark tokens for background, foreground, cards, popovers, borders, inputs, accents, primary actions, charts, and sidebar tokens.
- Legacy Tailwind utility bridges under `.dark` map existing `bg-white`, `bg-gray-*`, `text-gray-*`, border, input, prose, and Recharts surfaces into dark-compatible colors while older components are being normalized.
- The primary app routes (`/library`, `/vault`, `/dashboard`, `/review`, `/practice/[id]`) should rely on semantic tokens such as `bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, and shared UI primitives wherever possible.

Theme changes are UI-only. They must not touch Prisma data, uploaded audio, transcription providers, review scheduling, or backup sync behavior.

## API Surface

| API | Methods | Notes |
| --- | --- | --- |
| `/api/upload` | `POST`, `PUT` | Single and batch local-media import. Audio is stored directly; MP4/WebM is stored under local-only `public/videos/`, with an MP3 derivative under `public/uploads/`. Embedded subtitles are preferred when usable; otherwise the audio is transcribed. |
| `/api/import-jobs` | `GET`, `POST` | Lists recoverable operations or streams one media file into operation-owned staging. |
| `/api/import-jobs/[id]` | `GET`, `DELETE` | Reads public recovery state or cancels/removes one failed or staged operation. |
| `/api/import-jobs/[id]/transcribe`, `/resume` | `POST` | Processes or retries an operation with an optional supported provider choice; `/resume` is a compatibility alias. |
| `/api/import-jobs/[id]/subtitle` | `POST` | Attaches an SRT/VTT sidecar before processing. |
| `/api/track/[id]` | `PATCH`, `DELETE` | Updates track metadata/status/archive fields or permanently deletes a track. |
| `/api/sentence/[id]` | `PATCH` | Updates sentence text and formatting metadata. |
| `/api/vault` | `POST` | Upserts a `ReviewItem` for a sentence and connects diagnostic tags. |
| `/api/vault/[id]` | `GET`, `PATCH`, `DELETE` | Reads note payload, updates note/tags/difficulty, or deletes a Vault item. |
| `/api/vault/[id]/archive` | `POST` | Toggles `ReviewItem.isArchived`. |
| `/api/vault/export` | `POST` | Exports text notes filtered by tags, difficulty, tracks, and date range. |
| `/api/audio/export` | `POST` | Exports sentence audio for all, due, track, or filtered modes. `track` exports every sentence on the selected track; the other modes use captured ReviewItems. Max 500 segments. |
| `/api/library/export` | `POST` | Exports whole-track audio from selected tracks or Library filters. |
| `/api/review/grade` | `POST` | Runs FSRS update and writes a `ReviewLog`; Again = 5 minutes, Hard = 15 minutes. |
| `/api/review/log` | `POST` | Creates a standalone review log with duration. |
| `/api/review/count` | `GET` | Returns the current due-review navigation count. |
| `/api/study-time` | `POST` | Aggregates daily study duration by `LISTENING`, `SHADOWING`, or `REVIEW`. |
| `/api/streak` | `GET` | Returns the navigation streak summary. |
| `/api/demo` | `GET`, `POST`, `DELETE` | Inspects, seeds, or removes only the bundled offline Demo records. |
| `/api/backups` | `GET`, `POST` | Lists/creates manifest-backed local backups and stages, confirms, or discards restore operations. |
| `/api/diagnostics` | `GET` | Returns redacted runtime and readiness diagnostics. |
| `/api/setup/provider` | `GET`, `POST`, `DELETE` | Reads provider status or saves/removes a local provider credential after an explicit user action. |
| `/api/setup/provider/test` | `POST` | Runs a user-consented external connectivity test using the selected short sample. |
| `/api/media/[...path]` | `GET`, `HEAD` | Serves contained, managed audio/video with byte-range support. |
| `/api/symphony/state` | `GET` | Reads local Symphony state for the dashboard. |

Most JSON bodies are validated in `src/lib/api-schemas.ts`, and shared error helpers live in `src/lib/api-response.ts`.

Transcription provider selection is fail-closed: an unset `TRANSCRIPTION_PROVIDER` selects `deepgram`, while an unsupported value is rejected rather than silently switching providers.

## Data Model

```mermaid
erDiagram
  Track ||--o{ Sentence : contains
  Track ||--o{ TrackCategory : has
  Category ||--o{ TrackCategory : groups
  Sentence ||--o| ReviewItem : captures
  ReviewItem ||--o{ ReviewLog : records
  ReviewItem }o--o{ ErrorTag : tagged

  Track {
    string id
    string title
    string audioUrl
    string mediaType
    string videoUrl
    string transcription
    string status
    boolean isArchived
  }

  Sentence {
    string id
    string trackId
    string text
    float startTime
    float endTime
    int orderIndex
    string formatting
  }

  ReviewItem {
    string id
    string sentenceId
    string difficulty
    float stability
    float dr
    datetime due
    boolean isArchived
    string userNote
  }

  StudySession {
    datetime date
    string type
    int duration
  }
```

Important naming distinction:

- `ReviewItem.difficulty` is the user-facing difficulty label: `NORMAL`, `HARD`, or `VERY_HARD`.
- `ReviewItem.dr` is the numeric FSRS difficulty value.

## Upload And Practice Flow

```mermaid
sequenceDiagram
  participant U as User
  participant L as Library UI
  participant A as /api/upload
  participant F as public/uploads
  participant T as Transcription Provider
  participant DB as Prisma / SQLite
  participant P as Practice UI

  U->>L: Upload audio
  L->>A: POST file or PUT files
  A->>A: validate file name, type, size
  A->>F: write sanitized file
  A->>T: transcribe audio
  T-->>A: transcript + segments
  A->>DB: create Track + Sentences
  A-->>L: saved Track payload
  U->>P: open /practice/[id]
  P->>DB: load Track + Sentences
  P-->>U: waveform, sentence list, capture, shadowing
```

Upload safety is centralized in `src/lib/upload-policy.ts`:

- Accepted files must be non-empty audio, MP4, or WebM files.
- Audio is limited to 250 MB; video is limited to 1 GB.
- Stored paths are sanitized and constrained to their media directory: audio under `public/uploads/`, original video under `public/videos/`.
- Export routes resolve stored upload paths defensively to prevent path traversal.

The current single-file UI stages media through `src/lib/import-jobs/**` before transcription and activation. An interrupted or provider-failed operation retains its operation-owned source for an explicit retry, provider change, sidecar-subtitle attachment, or cancellation. The legacy `/api/upload` response shapes remain for compatibility and delegate into the same recoverable pipeline.

For video Tracks, `<video>` is the playback master. WaveSurfer renders peaks from the derived audio buffer while binding transport controls to that same video element, avoiding a second audible player. `AudioPlayer` also maps this shared clock to normalized `Sentence` timing and passes only the active sentence text to a video-only `VideoSubtitleBar`. The subtitle bar is local presentation state: it starts hidden on every mount, is never persisted, renders blank during real transcript gaps, and does not alter the audio-first Review, Vault, Shadowing, batch playback, or export paths that continue to consume `Track.audioUrl`.

`ShadowingConsole` also offers a sentence Dictation mode. It plays the existing sentence slice, accepts a typed answer, and compares words locally; it does not call an AI service or generate cloze prompts.

Original videos deliberately live outside `public/uploads/`, so the existing sync scripts transfer derived audio and database state without copying `public/videos/`.

## Review And Vault Flow

```mermaid
sequenceDiagram
  participant P as Practice UI
  participant V as /api/vault
  participant DB as Prisma / SQLite
  participant R as Review UI
  participant G as /api/review/grade

  P->>V: capture sentence with tags, note, difficulty
  V->>DB: upsert ErrorTag + ReviewItem
  R->>DB: query due ReviewItems
  R->>G: grade Again / Hard / Good / Easy
  G->>DB: update FSRS fields + due + ReviewLog
  DB-->>R: queue changes on next server render
```

The Review queue includes due, unarchived items. Good/Easy items reviewed today are excluded from same-day repeats. Again/Hard items can re-enter after their short interval.

## Dashboard And Study Time

`TimeTrackingProvider` tracks active study modes on the client. When the user is in `LISTENING`, `SHADOWING`, or `REVIEW`, it sends a 10-second heartbeat to `/api/study-time` only if audio is playing or there was user activity in the last 60 seconds.

`/dashboard` reads recent study sessions, tracks, tags, review logs, and active review items to build:

- countdown days from `NEXT_PUBLIC_TARGET_DATE`, defaulting to `2026-12-31`
- progress and total hours
- stability distribution
- retention trend
- review workload
- overdue backlog
- study heatmap
- mastery radar
- diagnostic tag distribution
- recent daily study log

## Deployment And Local Data Boundaries

Current `next.config.ts` does not configure `basePath` or `assetPrefix`; preserving the current root-hosted behavior is the default contract. If a deployment explicitly reintroduces `/DeepListener`, update `next.config.ts`, upload/media URL assumptions, PWA manifest paths, and these docs together.

Protected local data:

- `prisma/dev.db`: active local SQLite database when `DATABASE_URL="file:./dev.db"`.
- `public/uploads/`: uploaded audio.
- `public/videos/`: original local videos, excluded from Git and the legacy remote sync.
- `.env*`: local secrets and provider credentials.

Do not delete, overwrite, migrate, or sync these without explicit user confirmation. Treat the backup sync npm script as high risk because it writes both uploads and the local database to a remote target.

## Verification Gates

| Change surface | Useful gates |
| --- | --- |
| Any code change | `npm run lint`, `npm run build` |
| Touched tests or source behavior | `node --import tsx --test <paths>` |
| Broad regression pass | `npm run test:ci` |
| Prisma schema change | `npx prisma migrate dev` after data-safety review |
| Docs-only change | Markdown link/path spot check, then broader gates only when docs affect commands or runtime assumptions |

For non-trivial refactors, performance work, migrations, deployment/basePath work, sync changes, Prisma/data changes, audio export/transcription changes, quality-gate hardening, or workflow changes, read [agent-harness/README.md](./agent-harness/README.md) before editing.

## Current Desktop Runtime and Remaining Release Work

The repository now contains the Electron shell, standalone Next.js packager,
loopback authentication, OS data-root handling, and the macOS Apple Silicon
internal-alpha distribution path. The packaged client is not yet a signed
public release. The unsigned Apple Silicon recovery build is published as
[`v0.3.0-alpha.2`](https://github.com/zhouchangju/DeepListener/releases/tag/v0.3.0-alpha.2).
The shared boundary is:

```mermaid
flowchart LR
  DesktopUI["Electron window"] --> Loopback["Authenticated loopback origin"]
  Loopback --> Standalone["Packaged Next.js standalone service"]
  Standalone --> Core["Existing routes and domain logic"]
  Core --> DataRoot["Versioned user data root<br/>SQLite + media + backups"]
  Standalone --> Adapters["Platform adapters<br/>paths / secrets / FFmpeg / lifecycle"]
  Server["Existing browser / Server edition"] --> Core
```

Current constraints and remaining release gates:

- Electron owns process lifecycle, window security, single-instance behavior, diagnostics, update orchestration, and platform integration; it does not duplicate the learning domain.
- The packaged Next.js service binds to loopback only, uses a random available port, and requires a per-launch authentication token.
- Runtime state moves behind explicit data-root and platform-adapter contracts; source-relative `prisma/dev.db` and `public/**` paths cannot become implicit desktop storage.
- macOS Apple Silicon is the only packaged Desktop target currently claimed. The internal Alpha can capability-check Homebrew FFmpeg/ffprobe from approved fixed paths; a signed/notarized macOS beta, redistributable bundled FFmpeg assets, and then Windows x64 are promotion stages, not simultaneous launch commitments.
- Server behavior stays supported while shared contracts are extracted.
- Windows users can use the supported Server edition from source; a packaged Windows client is not shipped.

See the [desktop client PRD](./desktop-client-prd.md) and the active [OpenSpec design](../openspec/changes/desktop-first-distribution/design.md) for requirements, alternatives, evidence gates, and implementation ownership.
