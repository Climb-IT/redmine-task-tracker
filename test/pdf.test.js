import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTimesheetPDF,
  BOLD_FACTOR,
  allocateColumnWidths,
  escapePDFString,
  measureColumns,
  textWidth,
  toPDFText,
  downloadPDF,
  wrapText,
} from '../src/utils/pdf.js';
import { REVOKE_DELAY_MS } from '../src/utils/download.js';

const headers = [
  { key: 'project', name: 'Project' },
  { key: 'spent_on', name: 'Date' },
  { key: 'activity', name: 'Activity' },
  { key: 'issue_name', name: 'Issue' },
  { key: 'comments', name: 'Comments' },
  { key: 'hours', name: 'Hours' },
];
const row = (index, extra = {}) => ({
  project: 'Climb IT',
  spent_on: '02/09/2026',
  activity: 'Development',
  issue_name: `#${index} Fix pipeline`,
  comments: '',
  hours: 2,
  ...extra,
});
const build = (rows, overrides = {}) => buildTimesheetPDF({
  headers,
  rows,
  totalHours: rows.length * 2,
  rowCount: rows.length,
  from: '2026-09-01',
  to: '2026-09-30',
  title: 'Climb IT - pontaj',
  ...overrides,
});
const asText = (bytes) => Buffer.from(bytes).toString('latin1');
const streams = (bytes) => [...asText(bytes).matchAll(/<< \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)]
  .map((match) => ({ declared: Number(match[1]), content: match[2] }));
// Every string actually drawn, with PDF escapes removed.
const drawn = (content) => [...content.matchAll(/\((?:[^()\\]|\\.)*\) Tj/g)]
  .map((match) => match[0].slice(1, -4).replace(/\\([\\()])/g, '$1'));

test('builds a structurally valid PDF with a resolvable cross-reference table', () => {
  const bytes = build([row(1), row(2)]);
  const text = asText(bytes);
  assert.equal(text.startsWith('%PDF-1.4\n'), true);
  assert.equal(text.endsWith('%%EOF\n'), true);
  assert.equal(bytes[0], 0x25); // %PDF marker survives the byte conversion.
  assert.equal(bytes[1], 0x50);
  assert.match(text, /\/Type \/Page /);
  assert.match(text, /\/Count 1/);

  // Every object offset in the xref table must point at its own object header.
  const startxref = Number(text.match(/startxref\n(\d+)\n/)[1]);
  assert.equal(text.slice(startxref, startxref + 4), 'xref');
  const entries = [...text.slice(startxref).matchAll(/^(\d{10}) 00000 n $/gm)];
  assert.equal(entries.length, Number(text.match(/\/Size (\d+)/)[1]) - 1);
  entries.forEach(([, offset], index) => {
    const header = `${index + 1} 0 obj`;
    assert.equal(text.slice(Number(offset), Number(offset) + header.length), header);
  });

  // Declared stream lengths must match the bytes actually written.
  const contents = streams(bytes);
  assert.equal(contents.length, 1);
  for (const { declared, content } of contents) {
    assert.equal(declared, Buffer.byteLength(content, 'latin1'));
  }
  assert.match(contents[0].content, /\(Project\)/);
  assert.match(contents[0].content, /\(Total 4 h\)/);
});

