<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project commands

The shell finds Volta first, and Volta has no pnpm. Prefix commands with `PATH=$HOME/.nvm/versions/node/v22.23.1/bin:/usr/local/bin:$PATH`.

- `pnpm dev` (the local preview runs on port 3490: `pnpm dev --port 3490`)
- `pnpm test` (Vitest, `src/**/*.test.ts`; conversion tests run the real ImageMagick WASM build in Node)
- `pnpm test:e2e` (Playwright, `e2e/*.spec.ts`; builds and serves the app on port 3491, first run needs `pnpm exec playwright install chromium`)
- `pnpm lint`
- `pnpm exec tsc --noEmit`
- `pnpm build`

## Image conversion

Conversion runs in the browser. `src/lib/convert/` holds the magic-byte sniffer, the pure `convertImage` function over `@imagemagick/magick-wasm`, the module worker, the main-thread engine (queue, timeout, crash recovery) and the download packaging (fflate zip). Dependency versions are pinned exactly.
