import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { Payment } from '../models/Payment.js';
import { MonthlyEmi } from '../models/MonthlyEmi.js';
import { Customer } from '../models/Customer.js';
import { env } from '../config/env.js';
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

function indianGrouping(n) {
  const s = String(n);
  if (s.length <= 3) {
    return s;
  }
  const lastThree = s.slice(-3);
  const rest = s.slice(0, -3);
  const groups = [];
  let r = rest;
  while (r.length > 2) {
    groups.unshift(r.slice(-2));
    r = r.slice(0, -2);
  }
  if (r) {
    groups.unshift(r);
  }
  return groups.concat([lastThree]).join(',');
}

function formatPdfMoney(value) {
  const paise = Math.round(Number(value || 0) * 100);
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  return `${sign}${indianGrouping(rupees)}.${rem}`;
}

function formatPdfCellText(val, col) {
  if (val instanceof Date) {
    return col.isUtcDate ? formatUtcDate(val) : formatIstDate(val);
  }
  if (col.numFmt === '0.00' && typeof val === 'number') {
    return formatPdfMoney(val);
  }
  return guardText(val);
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

const PDF_COLORS = {
  ink: '#0F1B3D',
  muted: '#55627A',
  primary: '#0A2C8F',
  accent: '#D9A520',
  headerBg: '#F4F6FA',
  zebraBg: '#FAFBFD',
  surface: '#FFFFFF',
  border: '#DCE1EA'
};

function writePdfTo(targetStream, columns, rows, title, period) {
  return new Promise((resolve, reject) => {
    const marginX = 24;
    const marginTop = 24;
    const footerReserved = 28;
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margins: { top: marginTop, bottom: 0, left: marginX, right: marginX },
      bufferPages: true
    });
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

    const pageWidth = doc.page.width;
    const pageHeight = doc.page.height;
    const usableWidth = pageWidth - marginX * 2;
    const totalDeclaredWidth =
      columns.reduce((acc, c) => acc + (c.pdfWidth || c.width), 0) || 1;
    const colWidths = columns.map(
      (c) => ((c.pdfWidth || c.width) / totalDeclaredWidth) * usableWidth
    );
    const cellPadX = 4;
    const fontSize = columns.length >= 12 ? 6.5 : 7.2;
    const headerFontSize = columns.length >= 12 ? 6.5 : 7.2;
    const tableHeaderHeight = 20;
    const minRowHeight = 16;
    const bottomLimit = pageHeight - footerReserved;
    const formattedPeriod = String(period || '').replace('_to_', ' to ');
    const generatedAt = formatIstDate(new Date());

    function drawTableHeader(y) {
      doc
        .save()
        .rect(marginX, y, usableWidth, tableHeaderHeight)
        .fillColor(PDF_COLORS.headerBg)
        .fill();

      doc
        .strokeColor(PDF_COLORS.border)
        .lineWidth(0.75)
        .moveTo(marginX, y)
        .lineTo(marginX + usableWidth, y)
        .moveTo(marginX, y + tableHeaderHeight)
        .lineTo(marginX + usableWidth, y + tableHeaderHeight)
        .stroke();

      doc.font('Helvetica-Bold').fontSize(headerFontSize).fillColor(PDF_COLORS.ink);
      let x = marginX;
      columns.forEach((c, idx) => {
        const textWidth = Math.max(10, colWidths[idx] - cellPadX * 2);
        doc.text(guardText(c.header), x + cellPadX, y + 6, {
          width: textWidth,
          height: tableHeaderHeight - 8,
          align: c.align || 'left',
          ellipsis: true,
          lineBreak: false
        });
        x += colWidths[idx];
      });
      doc.restore();
      return y + tableHeaderHeight;
    }

    function drawFirstPageBanner() {
      const topY = marginTop;
      doc
        .rect(marginX, topY, usableWidth, 2)
        .fillColor(PDF_COLORS.accent)
        .fill();

      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor(PDF_COLORS.primary)
        .text(env.APP_NAME || 'World Micro Finance Private Limited', marginX, topY + 7, {
          width: usableWidth * 0.65,
          lineBreak: false
        });

      doc
        .font('Helvetica-Bold')
        .fontSize(13)
        .fillColor(PDF_COLORS.ink)
        .text(`${title} Report`, marginX, topY + 20, {
          width: usableWidth * 0.55,
          lineBreak: false
        });

      const metaRight = `Period: ${formattedPeriod || '-'}   |   Rows: ${rows.length}   |   Generated: ${generatedAt} (IST)`;
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor(PDF_COLORS.muted)
        .text(metaRight, marginX + usableWidth * 0.4, topY + 23, {
          width: usableWidth * 0.6,
          align: 'right',
          lineBreak: false
        });

      return drawTableHeader(topY + 42);
    }

    function drawContinuationHeader() {
      const topY = marginTop;
      doc
        .font('Helvetica-Bold')
        .fontSize(10)
        .fillColor(PDF_COLORS.ink)
        .text(`${title} Report (continued)`, marginX, topY, {
          width: usableWidth * 0.6,
          lineBreak: false
        });

      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor(PDF_COLORS.muted)
        .text(`Period: ${formattedPeriod || '-'}`, marginX + usableWidth * 0.6, topY + 1, {
          width: usableWidth * 0.4,
          align: 'right',
          lineBreak: false
        });

      return drawTableHeader(topY + 18);
    }

    let cursorY = drawFirstPageBanner();

    if (rows.length === 0) {
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor(PDF_COLORS.muted)
        .text('No records found for the selected period.', marginX, cursorY + 16, {
          width: usableWidth,
          align: 'center',
          lineBreak: false
        });
    } else {
      rows.forEach((row, rowIndex) => {
        doc.font('Helvetica').fontSize(fontSize);

        const cellTexts = columns.map((c) => formatPdfCellText(row[c.key], c));
        let rowHeight = minRowHeight;
        columns.forEach((c, idx) => {
          const textWidth = Math.max(10, colWidths[idx] - cellPadX * 2);
          if (c.wrap) {
            const measured = doc.heightOfString(cellTexts[idx] || ' ', {
              width: textWidth
            });
            if (measured + 8 > rowHeight) {
              rowHeight = Math.ceil(measured + 8);
            }
          }
        });

        if (cursorY + rowHeight > bottomLimit) {
          doc.addPage({
            size: 'A4',
            layout: 'landscape',
            margins: { top: marginTop, bottom: 0, left: marginX, right: marginX }
          });
          cursorY = drawContinuationHeader();
          doc.font('Helvetica').fontSize(fontSize);
        }

        if (rowIndex % 2 === 1) {
          doc
            .rect(marginX, cursorY, usableWidth, rowHeight)
            .fillColor(PDF_COLORS.zebraBg)
            .fill();
        }

        doc.fillColor(PDF_COLORS.ink);
        let x = marginX;
        columns.forEach((c, idx) => {
          const textWidth = Math.max(10, colWidths[idx] - cellPadX * 2);
          const textY = cursorY + 4.5;
          if (c.wrap) {
            doc.text(cellTexts[idx], x + cellPadX, textY, {
              width: textWidth,
              align: c.align || 'left'
            });
          } else {
            doc.text(cellTexts[idx], x + cellPadX, textY, {
              width: textWidth,
              height: rowHeight - 6,
              align: c.align || 'left',
              ellipsis: true,
              lineBreak: false
            });
          }
          x += colWidths[idx];
        });

        doc
          .strokeColor(PDF_COLORS.border)
          .lineWidth(0.5)
          .moveTo(marginX, cursorY + rowHeight)
          .lineTo(marginX + usableWidth, cursorY + rowHeight)
          .stroke();

        cursorY += rowHeight;
      });

      const hasMoneyTotal = columns.some((c) => c.numFmt === '0.00');
      if (hasMoneyTotal) {
        const totalsRowHeight = 20;
        if (cursorY + totalsRowHeight > bottomLimit) {
          doc.addPage({
            size: 'A4',
            layout: 'landscape',
            margins: { top: marginTop, bottom: 0, left: marginX, right: marginX }
          });
          cursorY = drawContinuationHeader();
        }

        doc
          .rect(marginX, cursorY, usableWidth, totalsRowHeight)
          .fillColor(PDF_COLORS.headerBg)
          .fill();
        doc
          .strokeColor(PDF_COLORS.ink)
          .lineWidth(0.75)
          .moveTo(marginX, cursorY)
          .lineTo(marginX + usableWidth, cursorY)
          .stroke();

        doc.font('Helvetica-Bold').fontSize(fontSize).fillColor(PDF_COLORS.ink);
        let x = marginX;
        columns.forEach((c, idx) => {
          const textWidth = Math.max(10, colWidths[idx] - cellPadX * 2);
          if (idx === 0) {
            doc.text('Total', x + cellPadX, cursorY + 6, {
              width: textWidth,
              align: 'left',
              lineBreak: false
            });
          } else if (c.numFmt === '0.00') {
            let sumPaise = 0;
            for (const r of rows) {
              sumPaise += Math.round(Number(r[c.key] || 0) * 100);
            }
            doc.text(formatPdfMoney(sumPaise / 100), x + cellPadX, cursorY + 6, {
              width: textWidth,
              align: 'right',
              lineBreak: false
            });
          }
          x += colWidths[idx];
        });
      }
    }

    const pageRange = doc.bufferedPageRange();
    for (let i = 0; i < pageRange.count; i += 1) {
      doc.switchToPage(pageRange.start + i);
      const footerY = pageHeight - 18;
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor(PDF_COLORS.muted)
        .text(
          env.APP_NAME || 'World Micro Finance Private Limited',
          marginX,
          footerY,
          { width: usableWidth * 0.7, align: 'left', lineBreak: false }
        )
        .text(
          `Page ${i + 1} of ${pageRange.count}`,
          marginX + usableWidth * 0.7,
          footerY,
          { width: usableWidth * 0.3, align: 'right', lineBreak: false }
        );
    }

    doc.flushPages();
    doc.end();
  });
}

