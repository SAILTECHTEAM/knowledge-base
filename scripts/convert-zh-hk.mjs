#!/usr/bin/env node
/**
 * Convert Simplified Chinese (.mdx / .md) docs to Hong Kong Traditional Chinese (zh-HK).
 *
 * Uses opencc-js (cn -> hk) for character conversion, then applies a curated
 * Hong Kong technical terminology glossary while protecting code blocks, inline
 * code, LaTeX math, URLs, JSX/HTML tags, and frontmatter keys.
 *
 * Usage:
 *   node scripts/convert-zh-hk.mjs <input-file-or-dir> [output-file-or-dir]
 *
 * If output is omitted, replaces `i18n/zh-CN/` with `i18n/zh-HK/` in the input path.
 * Set OPENCC_PATH if opencc-js is installed outside the project node_modules.
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

function loadOpenCC() {
  const candidates = [
    process.env.OPENCC_PATH,
    "opencc-js",
    "/tmp/opencode/opencc-env/node_modules/opencc-js",
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch {
      // try next candidate
    }
  }
  console.error(
    "Error: opencc-js not found. Install it or set OPENCC_PATH to the opencc-js package path.",
  );
  process.exit(1);
}

const OpenCC = loadOpenCC();
const toHK = OpenCC.Converter({ from: "cn", to: "hk" });

/**
 * Curated Mainland -> Hong Kong Traditional technical phrasing applied AFTER OpenCC cn->hk.
 * Ordered from longer/more specific phrases to shorter ones.
 * Matches existing repo zh-HK conventions (e.g. 影片, 記憶體, 程式碼, 預設; keeps 硬件, 軟件, 數據).
 */
const HK_TERMS = [
  // Multi-char phrases first
  ["視頻理解", "影片理解"],
  ["視頻動作識別", "影片動作識別"],
  ["視頻分類", "影片分類"],
  ["視頻分析", "影片分析"],
  ["視頻流", "影片串流"],
  ["短視頻", "短片"],
  ["長視頻", "長影片"],
  ["視頻幀", "影片幀"],
  ["視頻級", "影片級"],
  ["視頻片段", "影片片段"],
  ["視頻輸入", "影片輸入"],
  ["視頻數據集", "影片數據集"],
  ["視頻領域", "影片領域"],
  ["視頻模型", "影片模型"],
  ["視頻任務", "影片任務"],
  ["視頻網絡", "影片網絡"],
  ["視頻架構", "影片架構"],
  ["視頻特徵", "影片特徵"],
  ["視頻", "影片"],
  ["流式推理", "串流推理"],
  ["流式輸入", "串流輸入"],
  ["流式緩存", "串流快取"],
  ["流式架構", "串流架構"],
  ["流式計算", "串流計算"],
  ["流式", "串流"],
  ["在線流式", "線上串流"],
  ["在線推理", "線上推理"],
  ["在線版本", "線上版本"],
  ["在線", "線上"],
  ["離線版本", "離線版本"],
  ["顯存佔用", "顯示記憶體佔用"],
  ["顯存開銷", "顯示記憶體開銷"],
  ["顯存", "顯示記憶體"],
  ["內存佔用", "記憶體佔用"],
  ["內存訪問", "記憶體存取"],
  ["內存開銷", "記憶體開銷"],
  ["內存帶寬", "記憶體頻寬"],
  ["內存", "記憶體"],
  ["訪問內存", "存取記憶體"],
  ["訪問", "存取"],
  ["帶寬", "頻寬"],
  ["緩存", "快取"],
  ["分辨率", "解像度"],
  ["默認值", "預設值"],
  ["默認", "預設"],
  ["源代碼", "原始碼"],
  ["代碼", "程式碼"],
  ["程序", "程式"],
  ["打印", "列印"],
  ["加載", "載入"],
  ["顯卡", "顯示卡"],
  ["信息交互", "資訊互動"],
  ["信息量", "資訊量"],
  ["信息流", "資訊流"],
  ["信息", "資訊"],
  ["支持", "支援"],
  ["交互", "互動"],
  ["兼容", "相容"],
  ["調用", "呼叫"],
  ["字符", "字元"],
  ["對象", "物件"],
  ["數組", "陣列"],
  ["線程", "執行緒"],
  ["進程", "進程"],
  ["服務器", "伺服器"],
  ["端口", "連接埠"],
  ["目錄", "目錄"],
  ["文件夾", "資料夾"],
  ["配置文件", "設定檔"],
  ["超參數", "超參數"],
  ["概率分佈", "概率分佈"],
  ["置信度", "信心分數"],
  ["模塊", "模組"],
  ["數據庫", "資料庫"],
  ["網絡", "網絡"],
  ["帶符號", "帶正負號"],
];

