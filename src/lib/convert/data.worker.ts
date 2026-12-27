import { convertData } from "./data-convert";
import { DATA_MIME } from "./data-plan";
import { ConvertError, DATA_ENGINE_CRASH_MESSAGE, type DataWorkerRequest, type DataWorkerResponse } from "./protocol";

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<DataWorkerRequest>) => void) | null;
  postMessage(message: DataWorkerResponse, transfer?: Transferable[]): void;
};

const decode = (bytes: Uint8Array): string => {
  const start = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(start));
  } catch {
    throw new ConvertError("unreadable", "Not a readable data file");
  }
};

scope.onmessage = (event) => {
  const message = event.data;
  if (message?.type !== "convert") return;
  const { id, from, to } = message;
  try {
    const bytes = new TextEncoder().encode(convertData(decode(new Uint8Array(message.bytes)), from, to));
    const buffer = bytes.buffer as ArrayBuffer;
    scope.postMessage({ type: "done", id, bytes: buffer, mime: DATA_MIME[to] }, [buffer]);
  } catch (error) {
    if (error instanceof ConvertError) scope.postMessage({ type: "error", id, code: error.code, message: error.message });
    else scope.postMessage({ type: "error", id, code: "failed", message: DATA_ENGINE_CRASH_MESSAGE, fatal: true });
  }
};
