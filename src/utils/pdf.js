// Dependency-free PDF writer for the timesheet report.
//
// Only the PDF base-14 fonts are available without shipping a font file, and
// their WinAnsi encoding has no glyphs for Latin Extended-A letters such as the
// Romanian ș/ț/ă. Report text is therefore folded to ASCII; the CSV export keeps
// the exact Unicode values.
//
// Every cell wraps onto as many lines as it needs and a row that outgrows the
// page continues on the next one, so no value is ever truncated.

import { downloadBlob } from './download.js';
import { formatHours } from './summary.js';

const PAGE = { width: 842, height: 595 }; // A4 landscape
const MARGIN = { top: 34, right: 34, bottom: 34, left: 34 };
const PAD_X = 3.5;
const PAD_Y = 2.5;
const FONT_SIZE = 7.2;
const LINE_HEIGHT = FONT_SIZE * 1.24;
const HEADER_FONT_SIZE = 7.4;
const HEADER_LINE_HEIGHT = HEADER_FONT_SIZE * 1.3;
const TITLE_SIZE = 15;
const SUBTITLE_SIZE = 8.5;
const TITLE_Y = PAGE.height - MARGIN.top - 4;
const SUBTITLE_Y = TITLE_Y - 14;
const TABLE_TOP = SUBTITLE_Y - 14;
const FOOTER_Y = MARGIN.bottom;
const CONTENT_BOTTOM = FOOTER_Y + 16;
// Helvetica-Bold runs a few percent wider than the regular face.
export const BOLD_FACTOR = 1.08;
const MIN_COLUMN = 34;
// No column may claim more than this share of the page, however long its text.
const MAX_NEED_RATIO = 0.34;

// Columns holding numbers are right-aligned so digits line up.
const RIGHT_ALIGNED = new Set(['hours', 'total_hours', 'user_id', 'share']);

// When columns fit their content, leftover space is shared by these weights so
// the prose columns stay the widest.
const COLUMN_WEIGHT = {
  project: 1.9,
  spent_on: 0.95,
  user_id: 0.6,
  user_fullname: 1.5,
  user_login: 1.05,
  activity: 1.3,
  issue_name: 2.3,
  hours: 0.6,
  total_hours: 0.85,
  site: 1.2,
  share: 0.7,
};
const DEFAULT_WEIGHT = 1.2;

// Helvetica advance widths, 1/1000 em. Exact for printable ASCII, which is all
// that reaches the page after folding.
const FALLBACK_WIDTH = 556;
const WIDTH_GROUPS = [
  [191, "'"],
  [222, 'ijl'],
  [260, '|'],
  [278, ' !,.:;/[]\\ftI'],
  [333, '()-`r'],
  [334, '{}'],
  [355, '"'],
  [389, '*'],
  [469, '^'],
  [500, 'Jcksvxyz'],
  [556, '#$?_abdeghnopquL'],
  [584, '<=>+~'],
  [611, 'FTZ'],
  [667, '&ABESVXYKP'],
  [722, 'CDHNRwU'],
  [778, 'GOQ'],
  [833, 'Mm'],
  [889, '%'],
  [944, 'W'],
  [1015, '@'],
];
const CHAR_WIDTH = (() => {
  const width = new Map();
  for (const [value, chars] of WIDTH_GROUPS) {
    for (const char of chars) width.set(char, value);
  }
  for (let digit = 0; digit <= 9; digit++) width.set(String(digit), 556);
  return width;
})();

// Letters outside WinAnsi win over NFD stripping when they have no canonical
// decomposition (ș/ț), and readable ASCII substitutes beat "?" for symbols.
const FOLD = new Map(Object.entries({
  Ș: 'S', ș: 's', Ț: 'T', ț: 't', Ş: 'S', ş: 's', Ţ: 'T', ţ: 't',
  ß: 'ss', Æ: 'AE', æ: 'ae', Ø: 'O', ø: 'o', Œ: 'OE', œ: 'oe', Đ: 'D', đ: 'd',
  Ł: 'L', ł: 'l', ı: 'i', Þ: 'TH', þ: 'th', Ð: 'D', ð: 'd', Ŋ: 'N', ŋ: 'n',
  '€': 'EUR', '–': '-', '—': '-', '‘': "'", '’': "'", '“': '"', '”': '"',
  '…': '...', '×': 'x', '÷': '/', '·': '.', '•': '-', '\u00a0': ' ',
}));