test('folds characters the base-14 fonts cannot draw, keeping CSV-only text intact', () => {
  assert.equal(toPDFText('Ștefan Țintea, ăâîÂÎ'), 'Stefan Tintea, aaiAI');
  assert.equal(toPDFText('Șoldănești țară'), 'Soldanesti tara');
  assert.equal(toPDFText('café Müller'), 'cafe Muller');
  assert.equal(toPDFText('“quoted” – dash… €10'), '"quoted" - dash... EUR10');
  assert.equal(toPDFText('line\tone\r\ntwo'), 'line one two');
  assert.equal(toPDFText(null), '');
  assert.equal(toPDFText(0), '0');
  assert.equal(toPDFText('emoji 🙂'), 'emoji ?');

  const text = asText(build([row(1, { comments: 'Ședință (review)' })]));
  assert.match(text, /\\\(review\\\)/);
  assert.match(text, /\(Sedinta /);
});

test('escapes PDF string delimiters instead of corrupting the content stream', () => {
  assert.equal(escapePDFString('a(b)c\\d'), 'a\\(b\\)c\\\\d');
  const contents = streams(build([row(1, { comments: 'back\\slash (paren)' })]));
  assert.match(contents[0].content, /\(back\\\\slash \\\(paren\\\)\)/);
});

test('wraps instead of truncating, so every value reaches the page', () => {
  const comment = 'Preparing scripts for discodata/plone migration and reviewing the deployment checklist with the client';
  const issue = '#310199 Add drop-down menu for selecting the reporting period';
  // Many columns squeeze each one, which is exactly when the old layout cut text.
  const wide = [...headers, ...Array.from({ length: 8 }, (_, index) => ({
    key: `custom_${index}`,
    name: `Custom field number ${index}`,
  }))];
  const contents = streams(build([row(1, { comments: comment, issue_name: issue })], { headers: wide }));
  const strings = drawn(contents[0].content);
  assert.equal(strings.some((line) => line.endsWith('...')), false, 'no value may be ellipsized');
  const joined = strings.join(' ');
  for (const word of `${comment} ${issue}`.split(' ')) {
    assert.ok(joined.includes(word), `missing "${word}"`);
  }
  // The long comment is drawn as several consecutive lines, none ellipsized.
  const commentLines = strings.filter((line) => comment.includes(line));
  assert.ok(commentLines.length > 1, `comment should wrap, got ${commentLines.length} line(s)`);
});

test('every letter keeps its real Helvetica advance width', () => {
  const AFM = {
    A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278,
    J: 500, K: 667, L: 556, M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722,
    S: 667, T: 611, U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
    a: 556, b: 556, c: 500, d: 556, e: 556, f: 278, g: 556, h: 556, i: 222,
    j: 222, k: 500, l: 222, m: 833, n: 556, o: 556, p: 556, q: 556, r: 333,
    s: 500, t: 278, u: 556, v: 500, w: 722, x: 500, y: 500, z: 500,
  };
  for (const [char, width] of Object.entries(AFM)) {
    assert.equal(textWidth(char, 1000), width, `advance width for "${char}"`);
  }
});

test('wrapText breaks between words first and inside a word only when it must', () => {
  for (const line of wrapText('alpha beta gamma delta', 40)) {
    assert.ok(textWidth(line, 7.2) <= 40, `line too wide: ${line}`);
  }
  assert.deepEqual(wrapText('alpha beta', 100), ['alpha beta']);
  assert.deepEqual(wrapText('', 100), ['']);
  const long = 'X'.repeat(60);
  const pieces = wrapText(long, 30);
  assert.ok(pieces.length > 1);
  assert.equal(pieces.join(''), long, 'hard-broken word keeps every character');
  for (const piece of pieces) assert.ok(textWidth(piece, 7.2) <= 30);
});

test('splits long reports across pages, repeating the header and numbering pages', () => {
  const rows = Array.from({ length: 70 }, (_, index) => row(index + 1));
  const bytes = build(rows);
  const text = asText(bytes);
  const pageCount = Number(text.match(/\/Count (\d+)/)[1]);
  assert.ok(pageCount > 1);
  const contents = streams(bytes);
  assert.equal(contents.length, pageCount);
  assert.match(streams(build([row(1)]))[0].content, new RegExp(`\\(Page 1 of 1\\)`));
  const allDrawn = [];
  for (const [index, page] of contents.entries()) {
    assert.match(page.content, /\(Project\)/);
    assert.match(page.content, new RegExp(`\\(Page ${index + 1} of ${pageCount}\\)`));
    assert.match(page.content, /\(Total 140 h\)/);
    allDrawn.push(...drawn(page.content));
  }
  // Every issue number is drawn exactly once even though pages differ in height.
  const issues = allDrawn.filter((line) => /^#\d+ /.test(line));
  assert.equal(issues.length, 70);
  assert.equal(new Set(issues).size, 70);
});

test('continues a single row on the next page when its text outgrows the page', () => {
  const comment = 'A'.repeat(6000);
  const contents = streams(build([row(1, { comments: comment })]));
  assert.ok(contents.length > 1, 'a huge row must spill onto another page');
  const runs = contents.flatMap((page) => drawn(page.content)).filter((line) => /^A+$/.test(line));
  assert.equal(runs.join('').length, comment.length, 'every character survives the page break');
  for (const page of contents) assert.match(page.content, /\(Project\)/); // header repeats
});

test('allocates narrow columns their content and gives the rest to prose', () => {
  const available = 774;
  const measured = measureColumns(headers, [
    row(1, { spent_on: '02/09/2026', comments: 'A short note' }),
  ], available);
  const widths = allocateColumnWidths(measured, available);
  assert.ok(Math.abs(widths.reduce((sum, width) => sum + width, 0) - available) < 0.01);
  assert.ok(textWidth('02/09/2026', 7.2) + 7 <= widths[1], 'dates must not wrap');

  // Too many columns for the page still yields a usable, exactly-sized table.
  const crowded = Array.from({ length: 30 }, (_, index) => ({ key: `custom_${index}`, name: `Custom ${index}` }));
  const squeezed = allocateColumnWidths(measureColumns(crowded, [], available), available);
  assert.ok(Math.abs(squeezed.reduce((sum, width) => sum + width, 0) - available) < 0.01);
  assert.throws(() => buildTimesheetPDF({ headers: [], rows: [] }), /without columns/);
  assert.throws(
    () => buildTimesheetPDF({ headers: [{ key: 'total_hours', name: 'Total (h)' }], rows: [] }),
    /without columns/,
  );
});

test('no drawn line ever reaches outside its own cell, wrapped lines included', () => {
  // Guards the class of bug where a wrong advance width made text overflow and
  // get sliced by the per-cell clip rect. Enough columns that cells really wrap,
  // and bold headers measured with the bold factor.
  const wide = [...headers, ...Array.from({ length: 8 }, (_, index) => ({
    key: `custom_${index}`,
    name: `Custom keeper upper ${index}`,
  }))];
  const rows = [
    row(1, {
      project: 'UPKEEP_P KEEP UP',
      issue_name: '#42 PULL UP KEEP PICKUP',
      comments: 'Upkeep pulls quickly keep picking up pace for every keeper',
    }),
  ];
  const contents = streams(build(rows, { headers: wide }));
  const clip = /q ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) re W n\n([\s\S]*?)\nQ/g;
  const line = /BT \/(F\d) ([\d.]+) Tf [\d. ]+rg 1 0 0 1 ([\d.]+) (-?[\d.]+) Tm \((.*?)\) Tj ET/g;
  const pad = 3;
  let checked = 0;
  let wrappedCells = 0;
  for (const page of contents) {
    for (const [, clipX, , clipW, , block] of page.content.matchAll(clip)) {
      // The title band is clipped to the page width, not to a table cell.
      if (block.includes('15 Tf')) continue;
      const lines = [...block.matchAll(line)];
      if (lines.length > 1) wrappedCells++;
      for (const [, font, size, textX, , text] of lines) {
        const bold = font === 'F2' ? BOLD_FACTOR : 1;
        const width = textWidth(text.replace(/\\([\\()])/g, '$1'), Number(size)) * bold;
        assert.ok(Number(textX) >= Number(clipX) + pad - 0.01, `text starts left of its cell: ${text}`);
        assert.ok(
          Number(textX) + width <= Number(clipX) + Number(clipW) - pad + 0.5,
          `"${text}" overflows its cell by ${(Number(textX) + width - Number(clipX) - Number(clipW) + pad).toFixed(2)}pt`,
        );
        checked++;
      }
    }
  }
  assert.ok(wrappedCells > 0, 'the fixture must produce wrapped, multi-line cells');
  assert.ok(checked > 10, `expected to check cell text, checked ${checked}`);
});

test('appends the hours summary on its own pages with bold subtotals', () => {
  const summary = {
    total: 10,
    sites: [{
      index: 0,
      label: 'GenAI - AI Hub',
      hours: 10,
      share: 100,
      projects: [
        { name: 'Hub', hours: 8, share: 80 },
        { name: 'BISE', hours: 2, share: 20 },
      ],
    }],
  };
  const bytes = build([row(1), row(2)], { summary, totalHours: 10 });
  const pages = streams(bytes);
  const lines = pages.flatMap((page) => drawn(page.content));
  assert.ok(lines.includes('Hours by project'));
  assert.ok(lines.includes('Site total'));
  // The panel has no activity breakdown, so neither does the report.
  assert.equal(lines.includes('Hours by activity'), false);
  // Page 1 stays the detail table; the summary always starts on a new page.
  assert.equal(pages[0].content.includes('Hours by project'), false);
  // Every page names the report, so a printed summary page is self-explanatory.
  for (const page of pages) assert.ok(drawn(page.content).includes('Climb IT - pontaj'));
  // The site subtotal row carries the site's share of the month.
  assert.match(pages[1].content, /\(100\.0%\)/);
  // A single-project site prints once, with no duplicate subtotal row.
  const single = streams(build([row(1)], {
    summary: { total: 2, sites: [{ index: 0, label: 'Taskman', hours: 2, share: 100, projects: [{ name: 'Only', hours: 2, share: 100 }] }] },
  }));
  const singleLines = drawn(single.at(-1).content);
  assert.equal(singleLines.includes('Site total'), false);
  assert.ok(singleLines.includes('Only'));
  assert.equal(pages.length, 2); // detail + one summary page
  assert.equal(Number(asText(bytes).match(/\/Count (\d+)/)[1]), pages.length);
  for (const [index, page] of pages.entries()) {
    assert.match(page.content, new RegExp(`\\(Page ${index + 1} of ${pages.length}\\)`));
  }
  // Subtotal and total rows are bold (Helvetica-Bold), detail rows are not.
  const summaryPage = pages[1];
  assert.match(summaryPage.content, /\/F2 7\.2 Tf [\d. ]+rg 1 0 0 1 [\d.]+ [\d.]+ Tm \(Site total\)/);

  // No hours means no summary pages at all.
  assert.equal(streams(build([row(1)], { summary: { total: 0, sites: [] } })).length, 1);
});

test('the CSV total column is replaced by the PDF footer total', () => {
  const [page] = streams(build([row(1)], {
    headers: [...headers, { key: 'total_hours', name: 'Total (h)' }],
  }));
  assert.doesNotMatch(page.content, /Total \\\(h\\\)/);
  assert.match(page.content, /\(Total 2 h\)/);
});

test('downloadPDF hands the generated bytes over as an application/pdf download', async (t) => {
  let downloadedBlob, clicked = false, removed = false, revoked;
  const link = { click: () => { clicked = true; } };
  t.mock.method(URL, 'createObjectURL', (blob) => { downloadedBlob = blob; return 'blob:fixture'; });
  t.mock.method(URL, 'revokeObjectURL', (url) => { revoked = url; });
  const originalDocument = globalThis.document;
  globalThis.document = {
    createElement: () => link,
    body: { appendChild() {}, removeChild() { removed = true; } },
  };
  t.after(() => { if (originalDocument === undefined) delete globalThis.document; else globalThis.document = originalDocument; });

  t.mock.timers.enable({ apis: ['setTimeout'] });
  const bytes = build([row(1)]);
  downloadPDF(bytes, 'Timesheet (2026-09-01 - 2026-09-30).pdf');
  assert.equal(downloadedBlob.type, 'application/pdf');
  assert.equal(link.download, 'Timesheet (2026-09-01 - 2026-09-30).pdf');
  assert.deepEqual([...new Uint8Array(await downloadedBlob.arrayBuffer()).slice(0, 5)], [...'%PDF-'].map((c) => c.charCodeAt(0)));
  assert.equal(clicked, true);
  assert.equal(removed, true);
  // Two downloads start in one tick, so the blob URL must outlive the click.
  assert.equal(revoked, undefined);
  t.mock.timers.tick(REVOKE_DELAY_MS);
  assert.equal(revoked, 'blob:fixture');
});
