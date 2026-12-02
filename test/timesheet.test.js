import test from 'node:test';
import assert from 'node:assert/strict';
import { createTimesheet, timesheetFilename } from '../src/utils/timesheet.js';
import { getMonthRange } from '../src/utils/datetime.js';
import { arrayToCSV, downloadCSV } from '../src/utils/csv.js';
import { REVOKE_DELAY_MS } from '../src/utils/download.js';

const range = { from: '2026-09-01', to: '2026-09-30' };
const users = [
  { id: 11, firstname: 'First', lastname: 'User', login: 'first' },
  { id: 22, firstname: 'Second', lastname: 'User', login: 'second' },
];
const entry = (id, day, issue, extra = {}) => ({
  id, spent_on: `2026-09-${day}`, issue_id: issue,
  hours: 2, project: 'Example', activity: 'Development', comments: '', ...extra,
});
const sites = [
  { title: 'First site', url: 'https://first.example.test' },
  { title: 'Second site', url: 'https://second.example.test' },
];
function apiFor(entries, overrides = {}) {
  return {
    loadUsers: async () => users,
    loadTimeEntries: async () => entries,
    fetchIssuesByIds: async (_site, ids) => ids.map((id) => ({ id, subject: `Issue ${id}` })),
    ...overrides,
  };
}

// Parse generated CSV, including quoted commas, quotes, and multiline comments.
function parseCSV(csv, delimiter = ',') {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (c === '"' && quoted && csv[i + 1] === '"') { cell += '"'; i++; }
    else if (c === '"') quoted = !quoted;
    else if (!quoted && (c === delimiter || c === '\n')) {
      row.push(cell); cell = '';
      if (c === '\n') { rows.push(row); row = []; }
    } else cell += c;
  }
  row.push(cell); rows.push(row);
  const headers = rows.shift();
  return rows.map((values) => Object.fromEntries(headers.map((h, i) => [h, values[i]])));
}

test('exports without cached users or timeEntries, fetching the exact selected period', async () => {
  const calls = [];
  const result = await createTimesheet([sites[0]], range, apiFor([
    { '2026-09-01': [entry(1, '01', 42)] },
  ], {
    loadUsers: async (configured) => { calls.push(['users', configured]); return users; },
    loadTimeEntries: async (configured, from, to) => {
      calls.push(['time', from, to]);
      return [{ '2026-09-01': [entry(1, '01', 42)] }];
    },
  }));
  assert.equal(result.rowCount, 1);
  assert.equal(calls[0][0], 'users');
  assert.deepEqual(calls[1], ['time', range.from, range.to]);
  assert.equal(parseCSV(result.csv)[0]['User ID'], '11');
  assert.equal(result.filename, 'Timesheet (2026-09-01 - 2026-09-30).csv');
});

test('groups in configuration order, then sorts by ISO date, numeric issue ID, entry ID', async () => {
  const result = await createTimesheet(sites, range, apiFor([
    { later: [entry(4, '10', 9)], earlier: [entry(3, '02', 10), entry(2, '02', 2), entry(1, '02', 2)] },
    { first: [entry(5, '01', 2)] },
  ]));
  const rows = parseCSV(result.csv);
  assert.equal(result.csv.split('\n')[0].startsWith('Project,Date,'), true);
  assert.equal(Object.hasOwn(rows[0], 'Redmine Site'), false);
  assert.deepEqual(rows.slice(0, -1).map((r) => [r['User ID'], r.Date, r.Issue]), [
    ['11', '02/09/2026', '#2 Issue 2'],
    ['11', '02/09/2026', '#2 Issue 2'],
    ['11', '02/09/2026', '#10 Issue 10'],
    ['11', '10/09/2026', '#9 Issue 9'],
    ['22', '01/09/2026', '#2 Issue 2'],
  ]);
  assert.equal(rows.at(-1)['Total (h)'], '10');
  assert.equal(result.totalHours, 10);
  assert.equal(rows[0].Name, 'First User');
});

test('looks issue subjects up for every site at once, keeping configuration order', async () => {
  let started = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const api = apiFor([
    { day: [entry(1, '01', 2)] }, { day: [entry(2, '01', 2)] },
  ], {
    fetchIssuesByIds: async (site, ids) => {
      started += 1;
      if (started === 2) release();
      await gate;
      return ids.map((id) => ({ id, subject: site.title }));
    },
  });
  const result = await createTimesheet(sites, range, api);
  assert.equal(started, 2, 'both sites must be in flight before either resolves');
  const rows = parseCSV(result.csv);
  assert.deepEqual(rows.slice(0, -1).map((row) => row.Issue), ['#2 First site', '#2 Second site']);
});

