import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeXlsx } from "sheetthing";

const here = path.dirname(fileURLToPath(import.meta.url));
const save = (name, workbook) => writeFileSync(path.join(here, name), writeXlsx(workbook).bytes);
const sheet = (name, rows, hidden = false) => ({ name, rows, merges: [], hidden });

save("multi.xlsx", {
  sheets: [
    sheet("Sales", [
      ["Item", "Qty", "Price", "Shipped", "Date"],
      ["Chai", 3, 4.5, true, { date: "2026-12-28" }],
      ["=SUM(B2:B3)", 12, 0.3, false, { date: "2026-12-29T14:45:00" }],
      ["+91 98765", -3, { error: "#DIV/0!" }, null, null],
    ]),
    sheet("People", [
      ["Name", "City", "Note"],
      ["राम", "दिल्ली", "-cmd|' /C calc'!A0"],
      ["Asha", "Pune", "@SUM(1)"],
    ]),
    sheet("Secret", [["hidden"], [1]], true),
    sheet("Blank", []),
  ],
});

save("tall.xlsx", { sheets: [sheet("Tall", Array.from({ length: 5001 }, (_, i) => [`row ${i + 1}`, i]))] });
