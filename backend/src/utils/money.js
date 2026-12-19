const RUPEE_STRING_RE = /^\d+(?:\.\d{1,2})?$/;

export function rupeesToPaise(input) {
  if (input === null || input === undefined) {
    return null;
  }
  const raw = typeof input === 'number' ? String(input) : String(input).trim();
  const cleaned = raw.replace(/,/g, '');
  if (!RUPEE_STRING_RE.test(cleaned)) {
    return null;
  }

  const [wholePart, fracPart = ''] = cleaned.split('.');
  const whole = Number.parseInt(wholePart, 10);
  const paiseFraction = Number.parseInt((fracPart + '00').slice(0, 2), 10);
  const totalPaise = whole * 100 + paiseFraction;

  if (!Number.isSafeInteger(totalPaise) || totalPaise <= 0) {
    return null;
  }
  return totalPaise;
}