test('keeps same-number issues isolated by Redmine site', async () => {
  const result = await createTimesheet(sites, range, apiFor([
    { day: [entry(1, '01', 2)] }, { day: [entry(2, '01', 2)] },
  ], { fetchIssuesByIds: async (site) => [{ id: 2, subject: site.title }] }));
  const rows = parseCSV(result.csv);
  assert.equal(rows[0].Issue, '#2 First site');
  assert.equal(rows[1].Issue, '#2 Second site');
  assert.equal(rows[1]['User ID'], '22');
});

test('preserves unavailable/deleted issues and project-only time instead of crashing', async () => {
  const calls = [];
  const result = await createTimesheet(sites, range, apiFor([
    { day: [entry(1, '01', 42)] }, { day: [entry(2, '01', undefined)] },
  ], { fetchIssuesByIds: async (_site, ids) => { calls.push(ids); return []; } }));
  const rows = parseCSV(result.csv);
  assert.equal(rows[0].Issue, '#42');
  assert.equal(rows[1].Issue, '');
  assert.deepEqual(calls, [[42]]);
  assert.match(result.warnings[0], /#42/);
  assert.equal(result.totalHours, 4);
});

test('preserves custom fields across sites, zero/false, multivalues and multiline UTF-8 text', async () => {
  const comment = 'Ședință, review "code"\nNext line';
  const result = await createTimesheet(sites, range, apiFor([
    { day: [entry(1, '01', 1, { custom_fields: [
      { name: 'Notes', value: comment },
      { name: 'Payment Reference ID', value: 'reference' },
      { name: 'hours', value: 'do not overwrite' },
      { name: 'Hours', value: 999 },
    ] })] },
    { day: [entry(2, '01', 2, { custom_fields: [
      { name: 'Expenses', value: 0 }, { name: 'Approved', value: false },
      { name: 'Tags', value: ['one', 'two'] },
    ] })] },
  ]));
  const rows = parseCSV(result.csv);
  assert.equal(rows[0].Notes, comment);
  assert.equal(rows[0]['Payment Reference ID'], 'reference');
  assert.equal(rows[0].Hours, '2');
  assert.equal(rows[0]['Hours (custom field)'], '999');
  assert.equal(rows[0].hours, 'do not overwrite');
  assert.equal(rows[1].Expenses, '0');
  assert.equal(rows[1].Approved, 'false');
  assert.equal(rows[1].Tags, 'one; two');
});

test('custom field labels stay unique even when they collide with generated replacement labels', async () => {
  const fields = [
    { name: 'Hours', value: 'core collision' },
    { name: 'Hours (custom field)', value: 'replacement collision' },
    { name: 'Hours (custom field 2)', value: 'suffix collision' },
  ];
  for (const custom_fields of [fields, [...fields].reverse()]) {
    const result = await createTimesheet([sites[0]], range, apiFor([
      { day: [entry(1, '01', 1, { custom_fields })] },
    ]));
    const headers = result.csv.split('\n')[0].split(',');
    assert.equal(new Set(headers).size, headers.length);
    const [row] = parseCSV(result.csv);
    assert.equal(row.Hours, '2');
    for (const field of fields) assert.ok(Object.values(row).includes(field.value));
  }
});

test('excludes out-of-period stale entries and does not mutate input order', async () => {
  const entries = [entry(2, '10', 2), entry(1, '01', 1), entry(3, '01', 1, { spent_on: '2026-08-01' })];
  const result = await createTimesheet([sites[0]], range, apiFor([{ day: entries }]));
  assert.equal(result.rowCount, 2);
  assert.deepEqual(entries.map((e) => e.id), [2, 1, 3]);
});

test('decimal hour totals are numeric and do not leak floating-point artifacts', async () => {
  const result = await createTimesheet([sites[0]], range, apiFor([
    { day: [entry(1, '01', 1, { hours: '0.1' }), entry(2, '01', 1, { hours: 0.2 })] },
  ]));
  assert.equal(result.totalHours, 0.3);
  assert.equal(parseCSV(result.csv).at(-1)['Total (h)'], '0.3');
});

test('reports actionable errors for missing users, empty exports, bad hours and network errors', async () => {
  await assert.rejects(createTimesheet([], range, apiFor([])), /Configure a Redmine site/);
  await assert.rejects(createTimesheet([sites[0]], range, apiFor([{}], { loadUsers: async () => [undefined] })), /Could not load your Redmine user/);
  await assert.rejects(createTimesheet([sites[0]], range, apiFor([{}])), /No time entries found/);
  await assert.rejects(createTimesheet([sites[0]], range, apiFor([{ day: [entry(1, '01', 1, { hours: 'bad' })] }])), /Invalid hours/);
  await assert.rejects(createTimesheet([sites[0]], range, apiFor([{ day: [entry(1, '01', 1)] }], {
    fetchIssuesByIds: async () => { throw new Error('HTTP 403'); },
  })), /HTTP 403/);
});

test('drops the billing columns from the CSV and the PDF', async () => {
  const result = await createTimesheet([sites[0]], range, apiFor([
    { day: [entry(1, '01', 1, { custom_fields: [
      { name: 'Payment Reference ID', value: 'REF-1' },
      { name: 'Payment Performed Class', value: 'PERFORMED-VALUE' },
      { name: 'invoiced', value: 'INVOICE-VALUE' },
      { name: 'Billable', value: 'BILLABLE-VALUE' },
    ] })] },
  ]));
  const [row] = parseCSV(result.csv);
  assert.equal(row['Payment Reference ID'], 'REF-1');
  for (const dropped of ['Payment Performed Class', 'Invoiced', 'invoiced', 'Billable']) {
    assert.equal(Object.hasOwn(row, dropped), false, `${dropped} must not be exported`);
  }
  assert.equal(result.csv.includes('INVOICE-VALUE'), false);
  assert.equal(result.csv.includes('BILLABLE-VALUE'), false);
  assert.equal(result.csv.includes('PERFORMED-VALUE'), false);
  const pdf = Buffer.from(result.pdf).toString('latin1');
  for (const value of ['INVOICE-VALUE', 'BILLABLE-VALUE', 'PERFORMED-VALUE']) {
    assert.equal(pdf.includes(value), false, `${value} must not reach the PDF`);
  }
  assert.match(pdf, /REF-1/);
});

test('omits the Comments column from both files', async () => {
  const result = await createTimesheet([sites[0]], range, apiFor([
    { day: [entry(1, '01', 1, { comments: 'COMMENT-TEXT' })] },
  ]));
  const header = result.csv.split('\n')[0];
  assert.equal(header.includes('Comments'), false);
  assert.equal(result.csv.includes('COMMENT-TEXT'), false);
  const pdf = Buffer.from(result.pdf).toString('latin1');
  assert.equal(pdf.includes('COMMENT-TEXT'), false);
  assert.equal(/\(Comments\)/.test(pdf), false);
  // Everything else still travels.
  assert.match(header, /^Project,Date,/);
  assert.match(header, /Hours/);
});

test('builds only the export formats enabled in Settings', async () => {
  const api = apiFor([{ day: [entry(1, '01', 1)] }]);
  const csvOnly = await createTimesheet([sites[0]], range, api, 'Climb IT', { formats: ['csv'] });
  assert.equal(typeof csvOnly.csv, 'string');
  assert.equal(csvOnly.pdf, undefined);
  assert.equal(csvOnly.filename, 'Climb IT (2026-09-01 - 2026-09-30).csv');
  assert.equal(csvOnly.pdfFilename, 'Climb IT (2026-09-01 - 2026-09-30).pdf');

  const pdfOnly = await createTimesheet([sites[0]], range, api, 'Climb IT', { formats: ['pdf'] });
  assert.equal(pdfOnly.csv, undefined);
  assert.equal(Buffer.from(pdfOnly.pdf).toString('latin1').slice(0, 8), '%PDF-1.4');

  const both = await createTimesheet([sites[0]], range, api, 'Climb IT');
  assert.equal(typeof both.csv, 'string');
  assert.equal(Buffer.from(both.pdf).toString('latin1').slice(0, 5), '%PDF-');

  await assert.rejects(
    createTimesheet([sites[0]], range, api, 'Climb IT', { formats: [] }),
    /at least one export format/,
  );
});

test('one export produces the CSV and the matching PDF from the same rows', async () => {
  const result = await createTimesheet([sites[0]], range, apiFor([
    { day: [entry(1, '01', 1, { custom_fields: [
      { name: 'Notes', value: 'Ședință de review' },
      { name: 'Payment Reference ID', value: 'REF-7' },
    ] })] },
  ]), 'Climb IT - pontaj');
  assert.equal(result.filename, 'Climb IT - pontaj (2026-09-01 - 2026-09-30).csv');
  assert.equal(result.pdfFilename, 'Climb IT - pontaj (2026-09-01 - 2026-09-30).pdf');
  const pdf = Buffer.from(result.pdf).toString('latin1');
  assert.equal(pdf.startsWith('%PDF-1.4\n'), true);
  assert.equal(pdf.endsWith('%%EOF\n'), true);
  assert.match(pdf, /\/Title \(Climb IT - pontaj\)/);
  assert.match(pdf, /\(01\/09\/2026 - 30\/09\/2026 \| 1 entry\)/);
  assert.match(pdf, /\(Sedinta de review\)/); // Folded to the base-14 glyph set.
  assert.match(pdf, /\(Payment Ref/); // Custom field columns travel too.
  assert.match(pdf, /\(REF-7\)/);
  assert.match(pdf, /\(Total 2 h\)/);
  assert.equal(parseCSV(result.csv)[0].Notes, 'Ședință de review'); // CSV keeps Unicode.
});

test('filename defaults, configurable name, and unsafe path characters', () => {
  assert.equal(timesheetFilename(range.from, range.to, '  Climb IT - pontaj  '), 'Climb IT - pontaj (2026-09-01 - 2026-09-30).csv');
  assert.match(timesheetFilename(range.from, range.to, '  '), /^Timesheet /);
  assert.match(timesheetFilename(range.from, range.to, 'Company/Dept:One'), /^Company-Dept-One /);
});

test('month ranges handle leap years and invalid inputs', () => {
  assert.deepEqual(getMonthRange('2026-09'), range);
  assert.equal(getMonthRange('2028-02').to, '2028-02-29');
  assert.equal(getMonthRange('2026-02').to, '2026-02-28');
  for (const invalid of ['', '2026-13', '2026-00', '2026-1', '0099-01']) {
    assert.throws(() => getMonthRange(invalid), /valid timesheet month/);
  }
});

test('semicolon delimiter splits columns for comma-decimal Excel locales', async () => {
  const result = await createTimesheet([sites[0]], range, apiFor([
    { day: [entry(1, '01', 1, { comments: 'a, b; c', custom_fields: [
      { name: 'Notes', value: 'keep, comma; split semicolon' },
    ] })] },
  ]), 'X', { csvDelimiter: ';' });
  const header = result.csv.split('\n')[0];
  assert.equal(header.startsWith('Project;Date;'), true);
  const [row] = parseCSV(result.csv, ';');
  // A comma inside a value is left alone, a semicolon forces quoting.
  assert.equal(row.Notes, 'keep, comma; split semicolon');
  assert.match(result.csv, /"keep, comma; split semicolon"/);
  assert.doesNotMatch(result.csv, /"Project"/);

  const commas = await createTimesheet([sites[0]], range, apiFor([{ day: [entry(1, '01', 1)] }]), 'X');
  assert.equal(commas.csv.split('\n')[0].startsWith('Project,Date,'), true);
});

test('CSV neutralizes spreadsheet formulas but preserves numeric data', () => {
  for (const formula of ['=HYPERLINK("https://example.test")', '+SUM(1)', '-cmd', '@SUM(1)', '\t=1', '\r=1']) {
    assert.equal(parseCSV(arrayToCSV([{ value: formula }], [{ key: 'value', name: 'Value' }]))[0].Value, `'${formula}`);
  }
  assert.equal(arrayToCSV([{ value: -2 }], [{ key: 'value', name: 'Value' }]), 'Value\n-2');
});

test('download includes a UTF-8 BOM and releases its temporary resources', async (t) => {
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
  downloadCSV('Name\nȘtefan', 'timesheet.csv');
  assert.equal(link.download, 'timesheet.csv');
  assert.equal(clicked, true);
  assert.equal(removed, true);
  assert.equal(revoked, undefined);
  t.mock.timers.tick(REVOKE_DELAY_MS);
  assert.equal(revoked, 'blob:fixture');
  assert.deepEqual([...new Uint8Array(await downloadedBlob.arrayBuffer())].slice(0, 3), [239, 187, 191]);
});
