const RUPEE_RE = /^\d+(?:\.\d{1,2})?$/;

export function rupeesToPaiseAllowZero(input) {
  if (input === null || input === undefined) {
    return null;
  }
  const cleaned = String(input).trim().replace(/,/g, '');
  if (!RUPEE_RE.test(cleaned)) {
    return null;
  }

  const [wholePart, fracPart = ''] = cleaned.split('.');
  const whole = Number.parseInt(wholePart, 10);
  const paiseFraction = Number.parseInt((fracPart + '00').slice(0, 2), 10);
  const totalPaise = whole * 100 + paiseFraction;

  if (!Number.isSafeInteger(totalPaise) || totalPaise < 0) {
    return null;
  }
  return totalPaise;
}

export function rupeesToPaise(input) {
  const totalPaise = rupeesToPaiseAllowZero(input);
  if (totalPaise === null || totalPaise <= 0) {
    return null;
  }
  return totalPaise;
}

export function paiseToRupeesInput(paise) {
  if (!Number.isInteger(paise) || paise < 0) {
    return '';
  }
  const rupees = Math.floor(paise / 100);
  const remainder = paise % 100;
  if (remainder === 0) {
    return String(rupees);
  }
  return `${rupees}.${String(remainder).padStart(2, '0')}`;
}

export function formatPaise(paise) {
  const safePaise = Number.isFinite(paise) ? Math.round(paise) : 0;
  const rupees = safePaise / 100;
  return `Rs ${rupees.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}
