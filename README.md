# ConvertThing

A file converter that runs in your browser. You hand a file to Gon at the front desk, pick a format, and get the converted file back. Nothing is uploaded. Every conversion runs on your device.

## What it converts

| Type | Source formats | Target formats |
| --- | --- | --- |
| Images | png, jpg, webp, avif, gif, bmp, tiff, ico, heic, jxl, svg | png, jpg, webp, avif, gif, bmp, tiff, ico, pdf |
| Video | mp4, mov, mkv, webm | mp4, webm, mov, mkv, gif, mp3 |
| Audio | mp3, wav, ogg, flac, aac, m4a | mp3, wav, ogg, flac, aac, m4a |

You can convert several files at once. Multiple results download as a zip.

Documents, spreadsheets, slides, archives, and ebooks are recognized but not converted yet.

## How it works

- Image conversion uses the ImageMagick WebAssembly build from `@imagemagick/magick-wasm`.
- Video and audio conversion uses `mediabunny` with its AAC, FLAC, and MP3 encoders.
- Conversions run in web workers, with a queue, a timeout, and crash recovery in `src/lib/convert/`.
- The file type is read from the file's magic bytes, not its extension.
- Zip packaging uses `fflate`.
- The app sets a strict Content Security Policy and other security headers in `next.config.ts`.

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

Before the first end-to-end run, install the browser:

```bash
pnpm exec playwright install chromium
```

## Project layout

- `src/app/` holds the page, layout, and styles.
- `src/components/` holds the office scene, the front desk, and the format picker.
- `src/lib/formats.ts` maps file extensions to file kinds and target formats.
- `src/lib/convert/` holds the conversion code: sniffing, workers, engines, and download packaging.
- `e2e/` holds the Playwright tests and their sample files.

## License

[MIT](LICENSE). You can use, copy, modify, and distribute this code, but you must keep the copyright notice and the license text in every copy. In practice, that means crediting Aryan Pokharkar.