/**
 * Convert plain Chinese prose while preserving protected tokens.
 */
function convertSegment(text) {
  let out = toHK(text);
  // Restore/normalize quotes: Mainland “...” / ‘...’ -> HK 「...」 / 『...』
  out = out.replace(/“/g, "「").replace(/”/g, "」");
  out = out.replace(/‘/g, "『").replace(/’/g, "』");
  for (const [src, dst] of HK_TERMS) {
    if (src !== dst && out.includes(src)) {
      out = out.replaceAll(src, dst);
    }
  }
  return out;
}

/**
 * Split MDX content into protected tokens and translatable text spans.
 */
function convertMdx(content) {
  const placeholders = [];
  const protect = (match) => {
    const token = `\uE000${placeholders.length}\uE001`;
    placeholders.push(match);
    return token;
  };

  let text = content;

  // 1. Protect frontmatter block; convert only title/description values inside it
  let frontmatter = "";
  const fmMatch = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (fmMatch) {
    const fmLines = fmMatch[1].split(/\r?\n/).map((line) => {
      const m = line.match(/^(title|description):\s*(.+)$/);
      if (!m) return line;
      const [, key, rawVal] = m;
      const quote =
        (rawVal.startsWith('"') && rawVal.endsWith('"')) ||
        (rawVal.startsWith("'") && rawVal.endsWith("'"))
          ? rawVal[0]
          : "";
      const inner = quote ? rawVal.slice(1, -1) : rawVal;
      return `${key}: ${quote}${convertSegment(inner)}${quote}`;
    });
    frontmatter = `---\n${fmLines.join("\n")}\n---\n`;
    text = text.slice(fmMatch[0].length);
  }

  // 2. Protect fenced code blocks
  text = text.replace(/```[\s\S]*?```/g, protect);
  // 3. Protect display math $$...$$
  text = text.replace(/\$\$[\s\S]*?\$\$/g, protect);
  // 4. Protect inline code `...`
  text = text.replace(/`[^`\n]+`/g, protect);
  // 5. Protect inline math $...$ (avoid matching currency like $5)
  text = text.replace(/\$(?!\s)([^$\n]+?)(?<!\s)\$/g, protect);
  // 6. Protect JSX/HTML tags while leaving markdown image alt text translatable
  text = text.replace(/<[^>]+>/g, protect);
  // 7. Protect markdown link/image URL targets: ](...)
  text = text.replace(/\]\(([^)\n]+)\)/g, (_, url) => `](${protect(url)})`);
  // 8. Protect raw URLs
  text = text.replace(/https?:\/\/[^\s)>\]"']+/g, protect);

  // Convert remaining prose
  text = convertSegment(text);

  // Restore placeholders (reverse order in case of nesting).
  // Use a replacer function so `$$` in LaTeX math is not collapsed to `$`.
  for (let i = placeholders.length - 1; i >= 0; i--) {
    text = text.replaceAll(`\uE000${i}\uE001`, () => placeholders[i]);
  }

  return frontmatter + text;
}

function collectFiles(target) {
  const stat = fs.statSync(target);
  if (stat.isFile()) return [target];
  const results = [];
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    const full = path.join(target, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full));
    } else if (/\.(mdx?|md)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results.sort();
}

const [, , inputArg, outputArg] = process.argv;
if (!inputArg) {
  console.error("Usage: node scripts/convert-zh-hk.mjs <input-file-or-dir> [output-file-or-dir]");
  process.exit(1);
}

const inputPath = path.resolve(inputArg);
const files = collectFiles(inputPath);

for (const file of files) {
  let outFile;
  if (outputArg) {
    const outBase = path.resolve(outputArg);
    const stat = fs.existsSync(inputPath) && fs.statSync(inputPath).isDirectory();
    outFile = stat ? path.join(outBase, path.relative(inputPath, file)) : outBase;
  } else if (file.includes(`${path.sep}i18n${path.sep}zh-CN${path.sep}`)) {
    outFile = file.replace(
      `${path.sep}i18n${path.sep}zh-CN${path.sep}`,
      `${path.sep}i18n${path.sep}zh-HK${path.sep}`,
    );
  } else {
    console.error(`Cannot infer output path for ${file}; pass an explicit output argument.`);
    process.exit(1);
  }

  const src = fs.readFileSync(file, "utf8");
  const dst = convertMdx(src);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, dst, "utf8");
  console.log(`Converted: ${path.relative(process.cwd(), file)} -> ${path.relative(process.cwd(), outFile)}`);
}
