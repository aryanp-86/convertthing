# ConvertThing

A file converter that runs in your browser. You hand a file to Gon at the front desk, pick a format, and get the converted file back. Nothing is uploaded. Every conversion runs on your device.

## What it converts

| Type | Source formats | Target formats |
| --- | --- | --- |
| Images | png, jpg, webp, avif, gif, bmp, tiff, ico, heic, jxl, svg | png, jpg, webp, avif, gif, bmp, tiff, ico, svg (traced), svg (embedded), pdf |
| Video | mp4, mov, mkv, webm | mp4, webm, mov, mkv, gif, mp3 |
| Audio | mp3, wav, ogg, flac, aac, m4a | mp3, wav, ogg, flac, aac, m4a |
| Documents | pdf, docx, txt, md, html | pdf, docx, html, md, txt, png, jpg, webp |
| Data | json, yaml, csv | json, yaml, csv |

You can convert several files at once. Multiple results download as a zip.

Spreadsheets, slides, archives, ebooks, XML, TOML, TSV, ODT, RTF, and old .doc files are recognized but not converted yet.

## How it works

- Image conversion uses the ImageMagick WebAssembly build from `@imagemagick/magick-wasm`.
- Video and audio conversion uses `mediabunny` with its AAC, FLAC, and MP3 encoders.
- PDF reading uses the pdf.js legacy build.
- DOCX reading uses mammoth.
- PDF output uses pdfmake with Roboto and Noto Sans Devanagari.
- DOCX output uses `docx`.
- Markdown uses marked, and HTML parsing uses htmlparser2.
- Data files use `yaml` and papaparse. SVG tracing uses imagetracerjs on pixels decoded by ImageMagick.
- `scripts/copy-vendor.mjs` copies the pdf.js assets and Roboto into `public/vendor/` before `dev` and `build`.
- Conversions run in web workers, with a queue, a timeout, and crash recovery in `src/lib/convert/`.
- The file type is read from the file's magic bytes, not its extension.
- Zip packaging uses `fflate`.
- The app sets a strict Content Security Policy and other security headers in `next.config.ts`.

## Limits

- DOCX to PDF rebuilds the content, so headers, footers, columns, exact fonts, and page layout are lost.
- PDF to DOCX, TXT, MD, or HTML keeps the text only.
- Scanned PDFs have no text, and there is no OCR.
- PDF to images converts the first 200 pages.
- Data files over 10 MB are refused.
- JSON and YAML to CSV needs a list of flat records. Nested values, a single object, or an empty list fail with a message.
- CSV to JSON or YAML keeps every cell as a string, and the first row is the header.
- JSON numbers beyond 15 digits lose precision, because JSON is read as JavaScript numbers.
- Traced SVG uses 24 colors and a 1024 pixel working size, so it suits logos and icons and not photos. Embedded SVG wraps the first frame in an SVG file and is not vector output.
- Copying Hindi text out of a PDF this app made gives letters in the wrong order.
- Hindi text read from PDFs made by Chrome loses some characters, and the app says so.

## Analytics

Production builds that have a PostHog project token send usage events, conversion logs (format, size, duration, error), session replays and console output to PostHog. Events and logs never include file names, and file contents are never sent. Session replays hide the file rows and the status line, so file names are not recorded. Uncaught errors go to PostHog error tracking. Builds without a token, and all dev builds, send nothing.

When a conversion fails, Gon shows the PostHog session ID as a trace ID, in a toast on small screens. The ID finds the replay, events and logs for that session in PostHog.

Set `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` to turn it on. `NEXT_PUBLIC_POSTHOG_HOST` defaults to `https://us.i.posthog.com`. `.env.example` lists both variables.

## Fonts

Noto Sans Devanagari is under the SIL Open Font License. The license is at `public/fonts/noto-sans-devanagari/OFL.txt`. Roboto ships with pdfmake.

## Tech stack

Next.js 16, React 19, Tailwind CSS 4, TypeScript. Tests use Vitest and Playwright.

## Getting started

You need Node.js and pnpm 9.

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Starts the development server. |
| `pnpm build` | Builds the app for production. |
| `pnpm start` | Serves the production build. |
| `pnpm lint` | Runs ESLint. |
| `pnpm exec tsc --noEmit` | Type-checks the project. |
| `pnpm test` | Runs the Vitest unit tests. The conversion tests run the real ImageMagick WebAssembly build in Node. |
| `pnpm test:e2e` | Runs the Playwright tests. It builds and serves the app on port 3491. |

Before the first end-to-end run, install the browsers:

```bash
pnpm exec playwright install chromium firefox webkit
```

Chromium runs every end-to-end spec. The document spec also runs in Firefox and WebKit. WebKit reaches the app through a local HTTPS proxy, `e2e/https-proxy.mjs`, because the Content Security Policy makes WebKit upgrade plain localhost requests to HTTPS.

## Project layout

- `src/app/` holds the page, layout, and styles.
- `src/components/` holds the office scene, the front desk, and the format picker.
- `src/lib/formats.ts` maps file extensions to file kinds and target formats.
- `src/lib/convert/` holds the conversion code: sniffing, workers, engines, and download packaging.
- `e2e/` holds the Playwright tests and their sample files.

## License

[MIT](LICENSE). You can use, copy, modify, and distribute this code, but you must keep the copyright notice and the license text in every copy. In practice, that means crediting Aryan Pokharkar.
