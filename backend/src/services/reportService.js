import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { Payment } from '../models/Payment.js';
import { MonthlyEmi } from '../models/MonthlyEmi.js';
import { Customer } from '../models/Customer.js';
import { getSettings } from './chargeSettingsService.js';
import { computeLateDays, computeBreakdown } from './chargeCalculator.js';
import {
  todayIst,
  parseIsoDateString,
  istMonthRange,
  istRangeFromDates,
  formatUtcDate,
  formatIstDate
} from '../utils/dates.js';
import { AppError } from '../utils/appError.js';

const MAX_XLSX_ROWS = 50_000;
const MAX_PDF_ROWS = 1_000;
const MAX_RANGE_DAYS = 366;

function guardText(value) {
  const s = String(value == null ? '' : value);
  if (/^[=+\-@]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

function paiseToRupeesNumber(paise) {
  const n = Math.trunc(Number(paise || 0));
  const neg = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  const whole = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  return Number(`${neg}${whole}.${rem}`);
}

function periodLabel(month, from, to) {
  if (month) {
    return month;
  }
  return `${from}_to_${to}`;
}

function validateRangeDays(from, to) {
  const start = parseIsoDateString(from);
  const end = parseIsoDateString(to);
  if (!start || !end) {
    return false;
  }
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000);
  return days <= MAX_RANGE_DAYS && days >= 0;
}

function buildPaymentFilter(month, from, to) {
  const filter = { status: 'paid' };
  if (month) {
    const range = istMonthRange(month);
    if (!range) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid month');
    }
    filter.paidAt = { $gte: range.start, $lt: range.nextStart };
  } else if (from && to) {
    if (!validateRangeDays(from, to)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `Date range must not exceed ${MAX_RANGE_DAYS} days`
      );
    }
    const range = istRangeFromDates(from, to);
    if (!range || !range.start || !range.nextStart) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid date range');
    }
    filter.paidAt = { $gte: range.start, $lt: range.nextStart };
  }
  return filter;
}

function unresolvedReviewFlag(payment) {
  if (!payment.reviewFlag) {
    return '';
  }
  if (payment.reviewResolved && payment.reviewResolved.at) {
    return '';
  }
  return payment.reviewFlag;
}

async function fetchCustomerNamesAndPhones(customerIds) {
  const ids = [...new Set(customerIds.filter(Boolean))];
  if (ids.length === 0) {
    return new Map();
  }
  const customers = await Customer.find({ _id: { $in: ids } }, 'name phone').lean();
  return new Map(
    customers.map((c) => [String(c._id), { name: c.name || '', phone: c.phone || '' }])
  );
}

function moneyCell(value) {
  return paiseToRupeesNumber(value);
}

async function writeXlsxStreamTo(targetStream, sheetName, columns, rows) {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: targetStream,
    useSharedStrings: true,
    useStyles: true
  });
  const sheet = workbook.addWorksheet(sheetName);
  sheet.columns = columns.map((c) => ({
    header: c.header,
    key: c.key,
    width: c.width,
    ...(c.numFmt ? { style: { numFmt: c.numFmt } } : {})
  }));

  for (const row of rows) {
    const added = sheet.addRow(row);
    columns.forEach((col, idx) => {
      if (col.numFmt) {
        added.getCell(idx + 1).numFmt = col.numFmt;
      }
    });
    added.commit();
  }

  await workbook.commit();
}

