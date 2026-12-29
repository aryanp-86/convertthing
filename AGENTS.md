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

The shell finds Volta first, and Volta has no pnpm. Prefix commands with `PATH=$HOME/.nvm/versions/node/v22.23.1/bin:/usr/local/bin:$PATH`. That PATH resolves pnpm 10.34.10, installed globally into that nvm Node with `npm install -g pnpm@10.34.10` and pinned by `packageManager` in `package.json`. Homebrew's older pnpm in `/usr/local/bin` comes later on the PATH.

- `pnpm dev` (the local preview runs on port 3490: `pnpm dev --port 3490`)
  The user runs their own dev server on port 3490. Never kill, restart or start it, and never kill processes by name pattern (`pkill -f next` kills it). Stop only processes you started, by PID.
- `pnpm test` (Vitest, `src/**/*.test.ts`; conversion tests run the real ImageMagick WASM build in Node)
- `pnpm test:e2e` (Playwright, `e2e/*.spec.ts`; builds and serves the app on port 3491, first run needs `pnpm exec playwright install chromium firefox webkit`; the document spec also runs in Firefox and WebKit, and WebKit goes through the HTTPS proxy `e2e/https-proxy.mjs` on port 3492)
- `pnpm lint`
- `pnpm exec tsc --noEmit`
- `pnpm build`

Playwright starts both e2e servers through `e2e/exit-with-parent.mjs`. When Playwright exits, even from `kill -9`, the script reads end of file on stdin and sends SIGTERM to its process group. The servers are never reused, so a process left on port 3491 or 3492 makes the run fail with "is already used".

New dependency versions must be at least 7 days old. `pnpm-workspace.yaml` sets `minimumReleaseAge: 10080` (minutes) for every package, including transitive ones, and excludes only `sheetthing`, which is our own package. It also lists `core-js` under `allowBuilds` as `false`, so its install script stays off. Don't loosen these settings to get past an install failure. A failure means a version is too new, so wait or pick an older one. `pnpm install --frozen-lockfile` is not affected by the age check.

Husky hooks live in `.husky/`. `pre-commit` runs `pnpm test`. `pre-push` runs `pnpm test:e2e` only when the push updates `main` on the remote. Both prepend the nvm Node path to PATH so they can find pnpm.

## Image conversion

Conversion runs in the browser. `src/lib/convert/` holds the magic-byte sniffer, the pure `convertImage` function over `@imagemagick/magick-wasm`, the module worker, the main-thread engine (queue, timeout, crash recovery) and the download packaging (fflate zip). Dependency versions are pinned exactly. The jpg, webp and avif quality comes from the footer dropdown, the defaults live in `quality.ts`, and the choice is saved per format in localStorage under `quality`. For a single image file under 25 MB that is not already a jpg and targets jpg, `jpg-sizes.ts` encodes each preset quality in the background and shows the size in the dropdown, and Convert reuses the cached encode for the chosen quality. When a run finishes with no failures, the browser downloads the result on its own, and the button then reads "Downloaded" with a check and stays disabled for 3 seconds before it goes back to "Download" or "Download zip". A run with any failure waits for a click on Download.

## Document conversion

Documents use the same pattern. `document-read.ts`, `docx-read.ts` and `pdf-text.ts` turn pdf, docx, txt, md and html into a shared `Doc` model, and `document-write.ts`, `docx-write.ts` and `pdf-write.ts` write it back out. `document.worker.ts` loads each of those on demand, and `document-engine.ts` is its main-thread queue. pdf.js runs the legacy build with a fake worker inside our worker. `scripts/copy-vendor.mjs` copies the pdf.js assets and Roboto into the git-ignored `public/vendor/` before `dev` and `build`. Hindi text from PDFs goes through `devanagari.ts`.

## Spreadsheet conversion

Spreadsheets use the same pattern, on top of the `sheetthing` package. It comes from npm, pinned to an exact version, and its source is github.com/aryanp-86/sheetthing. To test unreleased sheetthing changes, temporarily depend on `file:../sheetthing` (Turbopack can't follow a `link:` symlink outside the project root), rebuild sheetthing and run `pnpm install` to refresh the copy, and revert before committing. `spreadsheet-plan.ts` has the formats, targets and limits. `spreadsheet-convert.ts` is pure: it reads xlsx and ods through sheetthing, skips hidden and empty sheets for csv, json, yaml and the document targets, builds a `Doc` for pdf, html and docx, types CSV cells for csv to xlsx and ods, and maps `SheetError` to `ConvertError`. `spreadsheet.worker.ts` runs it and loads the pdf and docx writers on demand. `pdf-fonts.ts` holds the font loading that the document and spreadsheet workers share. `spreadsheet-engine.ts` is the main-thread queue with a 120 s timeout. xlsx and ods input is capped at 100 MB, csv input at 10 MB, and pdf, html and docx output refuses sheets over 5,000 rows or 30 columns. A workbook with several selected sheets becomes a folder of files in the zip. `sniffSpreadsheet` in `sniff.ts` detects xlsx (and encrypted or xlsb files by their container) and ods by its mimetype entry.

## Analytics

posthog-js is set up in `src/instrumentation-client.ts`. The gate and the `track` and `log` helpers are in `src/lib/analytics.ts`. It runs in production builds only, and only when `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` is set.
