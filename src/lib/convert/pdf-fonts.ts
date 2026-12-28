import { retryable } from "./once";
import type { PdfFonts } from "./pdf-write";

export type { PdfFonts };

export class LoadError extends Error {}

const bytesOf = async (path: string) => {
  const response = await fetch(path);
  if (!response.ok) throw new LoadError(path);
  return new Uint8Array(await response.arrayBuffer());
};

let fonts: PdfFonts | null = null;
const load = retryable(async () => {
  try {
    const [Regular, Medium, Italic, MediumItalic, devaRegular, devaBold] = await Promise.all([
      bytesOf("/vendor/roboto/Roboto-Regular.ttf"),
      bytesOf("/vendor/roboto/Roboto-Medium.ttf"),
      bytesOf("/vendor/roboto/Roboto-Italic.ttf"),
      bytesOf("/vendor/roboto/Roboto-MediumItalic.ttf"),
      bytesOf("/fonts/noto-sans-devanagari/NotoSansDevanagari-Regular.ttf"),
      bytesOf("/fonts/noto-sans-devanagari/NotoSansDevanagari-Bold.ttf"),
    ]);
    fonts = { roboto: { Regular, Medium, Italic, MediumItalic }, deva: { Regular: devaRegular, Bold: devaBold } };
  } catch {
    throw new LoadError("fonts");
  }
});

export async function loadFonts(): Promise<PdfFonts> {
  await load();
  return fonts!;
}
