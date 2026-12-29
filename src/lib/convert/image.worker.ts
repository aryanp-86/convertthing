import { initializeImageMagick } from "@imagemagick/magick-wasm";
import { applyLimits, convertImage, framesToGif } from "./core";
import { retryable } from "./once";
import { configurationWithPolicy } from "./policy";
import { ConvertError, ENGINE_CRASH_MESSAGE, ENGINE_LOAD_MESSAGE, type WorkerRequest, type WorkerResponse } from "./protocol";

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
};

async function loadWasm(): Promise<WebAssembly.Module | Uint8Array> {
  const url = new URL("@imagemagick/magick-wasm/magick.wasm", import.meta.url).href;
  try {
    return await WebAssembly.compileStreaming(fetch(url));
  } catch {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Couldn't load the image engine (${response.status})`);
    return new Uint8Array(await response.arrayBuffer());
  }
}

const init = retryable(async () => {
  await initializeImageMagick(await loadWasm(), configurationWithPolicy());
  applyLimits();
  scope.postMessage({ type: "ready" });
});

scope.onmessage = async (event) => {
  const message = event.data;
  if (message.type === "init") {
    await init().catch(() => undefined);
    return;
  }
  const { id } = message;
  try {
    await init();
  } catch {
    scope.postMessage({ type: "error", id, code: "failed", message: ENGINE_LOAD_MESSAGE });
    return;
  }
  try {
    const { bytes, mime } =
      message.type === "gif-frames"
        ? framesToGif(message.frames.map((f) => new Uint8Array(f)), message.width, message.height, message.delayCs)
        : (applyLimits(message.lowMemory),
          convertImage(new Uint8Array(message.bytes), message.from, message.to, { maxTotalPixels: message.maxTotalPixels, title: message.title, quality: message.quality }));
    const buffer = bytes.buffer as ArrayBuffer;
    scope.postMessage({ type: "done", id, bytes: buffer, mime }, [buffer]);
  } catch (error) {
    if (error instanceof ConvertError) {
      scope.postMessage({ type: "error", id, code: error.code, message: error.message });
    } else {
      scope.postMessage({ type: "error", id, code: "failed", message: ENGINE_CRASH_MESSAGE, fatal: true });
    }
  }
};
