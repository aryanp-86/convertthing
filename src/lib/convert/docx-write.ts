import {
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType,
  type ParagraphChild,
} from "docx";
import { padded, SAFE_HREF, type Block, type Doc, type Inline } from "./document-model";

const HEADING_LEVELS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];
const MAX_IMAGE_WIDTH = 600;
const CELL_BORDER = { style: BorderStyle.SINGLE, size: 4, color: "999999" };

function docxRuns(inlines: Inline[]): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  for (const part of inlines) {
    const runs = part.text.split("\n").map(
      (line, i) =>
        new TextRun({
          text: line,
          bold: part.bold,
          italics: part.italic,
          font: part.code ? "Courier New" : undefined,
          break: i ? 1 : undefined,
          ...(part.href ? { color: "0563C1", underline: { type: UnderlineType.SINGLE } } : {}),
        }),
    );
    if (part.href && SAFE_HREF.test(part.href)) out.push(new ExternalHyperlink({ link: part.href, children: runs }));
    else out.push(...runs);
  }
  return out;
}

export async function writeDocx(doc: Doc): Promise<Uint8Array> {
  const levelsFor = (ordered: boolean) =>
    Array.from({ length: 9 }, (_, level) => ({
      level,
      format: ordered ? LevelFormat.DECIMAL : LevelFormat.BULLET,
      text: ordered ? `%${level + 1}.` : "\u2022",
      alignment: "left" as const,
      style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
    }));
  const configs = [{ reference: "bullets", levels: levelsFor(false) }];
  let orderedCount = 0;

  const paragraph = (inlines: Inline[], options: ConstructorParameters<typeof Paragraph>[0] = {}) =>
    new Paragraph({ children: docxRuns(inlines), spacing: { after: 120 }, ...(options as object) });

  const convertList = (list: Extract<Block, { type: "list" }>, level: number): (Paragraph | Table)[] => {
    const reference = list.ordered ? `ordered-${++orderedCount}` : "bullets";
    if (list.ordered) configs.push({ reference, levels: levelsFor(true) });
    const out: (Paragraph | Table)[] = [];
    for (const item of list.items) {
      item.forEach((child, i) => {
        if (i === 0 && child.type !== "paragraph" && child.type !== "heading") out.push(new Paragraph({ numbering: { reference, level }, children: [] }));
        if (child.type === "list") out.push(...convertList(child, level + 1));
        else if (i === 0 && (child.type === "paragraph" || child.type === "heading")) out.push(paragraph(child.inlines, { numbering: { reference, level } }));
        else out.push(...convert([child], 720 * (level + 1)));
      });
    }
    return out;
  };

  const convert = (blocks: Block[], indent: number): (Paragraph | Table)[] => {
    const out: (Paragraph | Table)[] = [];
    for (const b of blocks) {
      if (b.type === "heading") out.push(new Paragraph({ heading: HEADING_LEVELS[b.level - 1], children: docxRuns(b.inlines) }));
      else if (b.type === "paragraph") out.push(paragraph(b.inlines, indent ? { indent: { left: indent } } : {}));
      else if (b.type === "list") out.push(...convertList(b, 0));
      else if (b.type === "table") {
        out.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: { top: CELL_BORDER, bottom: CELL_BORDER, left: CELL_BORDER, right: CELL_BORDER, insideHorizontal: CELL_BORDER, insideVertical: CELL_BORDER },
            rows: padded(b.rows).map((r) => new TableRow({ children: r.map((cell) => new TableCell({ children: [paragraph(cell)] })) })),
          }),
        );
      } else if (b.type === "code") {
        out.push(
          new Paragraph({
            shading: { fill: "F2F2F2" },
            indent: indent ? { left: indent } : undefined,
            children: b.text.split("\n").map((line, i) => new TextRun({ text: line, font: "Courier New", size: 18, break: i ? 1 : undefined })),
          }),
        );
      } else if (b.type === "quote") out.push(...convert(b.blocks, indent + 720));
      else if (b.type === "image") {
        const width = Math.min(b.width, MAX_IMAGE_WIDTH);
        out.push(
          new Paragraph({
            children: [
              new ImageRun({
                type: b.mime === "image/png" ? "png" : "jpg",
                data: b.data,
                transformation: { width, height: Math.max(1, Math.round((b.height * width) / b.width)) },
                ...(b.alt ? { altText: { name: "image", description: b.alt, title: b.alt } } : {}),
              }),
            ],
          }),
        );
      } else if (b.type === "rule") out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "999999", space: 1 } } }));
      else out.push(new Paragraph({ children: [new PageBreak()] }));
    }
    return out;
  };

  const children = convert(doc.blocks, 0);
  const document = new Document({ numbering: { config: configs }, sections: [{ children: children.length ? children : [new Paragraph({})] }] });
  return new Uint8Array(await Packer.toArrayBuffer(document));
}
