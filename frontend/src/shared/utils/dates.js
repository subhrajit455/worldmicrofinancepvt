const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
];

const istFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

export function currentIstYearMonth() {
  const iso = istFormatter.format(new Date());
  const [year, month] = iso.split('-');
  return { year, month };
}

export function currentIstMonth() {
  const { year, month } = currentIstYearMonth();
  return `${year}-${month}`;
}

export function formatDate(value) {
  if (!value) {
    return '-';
  }
  const datePart = String(value).slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (!match) {
    return String(value);
  }
  const year = match[1];
  const monthIdx = Number.parseInt(match[2], 10) - 1;
  const day = match[3];
  const monthName = MONTHS[monthIdx];
  if (!monthName) {
    return String(value);
  }
  return `${day} ${monthName} ${year}`;
}

export function formatMonth(value) {
  if (!value) {
    return '-';
  }
  const match = /^(\d{4})-(\d{2})$/.exec(String(value).trim());
  if (!match) {
    return String(value);
  }
  const monthIdx = Number.parseInt(match[2], 10) - 1;
  const monthName = MONTHS[monthIdx];
  if (!monthName) {
    return String(value);
  }
  return `${monthName} ${match[1]}`;
}
