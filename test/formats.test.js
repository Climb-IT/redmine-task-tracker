import test from 'node:test';
import assert from 'node:assert/strict';
import { CSV_DELIMITERS, EXPORT_FORMATS, sanitizeCsvDelimiter, sanitizeExportFormats } from '../src/utils/formats.js';

test('export format toggles default to on and only an explicit false disables one', () => {
  assert.deepEqual(sanitizeExportFormats(undefined), { csv: true, pdf: true });
  assert.deepEqual(sanitizeExportFormats({}), { csv: true, pdf: true });
  assert.deepEqual(sanitizeExportFormats({ pdf: false }), { csv: true, pdf: false });
  assert.deepEqual(sanitizeExportFormats({ csv: false, pdf: false }), { csv: false, pdf: false });
  assert.deepEqual(sanitizeExportFormats('nope'), { csv: true, pdf: true });
});

test('CSV delimiter settings only accept the two offered separators', () => {
  assert.deepEqual(CSV_DELIMITERS.map((option) => option.value), [',', ';']);
  assert.equal(sanitizeCsvDelimiter(undefined), ',');
  assert.equal(sanitizeCsvDelimiter(';'), ';');
  assert.equal(sanitizeCsvDelimiter('|'), ',');
});
