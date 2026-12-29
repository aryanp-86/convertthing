type Encode = (quality: number, signal: AbortSignal) => Promise<Blob>;

export class JpgSizes {
  private readonly encode: Encode;
  private readonly onSize: (quality: number, bytes: number) => void;
  private readonly entries = new Map<number, { promise: Promise<Blob>; controller: AbortController }>();
  private readonly onFail?: (quality: number) => void;
  private disposed = false;

  constructor(encode: Encode, onSize: (quality: number, bytes: number) => void, onFail?: (quality: number) => void) {
    this.encode = encode;
    this.onSize = onSize;
    this.onFail = onFail;
  }

  want(qualities: number[]): void {
    if (this.disposed) return;
    for (const quality of qualities) {
      if (this.entries.has(quality)) continue;
      const controller = new AbortController();
      const promise = this.encode(quality, controller.signal);
      this.entries.set(quality, { promise, controller });
      promise.then(
        (blob) => {
          if (this.disposed || this.entries.get(quality)?.promise !== promise) return;
          this.onSize(quality, blob.size);
        },
        () => {
          if (this.entries.get(quality)?.promise !== promise) return;
          this.entries.delete(quality);
          if (!this.disposed && !controller.signal.aborted) this.onFail?.(quality);
        },
      );
    }
  }

  blob(quality: number): Promise<Blob> | undefined {
    return this.entries.get(quality)?.promise;
  }

  cancelExcept(keep: number | null): void {
    for (const [quality, { controller }] of this.entries) if (quality !== keep) controller.abort();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const { controller } of this.entries.values()) controller.abort();
    this.entries.clear();
  }
}