function writePdfTo(targetStream, columns, rows, title) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', landscape: true, margin: 32 });
    let settled = false;

    const finishReject = (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    };

    targetStream.on('error', finishReject);
    doc.on('error', finishReject);
    doc.on('end', () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    });

    doc.pipe(targetStream);

    const margin = 32;
    const usableWidth = doc.page.width - margin * 2;
    const totalDeclaredWidth = columns.reduce((acc, c) => acc + c.width, 0) || 1;
    const colWidths = columns.map((c) => (c.width / totalDeclaredWidth) * usableWidth);
    const headerTop = margin + 22;
    const rowStartTop = margin + 42;
    const bottomLimit = doc.page.height - 38;
    const rowHeight = 16;

    let pageNum = 1;

    function renderPageHeader() {
      doc.fontSize(12).font('Helvetica-Bold').fillColor('#111827').text(title, margin, margin, {
        align: 'left'
      });
      doc.fontSize(7.5).font('Helvetica-Bold');
      let x = margin;
      columns.forEach((c, idx) => {
        doc.text(guardText(c.header), x, headerTop, {
          width: colWidths[idx] - 4,
          align: c.align || 'left',
          ellipsis: true,
          lineBreak: false
        });
        x += colWidths[idx];
      });
      doc
        .strokeColor('#D1D5DB')
        .lineWidth(0.5)
        .moveTo(margin, headerTop + 13)
        .lineTo(doc.page.width - margin, headerTop + 13)
        .stroke();
    }

    function renderPageFooter() {
      doc.fontSize(7.5).font('Helvetica').fillColor('#6B7280').text(
        `Page ${pageNum}`,
        doc.page.width - margin - 60,
        doc.page.height - 24,
        { width: 60, align: 'right', lineBreak: false }
      );
    }

    renderPageHeader();
    renderPageFooter();
    let cursorY = rowStartTop;

    doc.fontSize(7.5).font('Helvetica').fillColor('#111827');
    for (const row of rows) {
      if (cursorY + rowHeight > bottomLimit) {
        doc.addPage();
        pageNum += 1;
        renderPageHeader();
        renderPageFooter();
        cursorY = rowStartTop;
        doc.fontSize(7.5).font('Helvetica').fillColor('#111827');
      }

      let x = margin;
      columns.forEach((c, i) => {
        const val = row[c.key];
        let text = '';
        if (val instanceof Date) {
          text = c.isUtcDate ? formatUtcDate(val) : formatIstDate(val);
        } else if (c.numFmt === '0.00' && typeof val === 'number') {
          text = val.toFixed(2);
        } else {
          text = guardText(val);
        }
        doc.text(text, x, cursorY, {
          width: colWidths[i] - 4,
          align: c.align || 'left',
          ellipsis: true,
          lineBreak: false
        });
        x += colWidths[i];
      });

      cursorY += rowHeight;
    }

    doc.end();
  });
}

function getPaymentsSpec(payments, customerMap) {
  const columns = [
    { header: 'Paid Date', key: 'paidDate', width: 14 },
    { header: 'Receipt No', key: 'receiptNo', width: 18 },
    { header: 'Loan Number', key: 'loanNumber', width: 16 },
    { header: 'Customer Name', key: 'customerName', width: 24 },
    { header: 'Method', key: 'method', width: 12 },
    { header: 'Total', key: 'total', width: 14, align: 'right', numFmt: '0.00' },
    { header: 'Payment ID', key: 'paymentId', width: 20 },
    { header: 'Order ID', key: 'orderId', width: 20 },
    { header: 'Review Flag', key: 'reviewFlag', width: 16 }
  ];

  const rows = payments.map((p) => {
    const info = customerMap.get(String(p.customerId)) || {};
    return {
      paidDate: p.paidAt ? new Date(p.paidAt) : null,
      receiptNo: guardText(p.receiptNo || ''),
      loanNumber: guardText(p.loanNumber),
      customerName: guardText(info.name || ''),
      method: guardText(p.method || ''),
      total: moneyCell(p.breakdown ? p.breakdown.total : 0),
      paymentId: guardText(p.paymentId || ''),
      orderId: guardText(p.orderId || ''),
      reviewFlag: guardText(unresolvedReviewFlag(p))
    };
  });

  return { sheetName: 'Payments', title: 'Payments', columns, rows };
}

function getPaidListSpec(payments, customerMap) {
  const columns = [
    { header: 'Loan Number', key: 'loanNumber', width: 16 },
    { header: 'Customer Name', key: 'customerName', width: 24 },
    { header: 'Phone', key: 'phone', width: 14 },
    { header: 'EMI Months Covered', key: 'emiMonths', width: 22 },
    { header: 'EMI Amount', key: 'emi', width: 13, align: 'right', numFmt: '0.00' },
    { header: 'Late Charges', key: 'charges', width: 13, align: 'right', numFmt: '0.00' },
    { header: 'GST', key: 'gst', width: 11, align: 'right', numFmt: '0.00' },
    { header: 'Total Paid', key: 'total', width: 13, align: 'right', numFmt: '0.00' },
    { header: 'Receipt No', key: 'receiptNo', width: 18 },
    { header: 'Payment ID', key: 'paymentId', width: 20 },
    { header: 'Order ID', key: 'orderId', width: 20 },
    { header: 'Paid Date', key: 'paidDate', width: 14 },
    { header: 'Review Flag', key: 'reviewFlag', width: 16 }
  ];

  const rows = payments.map((p) => {
    const info = customerMap.get(String(p.customerId)) || {};
    const items = (p.breakdown && p.breakdown.items) || [];
    const emiMonths = items.map((it) => it.month).filter(Boolean).join(', ');
    return {
      loanNumber: guardText(p.loanNumber),
      customerName: guardText(info.name || ''),
      phone: guardText(info.phone || ''),
      emiMonths: guardText(emiMonths),
      emi: moneyCell(p.breakdown ? p.breakdown.emi : 0),
      charges: moneyCell(p.breakdown ? p.breakdown.charges : 0),
      gst: moneyCell(p.breakdown ? p.breakdown.gst : 0),
      total: moneyCell(p.breakdown ? p.breakdown.total : 0),
      receiptNo: guardText(p.receiptNo || ''),
      paymentId: guardText(p.paymentId || ''),
      orderId: guardText(p.orderId || ''),
      paidDate: p.paidAt ? new Date(p.paidAt) : null,
      reviewFlag: guardText(unresolvedReviewFlag(p))
    };
  });

  return { sheetName: 'Paid List', title: 'Paid List', columns, rows };
}

