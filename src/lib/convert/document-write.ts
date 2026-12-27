import { bytesToBase64, padded, plainText, SAFE_HREF, type Block, type Doc, type Inline } from "./document-model";

export function writeText(doc: Doc): string {
  const render = (blocks: Block[], indent: string): string[] => {
    const out: string[] = [];
    for (const b of blocks) {
      if (b.type === "heading" || b.type === "paragraph") out.push(plainText(b.inlines));
      else if (b.type === "list") {
        const lines = b.items.map((item, n) => {
          const marker = b.ordered ? `${n + 1}. ` : "- ";
          const [first = "", ...rest] = render(item, "").join("\n").split("\n");
          return [marker + first, ...rest.map((l) => (l ? "  " + l : l))].join("\n");
        });
        out.push(lines.join("\n"));
      } else if (b.type === "table") out.push(b.rows.map((r) => r.map(plainText).join("\t")).join("\n"));
      else if (b.type === "code") out.push(b.text);
      else if (b.type === "quote") out.push(render(b.blocks, "").join("\n\n").split("\n").map((l) => (l ? "> " + l : ">")).join("\n"));
      else if (b.type === "rule") out.push("---");
    }
    return out.map((s) => indent + s);
  };
  const text = render(doc.blocks, "").join("\n\n");
  return text ? text + "\n" : "";
}

const escapeInline = (s: string) => s.replace(/[\\*_`[\]<>]/g, "\\$&");
const escapeLineStart = (line: string) => line.replace(/^(\s*)(#|[-+]|\d+(?=\.))/, (_m, space, mark) => (/^\d/.test(mark) ? `${space}${mark}\\` : `${space}\\${mark}`));

function mdInline(inlines: Inline[], pipes = false): string {
  let out = "";
  for (const part of inlines) {
    if (part.text === "\n") {
      out += pipes ? " " : "\\\n";
      continue;
    }
    const flat = pipes ? part.text.replace(/\n/g, " ") : part.text;
    const lines = flat.split("\n").map((line) => {
      const lead = /^\s*/.exec(line)![0];
      const trail = /\s*$/.exec(line.slice(lead.length))![0];
      const core = line.slice(lead.length, line.length - trail.length);
      if (!core) return line;
      let body: string;
      if (part.code) {
        const longest = Math.max(0, ...(core.match(/`+/g) ?? []).map((r) => r.length));
        const fence = "`".repeat(longest + 1);
        body = `${fence}${longest ? " " : ""}${core}${longest ? " " : ""}${fence}`;
      } else {
        body = escapeInline(core);
        if (pipes) body = body.replace(/\|/g, "\\|");
        if (part.bold && part.italic) body = `***${body}***`;
        else if (part.bold) body = `**${body}**`;
        else if (part.italic) body = `*${body}*`;
      }
      if (part.href && SAFE_HREF.test(part.href)) body = `[${body}](${part.href.replace(/[() ]/g, (c) => encodeURIComponent(c))})`;
      return lead + body + trail;
    });
    out += lines.join("\\\n");
  }
  return out.split("\n").map(escapeLineStart).join("\n");
}

export function writeMarkdown(doc: Doc): string {
  const render = (blocks: Block[]): string[] => {
    const out: string[] = [];
    for (const b of blocks) {
      if (b.type === "heading") out.push(`${"#".repeat(b.level)} ${mdInline(b.inlines).replace(/\\\n/g, " ")}`);
      else if (b.type === "paragraph") out.push(mdInline(b.inlines));
      else if (b.type === "list") {
        out.push(
          b.items
            .map((item, n) => {
              const marker = b.ordered ? `${n + 1}. ` : "- ";
              const pad = " ".repeat(marker.length);
              let text = "";
              item.forEach((child, i) => {
                const chunk = render([child]).join("");
                if (i) text += child.type === "list" ? "\n" : "\n\n";
                text += chunk;
              });
              const [first = "", ...rest] = text.split("\n");
              return [marker + first, ...rest.map((l) => (l ? pad + l : l))].join("\n");
            })
            .join("\n"),
        );
      } else if (b.type === "table") {
        const table = padded(b.rows);
        if (!table.length || !table[0].length) continue;
        const line = (r: Inline[][]) => `| ${r.map((c) => mdInline(c, true)).join(" | ")} |`;
        out.push([line(table[0]), `| ${table[0].map(() => "---").join(" | ")} |`, ...table.slice(1).map(line)].join("\n"));
      } else if (b.type === "code") {
        const longest = Math.max(2, ...(b.text.match(/`+/g) ?? []).map((r) => r.length));
        const fence = "`".repeat(longest + 1);
        out.push(`${fence}\n${b.text}\n${fence}`);
      } else if (b.type === "quote") out.push(render(b.blocks).join("\n\n").split("\n").map((l) => (l ? "> " + l : ">")).join("\n"));
      else if (b.type === "rule") out.push("---");
    }
    return out;
  };
  const text = render(doc.blocks).join("\n\n");
  return text ? text + "\n" : "";
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function htmlInline(inlines: Inline[]): string {
  return inlines
    .map((part) => {
      let html = escapeHtml(part.text).replace(/\n/g, "<br>");
      if (part.code) html = `<code>${html}</code>`;
      if (part.bold) html = `<strong>${html}</strong>`;
      if (part.italic) html = `<em>${html}</em>`;
      if (part.href && SAFE_HREF.test(part.href)) html = `<a href="${escapeHtml(part.href)}">${html}</a>`;
      return html;
    })
    .join("");
}

const HTML_STYLE =
  "body{font-family:system-ui,sans-serif;line-height:1.55;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#222}table{border-collapse:collapse}td,th{border:1px solid #bbb;padding:.3rem .6rem}pre{background:#f3f3f3;padding:.75rem;overflow:auto}blockquote{margin-left:0;padding-left:1rem;border-left:3px solid #ccc;color:#555}img{max-width:100%;height:auto}";

export function writeHtml(doc: Doc, title: string): string {
  const render = (blocks: Block[]): string =>
    blocks
      .map((b) => {
        if (b.type === "heading") return `<h${b.level}>${htmlInline(b.inlines)}</h${b.level}>`;
        if (b.type === "paragraph") return `<p>${htmlInline(b.inlines)}</p>`;
        if (b.type === "list") {
          const tag = b.ordered ? "ol" : "ul";
          return `<${tag}>${b.items.map((item) => `<li>${render(item)}</li>`).join("")}</${tag}>`;
        }
        if (b.type === "table") return `<table>${padded(b.rows).map((r) => `<tr>${r.map((c) => `<td>${htmlInline(c)}</td>`).join("")}</tr>`).join("")}</table>`;
        if (b.type === "code") return `<pre><code>${escapeHtml(b.text)}</code></pre>`;
        if (b.type === "quote") return `<blockquote>${render(b.blocks)}</blockquote>`;
        if (b.type === "image") return `<img src="data:${b.mime};base64,${bytesToBase64(b.data)}" width="${b.width}" height="${b.height}" alt="${escapeHtml(b.alt ?? "")}">`;
        if (b.type === "rule") return "<hr>";
        return '<div style="break-after:page"></div>';
      })
      .join("\n");
  return `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">\n<title>${escapeHtml(title)}</title>\n<style>${HTML_STYLE}</style>\n</head>\n<body>\n${render(doc.blocks)}\n</body>\n</html>\n`;
}
