// 가이드북 원본(src/lib/guidebook/content.ts)으로 PDF와 쪽 번호 파일을 만들어요. 설치된 Chrome/Edge로 인쇄해요.
// 실행: npm run guidebook
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { GUIDEBOOKS, type GuideBlock, type Guidebook } from "@/lib/guidebook/content";
import { guideContentHash } from "@/lib/guidebook/hash";

const ROOT = process.cwd();
const FONT = pathToFileURL(resolve(ROOT, "src/app/fonts/PretendardVariable.woff2")).href;
const BROWSERS = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
];
const browser = BROWSERS.find((b) => existsSync(b));
if (!browser) {
  console.error("Chrome이나 Edge를 찾지 못했어요.");
  process.exit(1);
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function block(b: GuideBlock): string {
  switch (b.kind) {
    case "p":
      return `<p>${esc(b.text)}</p>`;
    case "steps":
      return `<ol>${b.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ol>`;
    case "list":
      return `<ul>${b.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
    case "note":
      return `<div class="note"><b>${esc(b.label)}</b>${esc(b.text)}</div>`;
    case "table":
      return `<table><thead><tr>${b.head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${b.rows
        .map((r) => `<tr>${r.map((c, i) => (i === 0 ? `<td class="first">${esc(c)}</td>` : `<td>${esc(c)}</td>`)).join("")}</tr>`)
        .join("")}</tbody></table>`;
  }
}

function html(g: Guidebook, lang: string, pages: Record<string, number>) {
  let n = 0;
  const toc = g.parts
    .map(
      (p) =>
        `<h3>${esc(p.title)}</h3>` +
        p.sections
          .map((s) => {
            n += 1;
            return `<a href="#${s.id}"><span>${n}. ${esc(s.title)}</span><i></i><span>${pages[s.id] ?? ""}</span></a>`;
          })
          .join("")
    )
    .join("");
  n = 0;
  const body = g.parts
    .map((p) => {
      const sections = p.sections
        .map((s) => {
          n += 1;
          return `<section id="${s.id}"><h2>${n}. ${esc(s.title)}</h2>${s.summary ? `<p class="summary">${esc(s.summary)}</p>` : ""}${s.blocks.map(block).join("")}</section>`;
        })
        .join("");
      return `<div class="part"><header><h1>${esc(p.title)}</h1><p>${esc(p.description)}</p></header>${sections}</div>`;
    })
    .join("");

  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(g.title)}</title><style>
@font-face { font-family: Pretendard; src: url("${FONT}") format("woff2"); font-weight: 100 900; }
@page { size: A4; margin: 20mm 18mm 18mm; @bottom-left { content: "${g.footer}"; font: 8.5pt Pretendard; color: #71717a; } @bottom-right { content: counter(page); font: 9pt Pretendard; color: #71717a; } }
@page :first { margin: 0; @bottom-left { content: none; } @bottom-right { content: none; } }
* { box-sizing: border-box; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
html, body { margin: 0; font: 400 10.5pt/1.65 Pretendard, sans-serif; color: #18181b; word-break: keep-all; overflow-wrap: break-word; }
.cover { height: 297mm; padding: 90mm 22mm 0; background: #4f46e5; color: #fff; break-after: page; position: relative; }
.cover .eyebrow { font-size: 12pt; font-weight: 600; opacity: .85; margin: 0 0 6mm; }
.cover h1 { font-size: 36pt; line-height: 1.2; font-weight: 600; margin: 0 0 6mm; }
.cover .sub { font-size: 14pt; margin: 0; }
.cover .assume { position: absolute; left: 22mm; right: 22mm; bottom: 22mm; font-size: 10pt; border-top: 1px solid rgba(255,255,255,.5); padding-top: 4mm; margin: 0; }
.toc { break-after: page; }
.toc h1 { font-size: 20pt; font-weight: 600; margin: 0 0 4mm; }
.toc h3 { font-size: 10.5pt; font-weight: 600; color: #3730a3; margin: 6mm 0 1.5mm; }
.toc a { display: flex; gap: 2mm; color: inherit; text-decoration: none; padding: .8mm 0; }
.toc a i { flex: 1; border-bottom: 1px dotted #a1a1aa; margin-bottom: 1.6mm; }
.part { break-before: page; }
.part:first-of-type { break-before: auto; }
.part > header { border-bottom: 2px solid #4f46e5; padding-bottom: 3mm; margin-bottom: 6mm; break-after: avoid; }
.part > header h1 { font-size: 18pt; font-weight: 600; margin: 0; }
.part > header p { margin: 1mm 0 0; color: #71717a; }
section { margin-bottom: 8mm; break-inside: avoid; }
h2 { font-size: 13pt; font-weight: 600; margin: 0; break-after: avoid; }
.summary { color: #71717a; margin: .5mm 0 3mm; break-after: avoid; }
p { margin: 2.5mm 0; }
ol, ul { margin: 2mm 0; padding-left: 5.5mm; }
li { margin: .8mm 0; }
.note { background: #fafafa; border-left: 3px solid #4f46e5; padding: 2mm 3.5mm; margin: 2mm 0; border-radius: 0 2mm 2mm 0; break-inside: avoid; }
.note b { display: block; font-size: 9pt; font-weight: 600; color: #3730a3; }
table { width: 100%; border-collapse: collapse; margin: 2mm 0; font-size: 9.5pt; }
th { background: #feeee9; color: #93250a; font-weight: 600; text-align: left; padding: 1.6mm 2.4mm; }
td { border-bottom: 1px solid #e4e4e7; padding: 1.6mm 2.4mm; vertical-align: top; }
td.first { font-weight: 600; white-space: nowrap; }
tr { break-inside: avoid; }
</style></head><body>
<div class="cover"><p class="eyebrow">MatchDesk</p><h1>${esc(g.title)}</h1><p class="sub">${esc(g.subtitle)}</p><p class="assume">${esc(g.assumption)}</p></div>
<div class="toc"><h1>${esc(g.tocTitle)}</h1>${toc}</div>
${body}
</body></html>`;
}

function print(htmlText: string, out: string) {
  const dir = mkdtempSync(join(tmpdir(), "guidebook-"));
  try {
    const file = join(dir, "guide.html");
    writeFileSync(file, htmlText);
    execFileSync(
      browser!,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-pdf-header-footer",
        "--allow-file-access-from-files",
        `--user-data-dir=${join(dir, "profile")}`,
        `--print-to-pdf=${out}`,
        pathToFileURL(file).href,
      ],
      { stdio: "ignore", timeout: 120_000 }
    );
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
}

const compact = (s: string) => s.replace(/\s+/g, "");

/** 구역 제목이 처음 나오는 쪽을 찾아요 (표지·차례 뒤부터) */
async function findPages(pdfPath: string, g: Guidebook) {
  const doc = await getDocument({ data: new Uint8Array(readFileSync(pdfPath)), verbosity: 0 }).promise;
  const texts: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const c = await (await doc.getPage(i)).getTextContent();
    texts.push(compact(c.items.map((it) => ("str" in it ? it.str : "")).join("")));
  }
  const pages: Record<string, number> = {};
  let n = 0;
  let from = 2; // 0: 표지, 1: 차례
  for (const part of g.parts) {
    for (const s of part.sections) {
      n += 1;
      const marker = compact(`${n}. ${s.title}`) + compact(s.summary ?? "");
      const at = texts.findIndex((t, i) => i >= from && t.includes(marker));
      if (at < 0) throw new Error(`쪽을 찾지 못했어요: ${s.title}`);
      pages[s.id] = at + 1;
      from = at;
    }
  }
  return { pages, total: doc.numPages };
}

const outDir = resolve(ROOT, "public/guidebook");
mkdirSync(outDir, { recursive: true });

const pagesAll: Record<string, Record<string, number>> = {};
for (const locale of ["ko", "en"] as const) {
  const g = GUIDEBOOKS[locale];
  const out = join(outDir, `guidebook-${locale}.pdf`);
  // 1차로 쪽을 알아낸 뒤, 차례에 쪽 번호를 넣어 다시 인쇄해요
  print(html(g, locale, {}), out);
  const first = await findPages(out, g);
  print(html(g, locale, first.pages), out);
  const second = await findPages(out, g);
  if (JSON.stringify(first.pages) !== JSON.stringify(second.pages)) throw new Error("쪽 번호가 달라졌어요");
  pagesAll[locale] = second.pages;
  console.log(`${locale}: ${second.total}쪽`, second.pages);
}

writeFileSync(
  resolve(ROOT, "src/lib/guidebook/pages.ts"),
  `// npm run guidebook 이 만드는 파일이에요. 직접 고치지 마세요.
export const GUIDE_CONTENT_HASH = "${guideContentHash()}";
export const GUIDE_PAGES: Record<"ko" | "en", Record<string, number>> = ${JSON.stringify(pagesAll, null, 2)};
`
);
