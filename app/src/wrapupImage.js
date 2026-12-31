// Draws the month and year "reading wrap-ups" as 1080×1920 PNGs (Instagram story
// size). Month: eyebrow, big books/pages headline, a wall of the month's covers,
// then four stats. Year: headline, every cover, then up to four highlight boxes.
// Always the app's light cream look (they're images to post, so they don't follow
// the phone's theme) in the user's chosen accent. Covers are drawn into the
// canvas: Open Library sends `Access-Control-Allow-Origin: *` and camera photos
// are data URLs, so the canvas stays exportable; anything that fails to load gets
// the same coloured placeholder the app uses.
import { PALETTE, hash, initial } from './coverPalette.js';
import { ACCENT_OPTIONS, getAccent } from './theme.js';

export const WIDTH = 1080;
export const HEIGHT = 1920;

// The light theme's --bg, --text, --text-muted and --border from index.css.
const BG = '#f5ebdc';
const TEXT = '#232620';
const MUTED = '#686256';
const CELL_EMPTY = '#e3d7c4';
const FONT = "'Nunito Sans', -apple-system, 'Segoe UI', sans-serif";
const PAD = 96;
const MAX_COVERS = 16;
const MAX_YEAR_COVERS = 60;

function loadImage(src, timeoutMs = 8000) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), timeoutMs);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

// Open Library's "-M" covers are 180px wide — too soft at story size, so try
// the large one first and fall back to what the book has. For an ISBN it has no
// art for, Open Library answers with a 1×1 blank GIF rather than an error —
// treat that as no cover, so the placeholder is drawn instead of an empty tile.
const real = (img) => (img && img.naturalWidth > 1 ? img : null);
async function loadCover(url) {
  if (!url) return null;
  if (/covers\.openlibrary\.org\/.*-M\.jpg/.test(url)) {
    const large = real(await loadImage(url.replace(/-M\.jpg/, '-L.jpg')));
    if (large) return large;
  }
  return real(await loadImage(url));
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawPlaceholder(ctx, book, x, y, w, h) {
  const [hue, s, l] = PALETTE[hash(book.title || '') % PALETTE.length];
  const grad = ctx.createLinearGradient(x, y, x + w * 0.4, y + h);
  grad.addColorStop(0, `hsl(${hue} ${s}% ${l + 6}%)`);
  grad.addColorStop(1, `hsl(${hue} ${s}% ${l - 6}%)`);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(x, y, Math.max(6, w * 0.05), h);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(w * 0.42)}px ${FONT}`;
  ctx.fillText(initial(book.title), x + w / 2, y + h * 0.42);
  if (w >= 160) {
    ctx.font = `600 ${Math.round(w * 0.085)}px ${FONT}`;
    wrapLines(ctx, book.title || '', w * 0.8, 3).forEach((line, i) =>
      ctx.fillText(line, x + w / 2, y + h * 0.68 + i * w * 0.11)
    );
  }
}

function wrapLines(ctx, text, maxWidth, maxLines) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = test;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = fit(ctx, lines[maxLines - 1] + '…', maxWidth);
  }
  return lines;
}

// Shrinks text with an ellipsis until it fits.
function fit(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text.replace(/…$/, '');
  while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}

function drawCoverImage(ctx, img, x, y, w, h) {
  // object-fit: cover
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
}

// One tile of a cover wall. `more` > 0 dims it and prints "+N" for the covers that
// didn't fit (N includes this one, which can't be seen properly).
function drawCell(ctx, book, img, { x, y, w, h, radius, more }) {
  ctx.save();
  roundRect(ctx, x, y, w, h, radius);
  ctx.clip();
  ctx.fillStyle = CELL_EMPTY;
  ctx.fillRect(x, y, w, h);
  if (img) drawCoverImage(ctx, img, x, y, w, h);
  else drawPlaceholder(ctx, book, x, y, w, h);
  if (more > 0) {
    ctx.fillStyle = 'rgba(27,26,23,0.72)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(w * 0.3)}px ${FONT}`;
    ctx.fillText(`+${more + 1}`, x + w / 2, y + h / 2);
  }
  ctx.restore();
}

// Text with letter spacing, where the browser's canvas supports it.
function fillSpaced(ctx, text, x, y, spacing) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
  ctx.fillText(text, x, y);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