function num(value) {
  return String(Math.round(value * 1000) / 1000);
}


/** Fold a value into printable ASCII that the base-14 fonts can draw. */
export function toPDFText(value) {
  if (value == null) return '';
  let folded = '';
  for (const char of String(value).normalize('NFD')) {
    if (/\p{M}/u.test(char)) continue; // Drop combining accents: ă -> a.
    const mapped = FOLD.get(char);
    if (mapped != null) folded += mapped;
    else if (/^[\x20-\x7e]$/.test(char) || /[\t\r\n]/.test(char)) folded += char;
    // Astral characters arrive as one surrogate pair; one "?" reads better than two.
    else folded += '?';
  }
  return folded.replace(/[\t\r\n]+/g, ' ').replace(/[^\x20-\x7e]/g, '?');
}

/** Escape the three characters that terminate or nest a PDF string literal. */
export function escapePDFString(text) {
  return text.replace(/[\\()]/g, (char) => `\\${char}`);
}

/** Estimated advance width of `text` in points at `size`. */
export function textWidth(text, size = FONT_SIZE) {
  let total = 0;
  for (const char of text) total += CHAR_WIDTH.get(char) ?? FALLBACK_WIDTH;
  return (total * size) / 1000;
}

function breakWord(word, maxWidth, size) {
  const pieces = [];
  let current = '';
  for (const char of word) {
    if (current && textWidth(current + char, size) > maxWidth) {
      pieces.push(current);
      current = char;
    } else {
      current += char;
    }
  }
  if (current) pieces.push(current);
  return pieces.length ? pieces : [''];
}

/**
 * Wrap `value` to `maxWidth` points. Words break at spaces first and inside a
 * word only when it cannot fit a line by itself, so nothing is dropped.
 */
