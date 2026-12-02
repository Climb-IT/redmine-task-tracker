// Export format identifiers shared by the settings, the export service, and the
// PDF/CSV writers. Defined once so a new format cannot drift between them.

export const EXPORT_FORMATS = ['csv', 'pdf'];

export const EXPORT_FORMAT_LABELS = { csv: 'CSV', pdf: 'PDF' };

/**
 * Stored export-format toggles default to on: anything not explicitly false is
 * enabled, so installs predating the setting keep exporting both files.
 */
export function sanitizeExportFormats(value) {
  const stored = value && typeof value === 'object' ? value : {};
  const formats = {};
  for (const format of EXPORT_FORMATS) formats[format] = stored[format] !== false;
  return formats;
}

export const CSV_DELIMITERS = [
  { value: ',', label: 'Comma' },
  { value: ';', label: 'Semicolon' },
];

// Only two separators are offered; anything else falls back to the comma.
export function sanitizeCsvDelimiter(value) {
  return value === ';' ? ';' : ',';
}
