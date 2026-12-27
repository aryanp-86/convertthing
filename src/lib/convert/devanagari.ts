const C = "[\u0915-\u0939\u0958-\u095F\u0978-\u097F]";
const NUKTA = "\u093C";
const VIRAMA = "\u094D";
const I = "\u093F";
const REPH = "\u0930\u094D";
const CLUSTER = `${C}${NUKTA}?(?:${VIRAMA}${C}${NUKTA}?)*`;
const MATRA = "[\u093E-\u094C\u0962\u0963]";

const COMBINING = /[ \t]+(?=[\u0900-\u0903\u093A-\u093C\u093E-\u094F\u0951-\u0957\u0962\u0963])/g;
const CONSONANT = new RegExp(`^${C}$`);
const MATRA_BEFORE = new RegExp(`${I}(${CLUSTER})`, "g");
const REPH_AFTER = new RegExp(`(${CLUSTER}(?:${MATRA})*)${REPH}(?!\u200D)`, "g");
const LOST = /[\u0000\uFFFD]/;
const LOST_ALL = /[\u0000\uFFFD]/g;

const isCons = (ch: string | undefined) => !!ch && CONSONANT.test(ch);

export function isVisualOrder(text: string): boolean {
  let total = 0;
  let bad = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== I) continue;
    total++;
    const prev = text[i - 1] === NUKTA ? text[i - 2] : text[i - 1];
    if (!isCons(prev)) bad++;
  }
  return bad >= 1 && bad / total >= 0.25;
}

export function toLogical(text: string): string {
  return text.replace(MATRA_BEFORE, `$1${I}`).replace(REPH_AFTER, `${REPH}$1`);
}

export function cleanPageText(raw: string): { text: string; lost: boolean } {
  const lost = LOST.test(raw);
  let text = raw.replace(LOST_ALL, "").normalize("NFC");
  if (isVisualOrder(text)) text = toLogical(text);
  return { text: text.replace(COMBINING, ""), lost };
}
