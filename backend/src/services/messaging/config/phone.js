export function toTenDigitIndian(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

export function toInternationalFormat(phone) {
  const national = toTenDigitIndian(phone);
  if (/^[6-9]\d{9}$/.test(national)) {
    return `91${national}`;
  }
  return national;
}