export function wrapText(value, maxWidth, size = FONT_SIZE) {
  const text = String(value ?? '');
  if (!text) return [''];
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (!word) continue;
    // A hair of tolerance keeps a word that exactly fills the column on one line.
    if (textWidth(line ? `${line} ${word}` : word, size) <= maxWidth + 0.01) {
      line = line ? `${line} ${word}` : word;
      continue;
    }
    if (line) {
      lines.push(line);
      line = '';
    }
    const pieces = textWidth(word, size) <= maxWidth + 0.01 ? [word] : breakWord(word, maxWidth, size);
    // Keep the last piece open so following words can share its line.
    lines.push(...pieces.slice(0, -1));
    line = pieces[pieces.length - 1];
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

/**
 * Measure each column: `need` is the width its widest value wants, `tokenNeed`
 * the width of its widest single word, which is the narrowest width that avoids
 * breaking a word on every line.
 */
export function measureColumns(headers, rows, available) {
  const cap = available * MAX_NEED_RATIO;
  return headers.map((header) => {
    const name = toPDFText(header.name);
    let need = textWidth(name, HEADER_FONT_SIZE) * BOLD_FACTOR;
    let tokenNeed = 0;
    for (const token of name.split(' ')) {
      tokenNeed = Math.max(tokenNeed, textWidth(token, HEADER_FONT_SIZE) * BOLD_FACTOR);
    }
    for (const row of rows) {
      const text = toPDFText(row[header.key]);
      if (!text) continue;
      need = Math.max(need, textWidth(text, FONT_SIZE));
      for (const token of text.split(' ')) {
        tokenNeed = Math.max(tokenNeed, textWidth(token, FONT_SIZE));
      }
    }
    return {
      key: header.key,
      name: header.name,
      need: Math.min(need + PAD_X * 2, cap + PAD_X * 2),
      tokenNeed: Math.min(tokenNeed + PAD_X * 2, cap),
    };
  });
}

/**
 * Split `available` points across measured columns. Each column first gets its
 * widest word (never below `minWidth`); leftover space goes to the columns that
 * still want more, so short columns stop wasting room and prose wraps instead
 * of pushing other columns off the page. Widths sum to exactly `available`.
 */
export function allocateColumnWidths(columns, available, minWidth = MIN_COLUMN) {
  // A hair over the widest word so a word that just fits is not broken in two.
  const floors = columns.map((column) => Math.max(minWidth, Math.min(column.tokenNeed + 1, available * 0.3)));
  const floorsTotal = floors.reduce((sum, width) => sum + width, 0);
  let widths;
  if (floorsTotal >= available) {
    // Too many columns for their words to survive: share equally and let
    // `wrapText` break inside words rather than hide content.
    widths = columns.map(() => available / columns.length);
  } else {
    const weight = columns.map((column) => COLUMN_WEIGHT[column.key] ?? DEFAULT_WEIGHT);
    widths = floors.slice();
    let remaining = available - floorsTotal;
    let pending = columns
      .map((_, index) => index)
      .filter((index) => columns[index].need - widths[index] > 0.01);
    // Hand out the extra room by column weight, stopping early for columns that
    // already fit their content, then keep going with whoever is still short.
    while (remaining > 0.005 && pending.length) {
      const weightTotal = pending.reduce((sum, index) => sum + weight[index], 0);
      let granted = 0;
      for (const index of pending) {
        const add = Math.min(columns[index].need - widths[index], (remaining * weight[index]) / weightTotal);
        widths[index] += add;
        granted += add;
      }
      remaining -= granted;
      pending = pending.filter((index) => columns[index].need - widths[index] > 0.01);
      if (granted <= 0.005) break;
    }
    if (remaining > 0.005) {
      const weightTotal = weight.reduce((sum, value) => sum + value, 0);
      columns.forEach((_, index) => {
        widths[index] += (remaining * weight[index]) / weightTotal;
      });
    }
  }
  const last = widths.length - 1;
  const rounded = widths.map((width) => Math.round(width * 1000) / 1000);
  // Absorb rounding drift into the last column so the edges stay exact.
  const others = rounded.reduce((total, width, index) => (index === last ? total : total + width), 0);
  rounded[last] = Math.round((available - others) * 1000) / 1000;
  return rounded;
}

function text(content, x, baseline, { font = 'F1', size = FONT_SIZE, color = '0.1 0.12 0.15' } = {}) {
  return `BT /${font} ${num(size)} Tf ${color} rg 1 0 0 1 ${num(x)} ${num(baseline)} Tm (${escapePDFString(content)}) Tj ET`;
}

function cellLines(row, columns) {
  return columns.map((column) => wrapText(toPDFText(row[column.key]), column.width - PAD_X * 2));
}

function lineCount(lines) {
  return lines.reduce((most, cell) => Math.max(most, cell.length), 1);
}

// Line boxes keep text inside its own column even if a width estimate is off.
function drawCellLines(lines, column, x, top, from, to, height, { bold = false } = {}) {
  const drawn = [];
  const start = Math.max(from, 0);
  const end = Math.min(to, lines.length);
  for (let index = start; index < end; index++) {
    const content = lines[index];
    if (!content) continue;
    const bandTop = top - (index - from) * LINE_HEIGHT;
    const baseline = bandTop - (LINE_HEIGHT + FONT_SIZE * 0.72) / 2;
    const textX = column.align === 'right'
      ? x + column.width - PAD_X - textWidth(content, FONT_SIZE)
      : x + PAD_X;
    drawn.push(text(content, textX, baseline, { font: bold ? 'F2' : 'F1' }));
  }
  if (!drawn.length) return '';
  return `q ${num(x)} ${num(top - height)} ${num(column.width)} ${num(height)} re W n\n`
    + `${drawn.join('\n')}\nQ`;
}

function displayDate(iso) {
  // Date-only values must not shift through a local timezone.
  return typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso)
    ? iso.split('-').reverse().join('/')
    : '';
}

