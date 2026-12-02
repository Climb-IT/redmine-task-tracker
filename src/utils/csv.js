import { downloadBlob } from "./download.js";

// `delimiter` is a settings choice: Excel in a locale with decimal commas needs
// semicolons before it will split the columns.
export function arrayToCSV(data, headers, delimiter = ",") {
  const csvHeaders = headers.map((h) => parseString(h.name, delimiter)).join(delimiter);
  const csvRows = data.map((row) =>
    headers.map((h) => parseString(row[h.key], delimiter)).join(delimiter)
  );
  return [csvHeaders, ...csvRows].join("\n");
}

export function downloadCSV(csv, filename) {
  // A UTF-8 BOM makes Excel detect names/comments with diacritics correctly.
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
  downloadBlob(blob, filename);
}

function parseString(value, delimiter = ",") {
  if (value == null) return "";

  // Quoting alone does not stop spreadsheet formula injection.
  const stringValue = typeof value === "string" && /^[=+\-@\t\r]/.test(value)
    ? `\'${value}`
    : String(value);
  // Escape quotes and wrap in quotes if contains comma/newline/quote
  return stringValue.includes(delimiter) ||
    stringValue.includes("\n") ||
    stringValue.includes('"') ||
    /\s/.test(stringValue)
    ? `"${stringValue.replace(/"/g, '""')}"`
    : stringValue;
}
