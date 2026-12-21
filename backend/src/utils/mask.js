const MAX_STARS = 6;

function maskWord(word) {
  if (word.length <= 1) {
    return word;
  }
  if (word.length === 2) {
    return `${word[0]}*`;
  }
  const starCount = Math.min(MAX_STARS, word.length - 2);
  return `${word[0]}${' *'.repeat(0)}${'*'.repeat(starCount)}${word[word.length - 1]}`;
}

export function maskName(name) {
  if (typeof name !== 'string' || name.trim().length === 0) {
    return '';
  }
  return name
    .trim()
    .split(/\s+/)
    .map((word) => maskWord(word))
    .join(' ');
}

export function maskPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  const lastFour = digits.slice(-4);
  if (lastFour.length < 4) {
    return '+91 ********';
  }
  return `+91 ******${lastFour}`;
}
