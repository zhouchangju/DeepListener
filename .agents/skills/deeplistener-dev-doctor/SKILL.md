---
name: deeplistener-dev-doctor
description: Start the configured DeepListener course app and diagnose local startup, dependency, and command failures.
---

# DeepListener Dev Doctor

## Start the configured course app

1. For a general request to start the app, check the configured local course service first. On this machine the launcher is `$HOME/git/OMSCS/var/course-english/打开课程学习.command`, and the course URL is `http://127.0.0.1:43168/courses`.
2. Reuse the service if it responds. If the service is stopped, run the launcher. It supplies the course pack and the learner data directory. If the launcher or course pack is missing, report the missing dependency.
3. On the same loopback origin, verify that `GET /api/courses` returns a non-empty list and `GET /api/courses/progress` succeeds. Report the verified `/courses` URL. A `200` from `/courses` only confirms that the page shell is available.

For source development, use `npm run dev`. To test courses there, explicitly supply the intended `DEEPLISTENER_COURSE_PACK` and verify which data directory the server uses. Use an isolated profile for tests that write progress.

## Diagnosis Steps

### 1. Dev Server Won't Start

```bash
# Check if port 3000 is in use
lsof -i :3000
# Kill existing process if needed
kill $(lsof -t -i :3000)

# Check Node.js version (requires 18+)
node --version

# Reinstall dependencies
rm -rf node_modules && npm install

# Try starting again
npm run dev
```

### 2. Build Fails

```bash
# Run lint first to isolate
npm run lint

# Run the project build (NOT raw next build)
npm run build

# Check for Prisma issues
npx prisma generate
npx prisma migrate dev
```

### 3. Prisma Issues

```bash
# After schema changes, MUST restart dev server
# Check database exists
ls -la prisma/dev.db

# Reapply migrations
npx prisma migrate dev

# Visual check
npx prisma studio
```

### 4. Test Failures

```bash
# Run all tests
npm run test:ci

# Run specific test file
node --import tsx --test src/path/to/file.test.ts

# Check test dependencies
npm ls
```

### 5. Proxy/Network Issues

- If OpenAI/Google transcription fails: check `HTTPS_PROXY` in `.env`
- Deepgram usually works without proxy
- Check proxy is running: `curl -x http://127.0.0.1:7890 https://api.openai.com`

### 6. Audio Export Issues

- Requires `ffmpeg` on PATH: `which ffmpeg`
- If missing: `brew install ffmpeg` (macOS) or `apt install ffmpeg` (Linux)

## Common Gotchas

- Prisma client won't hot-reload after schema changes — restart dev server
- `.worktrees/**/.next` is generated output, not source
- `npm run lint` may scan worktree build output — exclude if needed
- zsh paths with brackets need quoting: `node --import tsx --test "src/app/practice/[id]/page.tsx"`
