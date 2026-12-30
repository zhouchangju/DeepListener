---
name: deeplistener-onboarding
description: Onboard to the DeepListener project. Read the project map, commands, architecture, and current risks before making changes.
---

# DeepListener Onboarding

## Project Summary

DeepListener is a Next.js 16 App Router English listening practice platform with:
- Multi-model transcription (Deepgram, OpenAI, Google)
- Interactive waveform visualization (WaveSurfer.js)
- FSRS-4.5 spaced repetition review system
- Shadowing practice with zero-delay audio slicing
- SQLite database via Prisma

## Quick Start

```bash
npm install          # Install dependencies
npm run dev          # Start dev server (localhost:3000)
npm run build        # Production build
npm run lint         # ESLint check
npm run verify       # Full local CI-equivalent gate
```

## Architecture

- **Routes**: `src/app/` — landing, setup, library, practice/[id], review, vault, dashboard
- **API**: `src/app/api/` — recoverable imports, setup/providers, backups, diagnostics, media streaming, review, vault, export, study-time
- **Components**: `src/components/ui/` (primitives), `src/components/feature/` (workflows), `src/components/app-shell/` and `src/components/onboarding/`
- **Lib**: `src/lib/` — Prisma/FSRS, runtime paths, backup/recovery, import jobs, API helpers, transcription providers
- **Database**: `prisma/schema.prisma` → SQLite at `prisma/dev.db`

## Critical Rules

1. **Zero data loss** — never delete/overwrite `prisma/dev.db`, `public/uploads/`, or `public/videos/` without confirmation
2. **Use `npm run build`** — never raw `next build` (uses scripts/next-build.mjs wrapper)
3. **Restart after Prisma schema changes** — client won't hot-reload
4. **Run verification**: targeted tests first, then `npm run verify` before claiming a code change complete

## Current Risks

- `npm run sync` writes Server-edition uploads and the database to a remote target; prefer `npm run sync:safe` and review the target first.
- Packaged Desktop support is currently limited to an unsigned macOS Apple Silicon internal alpha; signing/notarization, redistributable FFmpeg assets, and Windows packaging remain release work.
- Runtime database, media, backup/restore, migration, and import-recovery work must use disposable data roots unless the user explicitly authorizes protected data access.
- The repository contains optional quality-gate hook scripts, but their presence does not prove a local Git/Codex hook is installed or active.
