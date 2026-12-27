import { readFileSync, writeFileSync } from "node:fs";
import { zipSync } from "fflate";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BorderStyle, Document, ExternalHyperlink, HeadingLevel, ImageRun, LevelFormat, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import { ImageMagick, initializeImageMagick, MagickFormat } from "@imagemagick/magick-wasm";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "../..");
const out = (name) => path.join(here, name);
const png = readFileSync(out("sample.png"));

const border = { style: BorderStyle.SINGLE, size: 4, color: "999999" };
const list = (reference, items) => items.map((text) => new Paragraph({ numbering: { reference, level: 0 }, children: [new TextRun(text)] }));
const docx = new Document({
  numbering: {
    config: [
      { reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "\u2022", alignment: "left" }] },
      { reference: "numbers", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: "left" }] },
    ],
  },
  sections: [
    {
      children: [
        new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Sample document")] }),
        new Paragraph({
          children: [
            new TextRun("A paragraph with "),
            new TextRun({ text: "bold", bold: true }),
            new TextRun(" and "),
            new TextRun({ text: "italic", italics: true }),
            new TextRun(" words and a "),
            new ExternalHyperlink({ link: "https://example.com", children: [new TextRun("link")] }),
            new TextRun("."),
          ],
        }),
        ...list("bullets", ["Apples", "Oranges", "Pears"]),
        ...list("numbers", ["First", "Second"]),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border },
          rows: [["A1", "B1"], ["A2", "B2"]].map((r) => new TableRow({ children: r.map((t) => new TableCell({ children: [new Paragraph(t)] })) })),
        }),
        new Paragraph({ children: [new ImageRun({ type: "png", data: png, transformation: { width: 40, height: 24 } })] }),
        new Paragraph({ children: [new TextRun("हिन्दी में क्षमा, त्रिकोण, ज्ञान, श्रम")] }),
      ],
    },
  ],
});
const docxBytes = await Packer.toBuffer(docx);
writeFileSync(out("sample.docx"), docxBytes);
writeFileSync(out("broken.docx"), docxBytes.subarray(0, 2000));

const pdfmake = require("pdfmake");
pdfmake.setLocalAccessPolicy?.(() => true);
pdfmake.setUrlAccessPolicy?.(() => false);
const roboto = (f) => path.join(root, "node_modules/pdfmake/fonts/Roboto", f);
const fonts = { Roboto: { normal: roboto("Roboto-Regular.ttf"), bold: roboto("Roboto-Medium.ttf"), italics: roboto("Roboto-Italic.ttf"), bolditalics: roboto("Roboto-MediumItalic.ttf") } };
const build = async (definition) => {
  pdfmake.setFonts(fonts);
  return Buffer.from(await pdfmake.createPdf({ defaultStyle: { font: "Roboto", fontSize: 11 }, ...definition }).getBuffer());
};
writeFileSync(
  out("sample.pdf"),
  await build({
    content: [
      { text: "Sample document", fontSize: 22, bold: true, margin: [0, 0, 0, 10] },
      { text: "This is the first page of a three page PDF with some body text." },
      { text: "Page 2 has one paragraph of text.", pageBreak: "before" },
      { text: "Page 3 has one paragraph of text.", pageBreak: "before" },
    ],
  }),
);
writeFileSync(out("encrypted.pdf"), await build({ userPassword: "secret", content: [{ text: "Secret text" }] }));

await initializeImageMagick(readFileSync(require.resolve("@imagemagick/magick-wasm/magick.wasm")));
writeFileSync(out("scanned.pdf"), ImageMagick.read(png, (image) => image.write(MagickFormat.Pdf, (d) => d.slice())));

writeFileSync(out("sample.md"), `# Sample markdown

A paragraph with **bold**, *italic* and a [link](https://example.com).

- Apples
- Oranges
- Pears

| Fruit | Count |
| --- | --- |
| Apple | 3 |
| Pear | 5 |
`);
writeFileSync(
  out("sample.html"),
  `<!doctype html>
<html><head><title>Sample</title><style>body{color:red}</style></head>
<body>
<h1>Sample html</h1>
<p>A paragraph with <strong>bold</strong> and <em>italic</em> words and a <a href="https://example.com">link</a>.</p>
<ul><li>Apples</li><li>Oranges</li></ul>
<table><tr><td>A1</td><td>B1</td></tr><tr><td>A2</td><td>B2</td></tr></table>
<script>alert(1)</script>
<img src="https://example.com/x.png">
</body></html>
`,
);
const enc = (text) => new TextEncoder().encode(text);
writeFileSync(
  out("sheet.xlsx"),
  zipSync({
    "[Content_Types].xml": enc('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
    "xl/workbook.xml": enc('<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"/>'),
  }),
);
console.log("documents written");