function getFailedListSpec(emis, customerMap, settings, today) {
  const columns = [
    { header: 'Loan Number', key: 'loanNumber', width: 16 },
    { header: 'Customer Name', key: 'customerName', width: 24 },
    { header: 'Phone', key: 'phone', width: 14 },
    { header: 'Month', key: 'month', width: 12 },
    { header: 'Due Date', key: 'dueDate', width: 14, isUtcDate: true },
    { header: 'EMI', key: 'emi', width: 13, align: 'right', numFmt: '0.00' },
    { header: 'Late Days', key: 'lateDays', width: 10, align: 'right' },
    { header: 'Late Charges', key: 'charges', width: 13, align: 'right', numFmt: '0.00' },
    { header: 'GST', key: 'gst', width: 11, align: 'right', numFmt: '0.00' },
    { header: 'Total Due', key: 'total', width: 13, align: 'right', numFmt: '0.00' },
    { header: 'As Of', key: 'asOf', width: 14, isUtcDate: true }
  ];

  const rows = emis.map((e) => {
    const info = customerMap.get(String(e.customerId)) || {};
    const lateDays = computeLateDays(e.dueDate, today, settings.graceDays);
    const breakdown = computeBreakdown({
      emi: e.amount,
      lateDays,
      settings,
      adjustment: e.adjustment || null
    });
    return {
      loanNumber: guardText(e.loanNumber),
      customerName: guardText(info.name || ''),
      phone: guardText(info.phone || ''),
      month: guardText(e.month),
      dueDate: e.dueDate ? new Date(e.dueDate) : null,
      emi: moneyCell(e.amount),
      lateDays,
      charges: moneyCell(breakdown.charges),
      gst: moneyCell(breakdown.gst),
      total: moneyCell(breakdown.total),
      asOf: today
    };
  });

  return { sheetName: 'Failed List', title: 'Failed List', columns, rows };
}

export async function prepareReport({ type, format, month, from, to }) {
  if (!['payments', 'paid_list', 'failed_list'].includes(type)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid report type');
  }
  if (!['xlsx', 'pdf'].includes(format)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid format');
  }

  const maxRows = format === 'xlsx' ? MAX_XLSX_ROWS : MAX_PDF_ROWS;
  const period = periodLabel(month, from, to);
  const filename = `${type}-${period}.${format}`;
  const mimeType =
    format === 'xlsx'
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : 'application/pdf';

  let spec;
  let rowCount = 0;

  if (type === 'failed_list') {
    if (!month) {
      throw new AppError(400, 'VALIDATION_ERROR', 'failed_list requires a month');
    }
    const filter = { month, status: 'failed' };
    rowCount = await MonthlyEmi.countDocuments(filter);
    if (rowCount > maxRows) {
      throw new AppError(
        400,
        'TOO_MANY_ROWS',
        'Too many rows. Narrow the date range or use Excel.'
      );
    }
    const [settings, emis] = await Promise.all([
      getSettings(),
      MonthlyEmi.find(filter).sort({ dueDate: 1, loanNumber: 1, _id: 1 }).lean()
    ]);
    const today = todayIst();
    const customerMap = await fetchCustomerNamesAndPhones(
      emis.map((e) => String(e.customerId))
    );
    spec = getFailedListSpec(emis, customerMap, settings, today);
  } else {
    const filter = buildPaymentFilter(month, from, to);
    rowCount = await Payment.countDocuments(filter);
    if (rowCount > maxRows) {
      throw new AppError(
        400,
        'TOO_MANY_ROWS',
        'Too many rows. Narrow the date range or use Excel.'
      );
    }
    const payments = await Payment.find(filter).sort({ paidAt: -1, _id: -1 }).lean();
    const customerMap = await fetchCustomerNamesAndPhones(
      payments.map((p) => String(p.customerId))
    );
    spec =
      type === 'paid_list'
        ? getPaidListSpec(payments, customerMap)
        : getPaymentsSpec(payments, customerMap);
  }

  return {
    filename,
    mimeType,
    rowCount,
    period,
    async writeToStream(res) {
      if (format === 'xlsx') {
        await writeXlsxStreamTo(res, spec.sheetName, spec.columns, spec.rows);
      } else {
        await writePdfTo(res, spec.columns, spec.rows, spec.title);
      }
    }
  };
}
