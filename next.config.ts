import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

export const standaloneBoundaryExcludes = [
  ".env*",
  "dev.db*",
  "*.db*",
  "database/**",
  "var/**",
  "prisma/**/*.db*",
  "settings/**",
  "public/uploads/**",
  "public/videos/**",
  "backups/**",
  "runtime/**",
  ".agents/**",
  ".cursor/**",
  ".docs4agents/**",
  ".gemini/**",
  "docs/**",
  "openspec/**",
  "tests/**",
  "src/**/*.test.*",
  "desktop/**/*.test.*",
  "scripts/**/*.test.*",
  "AGENTS.md",
  "CLAUDE.md",
  "GEMINI.md",
  "README*.md",
  "bugs.md",
  "open-bugs.md",
];

const nextConfig: NextConfig = {
  transpilePackages: ["@deeplistener/design-system", "@deeplistener/coach", "@deeplistener/course-kit", "@deeplistener/reading", "@deeplistener/writing", "@deeplistener/lexicon"],
  experimental: {
    // Next 16.3 persists the production Turbopack filesystem graph by default.
    // Runtime data paths previously polluted that graph, so a warm build could
    // recreate stale unsafe traces even after the source was fixed. Keep dev
    // caching intact while forcing production builds to re-evaluate boundaries.
    turbopackFileSystemCacheForBuild: false,
  },
  // W0 feasibility (AUTH-001): produce a minimal standalone server bundle
  // under `.next/standalone` so the Electron shell can host the Next.js
  // service without the full repository / node_modules. Additive and
  // reversible; `npm run verify` must remain green.
  output: "standalone",
  outputFileTracingIncludes: {
    "/*": ["./node_modules/@prisma/client/runtime/library.js"],
  },
  // Runtime data paths are intentionally dynamic because Desktop resolves
  // them beneath the OS user-data directory. Next's conservative file tracer
  // can otherwise interpret those reads as repository-relative and copy the
  // active database, provider settings, tests, and historical documents into
  // `.next/standalone`. The desktop packager adds frozen migrations and other
  // reviewed read-only assets explicitly after this boundary.
  outputFileTracingExcludes: {
    "/*": standaloneBoundaryExcludes,
    // Instrumentation is a shared bare entry rather than an App Router path,
    // so the route glob above does not match it.
    instrumentation: standaloneBoundaryExcludes,
  },
  // Route stored media through the streaming API instead of Next's static
  // public-folder serving. In production the public file list is scanned once
  // at server startup, so media imported at runtime would 404; beforeFiles
  // rewrites run before that filesystem check, keeping dev and prod identical
  // (and reaching the desktop data root via /api/media).
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/uploads/:path*", destination: "/api/media/uploads/:path*" },
        { source: "/videos/:path*", destination: "/api/media/videos/:path*" },
      ],
    };
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
