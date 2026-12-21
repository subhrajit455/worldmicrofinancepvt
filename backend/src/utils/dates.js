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

export function formatIstDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return '';
  }
  return istDateFormatter.format(date);
}

const IST_OFFSET_MS = 330 * 60 * 1000;

export function istDayRange(dateStr) {
  const utcDay = parseIsoDateString(dateStr);
  if (!utcDay) {
    return null;
  }
  const start = new Date(utcDay.getTime() - IST_OFFSET_MS);
  const nextStart = new Date(start.getTime() + MS_PER_DAY);
  return { start, nextStart };
}

export function istMonthRange(monthStr) {
  const match = MONTH_RE.exec(String(monthStr || '').trim());
  if (!match) {
    return null;
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  if (month < 1 || month > 12) {
    return null;
  }
  const firstUtc = buildUtcMidnight(year, month, 1);
  if (!firstUtc) {
    return null;
  }
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextUtc = buildUtcMidnight(nextYear, nextMonth, 1);
  return {
    start: new Date(firstUtc.getTime() - IST_OFFSET_MS),
    nextStart: new Date(nextUtc.getTime() - IST_OFFSET_MS)
  };
}

export function istRangeFromDates(fromStr, toStr) {
  const fromRange = fromStr ? istDayRange(fromStr) : null;
  const toRange = toStr ? istDayRange(toStr) : null;
  if (fromStr && !fromRange) {
    return null;
  }
  if (toStr && !toRange) {
    return null;
  }
  return {
    start: fromRange ? fromRange.start : null,
    nextStart: toRange ? toRange.nextStart : null
  };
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

export function getScheduledMonths(customer) {
  if (!customer?.loanStartDate || !Number.isInteger(customer.durationMonths) || customer.durationMonths < 1) {
    return [];
  }

  const startDate =
    customer.loanStartDate instanceof Date
      ? customer.loanStartDate
      : parseIsoDateString(String(customer.loanStartDate));
  if (!startDate) {
    return [];
  }

  const dueDay = customer.emiDueDay;
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 28) {
    return [];
  }

  const startYear = startDate.getUTCFullYear();
  const startMonthIdx = startDate.getUTCMonth();
  const startDay = startDate.getUTCDate();

  let firstYear = startYear;
  let firstMonthIdx = dueDay > startDay ? startMonthIdx : startMonthIdx + 1;
  if (firstMonthIdx > 11) {
    firstYear += 1;
    firstMonthIdx = 0;
  }

  const schedule = [];
  for (let i = 0; i < customer.durationMonths; i += 1) {
    const dueDate = new Date(Date.UTC(firstYear, firstMonthIdx + i, dueDay));
    const y = dueDate.getUTCFullYear();
    const m = String(dueDate.getUTCMonth() + 1).padStart(2, '0');
    schedule.push({
      month: `${y}-${m}`,
      dueDate
    });
  }
  return schedule;
}

export function getDueDateForMonth(customer, month) {
  const match = MONTH_RE.exec(String(month || '').trim());
  if (!match) {
    return null;
  }
  const target = `${match[1]}-${match[2]}`;
  const entry = getScheduledMonths(customer).find((item) => item.month === target);
  return entry ? entry.dueDate : null;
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
