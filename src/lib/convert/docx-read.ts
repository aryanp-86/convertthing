import mammoth from "mammoth";
import type { Doc } from "./document-model";
import { readHtml } from "./document-read";
import { MAX_DOCX_ENTRIES, MAX_DOCX_UNZIPPED } from "./document-plan";
import { ConvertError } from "./protocol";
import { readZipDirectory } from "./zip";

const UNREADABLE = "Not a readable document";

export async function readDocx(bytes: Uint8Array): Promise<Doc> {
  const entries = readZipDirectory(bytes, bytes.length);
  if (!entries) throw new ConvertError("unreadable", UNREADABLE);
  if (entries.length > MAX_DOCX_ENTRIES || entries.reduce((n, e) => n + e.uncompressed, 0) > MAX_DOCX_UNZIPPED) {
    throw new ConvertError("too_large", "Document is too large to convert");
  }
  try {
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const { value } = await mammoth.convertToHtml(
      { arrayBuffer: buffer, buffer } as never,
      {
        convertImage: mammoth.images.imgElement(async (image) => {
          const type = image.contentType.toLowerCase();
          if (type !== "image/png" && type !== "image/jpeg") return { src: "" };
          return { src: `data:${type};base64,${await image.read("base64")}` };
        }),
      },
    );
    return readHtml(value);
  } catch (e) {
    if (e instanceof ConvertError) throw e;
    throw new ConvertError("unreadable", UNREADABLE);
  }
}