function getPaymentsSpec(payments, customerMap) {
  const columns = [
    { header: 'Paid Date', key: 'paidDate', width: 14, pdfWidth: 64 },
    { header: 'Receipt No', key: 'receiptNo', width: 18, pdfWidth: 88 },
    { header: 'Loan Number', key: 'loanNumber', width: 16, pdfWidth: 76 },
    { header: 'Customer Name', key: 'customerName', width: 24, pdfWidth: 128, wrap: true },
    { header: 'Method', key: 'method', width: 12, pdfWidth: 50 },
    { header: 'Total', key: 'total', width: 14, pdfWidth: 72, align: 'right', numFmt: '0.00' },
    { header: 'Payment ID', key: 'paymentId', width: 20, pdfWidth: 112 },
    { header: 'Order ID', key: 'orderId', width: 20, pdfWidth: 124 },
    { header: 'Review Flag', key: 'reviewFlag', width: 16, pdfWidth: 80, wrap: true }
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
    { header: 'Loan Number', key: 'loanNumber', width: 16, pdfWidth: 54 },
    { header: 'Customer Name', key: 'customerName', width: 24, pdfWidth: 74, wrap: true },
    { header: 'Phone', key: 'phone', width: 14, pdfWidth: 52 },
    { header: 'EMI Months Covered', key: 'emiMonths', width: 22, pdfWidth: 72, wrap: true },
    { header: 'EMI Amount', key: 'emi', width: 13, pdfWidth: 48, align: 'right', numFmt: '0.00' },
    { header: 'Late Charges', key: 'charges', width: 13, pdfWidth: 54, align: 'right', numFmt: '0.00' },
    { header: 'GST', key: 'gst', width: 11, pdfWidth: 38, align: 'right', numFmt: '0.00' },
    { header: 'Total Paid', key: 'total', width: 13, pdfWidth: 50, align: 'right', numFmt: '0.00' },
    { header: 'Receipt No', key: 'receiptNo', width: 18, pdfWidth: 72 },
    { header: 'Payment ID', key: 'paymentId', width: 20, pdfWidth: 84 },
    { header: 'Order ID', key: 'orderId', width: 20, pdfWidth: 94 },
    { header: 'Paid Date', key: 'paidDate', width: 14, pdfWidth: 50 },
    { header: 'Review Flag', key: 'reviewFlag', width: 16, pdfWidth: 52, wrap: true }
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
    { header: 'Loan Number', key: 'loanNumber', width: 16, pdfWidth: 72 },
    { header: 'Customer Name', key: 'customerName', width: 24, pdfWidth: 120, wrap: true },
    { header: 'Phone', key: 'phone', width: 14, pdfWidth: 68 },
    { header: 'Month', key: 'month', width: 12, pdfWidth: 54 },
    { header: 'Due Date', key: 'dueDate', width: 14, pdfWidth: 64, isUtcDate: true },
    { header: 'EMI', key: 'emi', width: 13, pdfWidth: 68, align: 'right', numFmt: '0.00' },
    { header: 'Late Days', key: 'lateDays', width: 10, pdfWidth: 48, align: 'right' },
    { header: 'Late Charges', key: 'charges', width: 13, pdfWidth: 72, align: 'right', numFmt: '0.00' },
    { header: 'GST', key: 'gst', width: 11, pdfWidth: 58, align: 'right', numFmt: '0.00' },
    { header: 'Total Due', key: 'total', width: 13, pdfWidth: 76, align: 'right', numFmt: '0.00' },
    { header: 'As Of', key: 'asOf', width: 14, pdfWidth: 94, isUtcDate: true }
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
        await writePdfTo(res, spec.columns, spec.rows, spec.title, period);
      }
    }
  };
}
