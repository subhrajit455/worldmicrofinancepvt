const MIN_START_DATE = new Date('2000-01-01T00:00:00.000Z');
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DMY_DATE_RE = /^(\d{2})[-/](\d{2})[-/](\d{4})$/;
const MONTH_RE = /^(\d{4})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

const istDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

function buildUtcMidnight(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export function formatUtcDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return '';
  }
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayIstString() {
  return istDateFormatter.format(new Date());
}

export function todayIst() {
  return parseIsoDateString(todayIstString());
}

export function currentIstMonth() {
  return todayIstString().slice(0, 7);
}

export function daysBetweenUtc(fromDate, toDate) {
  const from =
    typeof fromDate === 'string' ? parseIsoDateString(fromDate) : fromDate;
  const to = typeof toDate === 'string' ? parseIsoDateString(toDate) : toDate;
  if (!from || !to) {
    return 0;
  }
  return Math.round((to.getTime() - from.getTime()) / MS_PER_DAY);
}

export function getDueDateForMonth(customer, month) {
  const match = MONTH_RE.exec(String(month || '').trim());
  if (!match || !customer?.loanStartDate) {
    return null;
  }

  const startDate =
    customer.loanStartDate instanceof Date
      ? customer.loanStartDate
      : parseIsoDateString(String(customer.loanStartDate));
  if (!startDate) {
    return null;
  }

  const targetYear = Number.parseInt(match[1], 10);
  const targetMonth = Number.parseInt(match[2], 10);
  if (targetMonth < 1 || targetMonth > 12) {
    return null;
  }

  const startYear = startDate.getUTCFullYear();
  const startMonthIdx = startDate.getUTCMonth();
  const startDay = startDate.getUTCDate();
  const dueDay = customer.emiDueDay;
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 28) {
    return null;
  }

  let firstYear = startYear;
  let firstMonthIdx = dueDay > startDay ? startMonthIdx : startMonthIdx + 1;
  if (firstMonthIdx > 11) {
    firstYear += 1;
    firstMonthIdx = 0;
  }

  const offset =
    targetYear * 12 + (targetMonth - 1) - (firstYear * 12 + firstMonthIdx);

  if (offset < 0 || offset >= customer.durationMonths) {
    return null;
  }

  return new Date(Date.UTC(targetYear, targetMonth - 1, dueDay));
}

export function getMaxStartDate() {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear() + 1, now.getUTCMonth(), now.getUTCDate())
  );
}

export function isWithinStartDateBounds(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return false;
  }
  return date >= MIN_START_DATE && date <= getMaxStartDate();
}

export function parseIsoDateString(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const match = ISO_DATE_RE.exec(value.trim());
  if (!match) {
    return null;
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  return buildUtcMidnight(year, month, day);
}

export function parseUploadDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return buildUtcMidnight(
      value.getUTCFullYear(),
      value.getUTCMonth() + 1,
      value.getUTCDate()
    );
  }

  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();

  const isoDate = parseIsoDateString(trimmed);
  if (isoDate) {
    return isoDate;
  }

  const dmyMatch = DMY_DATE_RE.exec(trimmed);
  if (dmyMatch) {
    const day = Number.parseInt(dmyMatch[1], 10);
    const month = Number.parseInt(dmyMatch[2], 10);
    const year = Number.parseInt(dmyMatch[3], 10);
    return buildUtcMidnight(year, month, day);
  }

  return null;
}