function headerHeight(columns) {
  return lineCount(columns.map((column) => column.lines)) * HEADER_LINE_HEIGHT + PAD_Y * 2;
}

function bodyTop(columns, topOffset = 0) {
  return TABLE_TOP + topOffset - headerHeight(columns);
}

function linesPerPage(columns, topOffset = 0) {
  return Math.max(1, Math.floor((bodyTop(columns, topOffset) - CONTENT_BOTTOM) / LINE_HEIGHT));
}

/**
 * Assign rows (or the remainder of a row that outgrew the page) to pages so
 * every line is drawn exactly once. Each page keeps the column set it was laid
 * out with: the detail table and the summary tables have different columns.
 */
function layoutTable(rows, columns, { topOffset = 0 } = {}) {
  const capacity = linesPerPage(columns, topOffset);
  const pages = [];
  let page = { columns, topOffset, slices: [], used: 0 };
  const flush = () => {
    pages.push(page);
    page = { columns, topOffset, slices: [], used: 0 };
  };
  for (const [index, row] of rows.entries()) {
    const lines = cellLines(row, columns);
    const total = lineCount(lines);
    let offset = 0;
    while (offset < total) {
      if (page.used >= capacity) flush();
      const take = Math.min(total - offset, capacity - page.used);
      page.slices.push({ index, lines, from: offset, to: offset + take, style: row.style });
      page.used += take;
      offset += take;
      if (offset < total) flush();
    }
  }
  pages.push(page);
  return pages;
}

