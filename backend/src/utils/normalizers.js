export function normalizeName(value) {
  if (typeof value !== 'string') {
    return '';
  }
  return value.trim().replace(/\s+/g, ' ');
}

export function normalizeEmail(value) {
  if (typeof value !== 'string') {
    return '';
  }
  return value.trim().toLowerCase();
}

export function normalizeLoanNumber(value) {
  if (typeof value !== 'string') {
    return '';
  }
  return value.trim().toUpperCase();
}

export function normalizePhone(value) {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return '';
  }
  let digits = String(value).trim().replace(/[\s-]+/g, '');
  if (digits.startsWith('+91')) {
    digits = digits.slice(3);
  } else if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits;
}

export function startsWithFormulaChar(value) {
  if (typeof value !== 'string') {
    return false;
  }
  return /^[=+\-@]/.test(value.trim());
}
