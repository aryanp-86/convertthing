declare module "pdfjs-dist/legacy/build/pdf.worker.mjs";
declare module "imagetracerjs" {
  const ImageTracer: {
    imagedataToSVG(imageData: { width: number; height: number; data: ArrayLike<number> }, options?: Record<string, unknown>): string;
  };
  export default ImageTracer;
}
declare module "pdfmake/build/pdfmake" {
  const pdfMake: {
    addVirtualFileSystem(vfs: Record<string, { data: Uint8Array }>): void;
    setFonts(fonts: Record<string, Record<string, string>>): void;
    setUrlAccessPolicy?(policy: () => boolean): void;
    createPdf(definition: object): { getBuffer(): Promise<Uint8Array> };
  };
  export default pdfMake;
}
