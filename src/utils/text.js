// Diacritics that have no canonical decomposition (Romanian ș/ț) plus common
// symbol substitutions. Shared by the PDF writer (which must stay inside the
// base-14 fonts) and by the Issues search box, so typing "sedinta" finds
// "Ședință".
export const FOLD = new Map(Object.entries({
  Ș: 'S', ș: 's', Ț: 'T', ț: 't', Ş: 'S', ş: 's', Ţ: 'T', ţ: 't',
  ß: 'ss', Æ: 'AE', æ: 'ae', Ø: 'O', ø: 'o', Œ: 'OE', œ: 'oe', Đ: 'D', đ: 'd',
  Ł: 'L', ł: 'l', ı: 'i', Þ: 'TH', þ: 'th', Ð: 'D', ð: 'd', Ŋ: 'N', ŋ: 'n',
  '€': 'EUR', '–': '-', '—': '-', '‘': "'", '’': "'", '“': '"', '”': '"',
  '…': '...', '×': 'x', '÷': '/', '·': '.', '•': '-', '\u00a0': ' ',
}));

/** Case- and accent-insensitive form used for local search. */
export function foldForSearch(value) {
  if (value == null) return '';
  let folded = '';
  for (const char of String(value).normalize('NFD')) {
    if (/\p{M}/u.test(char)) continue;
    folded += FOLD.get(char) ?? char;
  }
  return folded.toLowerCase();
}