function drawFooter(ctx, accent, text) {
  ctx.fillStyle = accent;
  ctx.fillRect(PAD, 1810, 64, 6);
  ctx.fillStyle = MUTED;
  ctx.font = `500 32px ${FONT}`;
  ctx.fillText(text, PAD + 88, 1824);
}

// A blank cream canvas, ready for left-aligned text, once the font has loaded.
async function startCanvas() {
  try {
    await Promise.all([document.fonts.load(`800 100px 'Nunito Sans'`), document.fonts.load(`500 40px 'Nunito Sans'`)]);
  } catch {
    // falls back to the system font
  }
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const accent = ACCENT_OPTIONS.find((o) => o.key === getAccent()).swatch;
  return { canvas, ctx, accent };
}

// Columns/rows for n covers: few covers stay big, many still fit.
export function gridFor(n) {
  if (n <= 1) return { cols: 1, rows: 1 };
  if (n <= 4) return { cols: 2, rows: Math.ceil(n / 2) };
  if (n <= 9) return { cols: 3, rows: Math.ceil(n / 3) };
  return { cols: 4, rows: Math.ceil(Math.min(n, MAX_COVERS) / 4) };
}

/**
 * @param {object} data
 * @param {string} data.monthName   e.g. "November"
 * @param {number} data.year
 * @param {number} data.books       books finished that month
 * @param {number} data.pages       pages read that month
 * @param {Array}  data.covers      [{ title, cover_url }] in finish order
 * @param {Array}  data.stats       four [value, label] pairs
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function drawWrapup({ monthName, year, books, pages, covers, stats }) {
  const { canvas, ctx, accent } = await startCanvas();

  // Eyebrow + headline
  ctx.fillStyle = accent;
  ctx.font = `800 40px ${FONT}`;
  fillSpaced(ctx, `MY ${monthName.toUpperCase()} IN BOOKS`, PAD, 200, 5);

  ctx.fillStyle = TEXT;
  ctx.font = `800 116px ${FONT}`;
  ctx.fillText(`${books} ${books === 1 ? 'book' : 'books'}`, PAD, 340);
  ctx.fillText(`${pages.toLocaleString('en-GB')} pages`, PAD, 470);

  // Cover wall
  const shown = covers.slice(0, MAX_COVERS);
  const extra = covers.length - shown.length;
  const { cols, rows } = gridFor(shown.length);
  const gap = 28;
  const areaTop = 550;
  const areaH = 860;
  const areaW = WIDTH - PAD * 2;
  const cellW = Math.min((areaW - gap * (cols - 1)) / cols, (areaH - gap * (rows - 1)) / rows / 1.5);
  const cellH = cellW * 1.5;
  const gridW = cols * cellW + (cols - 1) * gap;
  const gridH = rows * cellH + (rows - 1) * gap;
  const left = (WIDTH - gridW) / 2;
  const top = areaTop + (areaH - gridH) / 2;
  const images = await Promise.all(shown.map((b) => loadCover(b.cover_url)));
  shown.forEach((book, i) => {
    const x = left + (i % cols) * (cellW + gap);
    const y = top + Math.floor(i / cols) * (cellH + gap);
    const more = i === shown.length - 1 ? extra : 0;
    drawCell(ctx, book, images[i], { x, y, w: cellW, h: cellH, radius: Math.max(8, cellW * 0.05), more });
  });

  // Stats, 2×2
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const colW = (WIDTH - PAD * 2) / 2;
  stats.slice(0, 4).forEach(([value, label], i) => {
    const x = PAD + (i % 2) * colW;
    const y = 1530 + Math.floor(i / 2) * 175;
    ctx.fillStyle = TEXT;
    // Long values (a genre like "Historical Fiction") shrink to fit before
    // falling back to an ellipsis.
    let size = 72;
    do {
      ctx.font = `800 ${size}px ${FONT}`;
      size -= 4;
    } while (size >= 44 && ctx.measureText(String(value)).width > colW - 30);
    ctx.fillText(fit(ctx, String(value), colW - 30), x, y);
    ctx.fillStyle = MUTED;
    ctx.font = `500 36px ${FONT}`;
    ctx.fillText(fit(ctx, label, colW - 30), x, y + 52);
  });

  drawFooter(ctx, accent, `${monthName} ${year}`);
  return canvas;
}

// The column count (up to 12) that makes n covers biggest in the given area.
function yearGridFor(n, width, height, gap) {
  let best = { cols: 1, w: 0 };
  for (let cols = 1; cols <= 12; cols++) {
    const rows = Math.ceil(n / cols);
    const w = Math.min((width - gap * (cols - 1)) / cols, (height - gap * (rows - 1)) / rows / 1.5);
    if (w > best.w) best = { cols, w };
  }
  return best;
}

function goalLine({ count, target }) {
  if (count > target) return `${count - target} over my goal of ${target}`;
  if (count === target) return `goal of ${target} reached`;
  return `${count} of my ${target}-book goal`;
}

/**
 * @param {object} data
 * @param {number} data.year
 * @param {number} data.total       books finished that year
 * @param {number} data.pages       pages read that year
 * @param {object|null} data.goal   { count, target } of the yearly goal
 * @param {Array}  data.books       [{ title, cover_url }] in finish order
 * @param {Array}  data.highlights  [label, value, detail]; the first four are drawn
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function drawYearWrapup({ year, total, pages, goal, books, highlights }) {
  const { canvas, ctx, accent } = await startCanvas();
  const areaW = WIDTH - PAD * 2;

  // Eyebrow + headline
  ctx.fillStyle = accent;
  ctx.font = `800 40px ${FONT}`;
  fillSpaced(ctx, `MY ${year} IN BOOKS`, PAD, 190, 5);
  ctx.fillStyle = TEXT;
  ctx.font = `800 128px ${FONT}`;
  ctx.fillText(`${total} ${total === 1 ? 'book' : 'books'}`, PAD, 330);
  const summary = [`${pages.toLocaleString('en-GB')} pages`];
  if (goal?.target) summary.push(goalLine(goal));
  ctx.fillStyle = MUTED;
  ctx.font = `500 44px ${FONT}`;
  ctx.fillText(fit(ctx, summary.join(' · '), areaW), PAD, 410);

  // Every cover
  const shown = books.slice(0, MAX_YEAR_COVERS);
  const extra = books.length - shown.length;
  const areaTop = 470;
  const areaH = 760;
  const gap = shown.length > 30 ? 10 : 18;
  const { cols, w } = yearGridFor(Math.max(1, shown.length), areaW, areaH, gap);
  const cellW = Math.min(w, 260);
  const cellH = cellW * 1.5;
  const rows = Math.ceil(shown.length / cols);
  const left = (WIDTH - (cols * cellW + (cols - 1) * gap)) / 2;
  const top = areaTop + (areaH - (rows * cellH + (rows - 1) * gap)) / 2;
  const images = await Promise.all(shown.map((b) => loadCover(b.cover_url)));
  shown.forEach((book, i) => {
    const x = left + (i % cols) * (cellW + gap);
    const y = top + Math.floor(i / cols) * (cellH + gap);
    const more = i === shown.length - 1 ? extra : 0;
    drawCell(ctx, book, images[i], { x, y, w: cellW, h: cellH, radius: Math.max(4, cellW * 0.06), more });
  });

  // Highlights, 2×2
  const boxGap = 28;
  const boxW = (areaW - boxGap) / 2;
  const boxH = 220;
  const pad = 32;
  const innerW = boxW - pad * 2;
  highlights.slice(0, 4).forEach(([label, value, detail], i) => {
    const x = PAD + (i % 2) * (boxW + boxGap);
    const y = 1270 + Math.floor(i / 2) * (boxH + boxGap);
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, x, y, boxW, boxH, 28);
    ctx.fill();
    ctx.fillStyle = MUTED;
    ctx.font = `800 26px ${FONT}`;
    fillSpaced(ctx, fit(ctx, label.toUpperCase(), innerW), x + pad, y + 58, 3);
    ctx.fillStyle = TEXT;
    ctx.font = `800 42px ${FONT}`;
    const lines = wrapLines(ctx, String(value), innerW, 2);
    lines.forEach((line, n) => ctx.fillText(line, x + pad, y + 112 + n * 48));
    ctx.fillStyle = MUTED;
    ctx.font = `500 30px ${FONT}`;
    if (detail) ctx.fillText(fit(ctx, detail, innerW), x + pad, y + 112 + lines.length * 48 + 6);
  });

  drawFooter(ctx, accent, `Reading Tracker · ${year}`);
  return canvas;
}

export function canvasToFile(canvas, name) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error("The image couldn't be made"));
      else resolve(new File([blob], name, { type: 'image/png' }));
    }, 'image/png');
  });
}