function pageContent(page, pageIndex, pageCount, meta) {
  const { columns, slices, topOffset = 0, heading } = page;
  const ops = [`q 1 1 1 rg 0 0 ${PAGE.width} ${PAGE.height} re f Q`];
  const left = MARGIN.left;
  const right = PAGE.width - MARGIN.right;
  const tableWidth = columns.reduce((sum, column) => sum + column.width, 0);
  const hHeight = headerHeight(columns);
  const top = TABLE_TOP + topOffset;

  // Every page names the report and its period, including summary pages.
  {
    // The prefix is user-supplied and up to 120 characters; clip it to the page
    // instead of letting it run into the right margin.
    ops.push(`q ${num(left)} ${num(TITLE_Y - TITLE_SIZE * 0.25)} ${num(right - left)} ${num(TITLE_SIZE * 1.3)} re W n\n`
      + `${text(toPDFText(meta.title), left, TITLE_Y, { color: '0.1 0.12 0.18', font: 'F2', size: TITLE_SIZE })}\nQ`);
    const period = [displayDate(meta.from), displayDate(meta.to)].filter(Boolean).join(' - ');
    const subtitle = [period, `${meta.rowCount} ${meta.rowCount === 1 ? 'entry' : 'entries'}`]
      .filter(Boolean)
      .join(' | ');
    ops.push(text(toPDFText(subtitle), left, SUBTITLE_Y, { size: SUBTITLE_SIZE, color: '0.42 0.45 0.5' }));
    ops.push(`q 0.82 0.85 0.9 RG 0.7 w ${num(left)} ${num(TABLE_TOP + 3)} m ${num(right)} ${num(TABLE_TOP + 3)} l S Q`);
  }
  if (heading) {
    ops.push(text(toPDFText(heading), left, TABLE_TOP - 4, { font: 'F2', size: 10.5, color: '0.1 0.12 0.18' }));
  }

  // Header: filled band, bold labels wrapped onto as many lines as they need,
  // repeated at the top of every page.
  const headerBottom = top - hHeight;
  ops.push(`q 0.91 0.93 0.96 rg ${num(left)} ${num(headerBottom)} ${num(tableWidth)} ${num(hHeight)} re f Q`);
  let x = left;
  for (const column of columns) {
    const cellTop = top - PAD_Y;
    const drawn = [];
    column.lines.forEach((line, index) => {
      const bandTop = cellTop - index * HEADER_LINE_HEIGHT;
      const baseline = bandTop - (HEADER_LINE_HEIGHT + HEADER_FONT_SIZE * 0.72) / 2;
      const textX = column.align === 'right'
        ? x + column.width - PAD_X - textWidth(line, HEADER_FONT_SIZE) * BOLD_FACTOR
        : x + PAD_X;
      drawn.push(text(line, textX, baseline, { font: 'F2', size: HEADER_FONT_SIZE, color: '0.16 0.19 0.24' }));
    });
    ops.push(`q ${num(x)} ${num(headerBottom)} ${num(column.width)} ${num(hHeight)} re W n\n${drawn.join('\n')}\nQ`);
    x += column.width;
  }
  ops.push(`q 0.55 0.6 0.68 RG 0.7 w ${num(left)} ${num(headerBottom)} m ${num(right)} ${num(headerBottom)} l S Q`);

  // Body, striped by report row so a row split across pages keeps its colour.
  // Summary subtotal and total rows are bold and separated from their group.
  let y = headerBottom;
  for (const slice of slices) {
    const height = (slice.to - slice.from) * LINE_HEIGHT;
    const bold = slice.style === 'subtotal' || slice.style === 'total';
    if (bold) {
      ops.push(`q 0.68 0.72 0.8 RG 0.6 w ${num(left)} ${num(y)} m ${num(right)} ${num(y)} l S Q`);
    } else if (slice.index % 2 === 1) {
      ops.push(`q 0.965 0.97 0.975 rg ${num(left)} ${num(y - height)} ${num(tableWidth)} ${num(height)} re f Q`);
    }
    let cellX = left;
    for (const [columnIndex, column] of columns.entries()) {
      const drawn = drawCellLines(slice.lines[columnIndex], column, cellX, y, slice.from, slice.to, height, { bold });
      if (drawn) ops.push(drawn);
      cellX += column.width;
    }
    if (!bold) {
      ops.push(`q 0.88 0.9 0.93 RG 0.4 w ${num(left)} ${num(y - height)} m ${num(right)} ${num(y - height)} l S Q`);
    }
    y -= height;
  }

  // Footer keeps the report total visible on every page.
  ops.push(text(toPDFText(`Total ${meta.totalHours} h`), left, FOOTER_Y, { font: 'F2', size: SUBTITLE_SIZE }));
  const label = `Page ${pageIndex + 1} of ${pageCount}`;
  ops.push(text(label, right - textWidth(label, SUBTITLE_SIZE), FOOTER_Y, {
    size: SUBTITLE_SIZE,
    color: '0.42 0.45 0.5',
  }));
  return ops.join('\n');
}

function summaryColumns(headers, rows) {
  const available = PAGE.width - MARGIN.left - MARGIN.right;
  const measured = measureColumns(headers, rows, available);
  const widths = allocateColumnWidths(measured, available);
  return measured.map((column, index) => ({
    key: column.key,
    name: column.name,
    width: widths[index],
    align: RIGHT_ALIGNED.has(column.key) ? 'right' : 'left',
    lines: wrapText(toPDFText(column.name), widths[index] - PAD_X * 2, HEADER_FONT_SIZE * BOLD_FACTOR),
  }));
}

/**
 * The summary always starts on its own page: fitting it into the leftover space
 * of the last detail page would double the layout cases for no real gain.
 */
