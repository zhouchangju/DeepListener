# Calm Slate verification, 2026-12-26

## Scope and evidence

The library and course catalog use the same heading font, weight, size and left edge. The main buttons in the library, catalog and planner have matching computed background, radius and transition duration. A temporary primary color, 16px radius and 320ms transition changed the two desktop routes together. Pocket inherited the new text color and 14px control radius. The development gallery applied and reverted its own scoped preview.

- `npm run design:check` passed. The initial theme check detected feature palettes and hardcoded status colors. The test runs as part of test:ci.
- `npm run verify` passed, including ESLint, 598 passing tests without skips, Next.js standalone build and Pocket build. Node reported its experimental SQLite warning.
- `npm run design:visual` and `npm run design:visual -- --production` passed using Chrome. Run them again to regenerate the local screenshots in `.tmp/design-visual/`. Development serves the gallery. The standalone server returns HTTP 404 for it.
- `git diff --check` passed. The design links in AGENTS.md and the documentation index resolve.

## Browser checks

The run exercised all desktop routes, including practice with a built-in demo track. It opened the plan editor, inspected lesson modes, switched lessons, opened and closed the tutor and exchange dialogs, and retried a failed note save. It checked focus restoration in the gallery and reduced motion in the mobile viewport. Navigation was checked at widths of 320, 375 and 768 CSS pixels.

Pocket imported a synthetic text pack in a clean web profile. The test verified system dark appearance and token propagation in reading mode. The Pocket build includes sRGB fallbacks for WebViews that lack OKLCH support.

## Limits and safety

The browser checks use computed styles, geometry, behavior and screenshots. They do not perform pixel-level diffs. No native Android device, signed application, real tutor model, credentials, remote sync or personal course material was used. The test mocked model discovery and Symphony state and disabled service workers. No deployment or git commit was performed. Independent model review was unavailable because the local dispatch configuration reported mixed mode.