function summaryPages(summary) {
  if (!summary || !summary.total) return [];
  const projectHeaders = [
    { key: 'site', name: 'Site' },
    { key: 'project', name: 'Project' },
    { key: 'hours', name: 'Hours' },
    { key: 'share', name: 'Share' },
  ];
  const rows = [];
  for (const site of summary.sites) {
    for (const project of site.projects) {
      rows.push({
        site: site.label,
        project: project.name,
        hours: formatHours(project.hours),
        share: `${project.share.toFixed(1)}%`,
      });
    }
    // A site with a single project needs no subtotal: it would repeat the same
    // hours and share twice, exactly what the panel avoids.
    if (site.projects.length > 1) {
      rows.push({
        site: site.label,
        project: 'Site total',
        hours: formatHours(site.hours),
        share: `${(site.share ?? 0).toFixed(1)}%`,
        style: 'subtotal',
      });
    }
  }
  rows.push({ project: 'Total', hours: formatHours(summary.total), style: 'total' });
  const projectColumns = summaryColumns(projectHeaders, rows);
  const pages = layoutTable(rows, projectColumns, { topOffset: -20 }).map((page, index) => ({
    ...page,
    heading: index === 0 ? 'Hours by project' : 'Hours by project (continued)',
  }));

  return pages;
}

/**
 * Build an A4 landscape PDF for one timesheet.
 * Returns the raw file bytes so callers can download them or assert on them.
 */
export function buildTimesheetPDF({
  headers,
  rows = [],
  totalHours = 0,
  rowCount = rows.length,
  from,
  to,
  title = 'Timesheet',
  summary,
}) {
  // The CSV carries an empty Total column for its last row; the PDF states the
  // total once in the footer, so that column would only waste width.
  const columnHeaders = (headers || []).filter((header) => header.key !== 'total_hours');
  if (!columnHeaders.length) throw new Error('Cannot build a timesheet PDF without columns.');
  const available = PAGE.width - MARGIN.left - MARGIN.right;
  const measured = measureColumns(columnHeaders, rows, available);
  const widths = allocateColumnWidths(measured, available);
  const columns = measured.map((column, index) => ({
    key: column.key,
    name: column.name,
    width: widths[index],
    align: RIGHT_ALIGNED.has(column.key) ? 'right' : 'left',
    // Headers are drawn bold, so wrap them at the bold width to keep them inside the cell.
    lines: wrapText(toPDFText(column.name), widths[index] - PAD_X * 2, HEADER_FONT_SIZE * BOLD_FACTOR),
  }));

  const pages = [...layoutTable(rows, columns), ...summaryPages(summary)];
  const meta = { title, from, to, totalHours, rowCount };
  const contents = pages.map((page, index) => pageContent(page, index, pages.length, meta));
  return assemble(contents, meta);
}

function assemble(contents, { title, from, to }) {
  const objects = [];
  const totalIds = 5 + contents.length * 2;
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Count ${contents.length} /Kids [${contents
    .map((_, index) => `${6 + index * 2} 0 R`)
    .join(' ')}] >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  const subject = [displayDate(from), displayDate(to)].filter(Boolean).join(' - ');
  objects[5] = `<< ${[
    `/Title (${escapePDFString(toPDFText(title))})`,
    subject && `/Subject (${escapePDFString(`Timesheet ${subject}`)})`,
    '/Creator (Redmine Task Tracker)',
  ].filter(Boolean).join(' ')} >>`;

  contents.forEach((content, index) => {
    const pageId = 6 + index * 2;
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] `
      + `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
    objects[pageId + 1] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
  });

  let file = '%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n';
  const offsets = [];
  for (let id = 1; id <= totalIds; id++) {
    offsets[id] = file.length;
    file += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = file.length;
  file += `xref\n0 ${totalIds + 1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= totalIds; id++) {
    file += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  file += `trailer\n<< /Size ${totalIds + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  // Every character is ASCII apart from the binary file marker, so a byte per
  // character is exact and no TextEncoder is needed.
  const bytes = new Uint8Array(file.length);
  for (let index = 0; index < file.length; index++) bytes[index] = file.charCodeAt(index) & 0xff;
  return bytes;
}

/** Hand the generated bytes to the browser as a .pdf download. */
export function downloadPDF(bytes, filename) {
  downloadBlob(new Blob([bytes], { type: 'application/pdf' }), filename);
}
