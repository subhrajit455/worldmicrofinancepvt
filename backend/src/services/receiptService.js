import fs from 'node:fs/promises';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { env } from '../config/env.js';
import { maskPhone } from '../utils/mask.js';
import { Customer } from '../models/Customer.js';

const LOGO_PATH = path.resolve(import.meta.dirname, '../assets/logo-512.png');
const LOGO_ERROR_LOG_INTERVAL_MS = 60_000;

const COLORS = {
  ink: '#111111',
  body: '#1F2937',
  muted: '#4B5563',
  border: '#D1D5DB',
  rowBorder: '#E5E7EB',
  ruleDark: '#111111',
  tint: '#F3F4F6',
  surface: '#FFFFFF',
  paid: '#157347',
  paidBg: '#E6F4EC'
};

const PAGE_LEFT = 44;
const PAGE_RIGHT = 551;
const CONTENT_WIDTH = PAGE_RIGHT - PAGE_LEFT;
const PAGE_BOTTOM_LIMIT = 760;

const UPPERCASE_METHODS = new Set(['upi', 'emi', 'nach']);

let cachedLogoBuffer = null;
let lastLogoErrorLogAt = 0;

async function getLogoBuffer() {
  if (cachedLogoBuffer) {
    return cachedLogoBuffer;
  }
  try {
    cachedLogoBuffer = await fs.readFile(LOGO_PATH);
    return cachedLogoBuffer;
  } catch (err) {
    const now = Date.now();
    if (now - lastLogoErrorLogAt >= LOGO_ERROR_LOG_INTERVAL_MS) {
      lastLogoErrorLogAt = now;
      console.error(`Receipt logo unavailable (${err?.code || 'READ_ERROR'})`);
    }
    return null;
  }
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

function formatRupees(paise) {
  const numeric = Math.round(Number(paise || 0));
  const sign = numeric < 0 ? '-' : '';
  const abs = Math.abs(numeric);
  const rupees = Math.floor(abs / 100);
  const paisePart = String(abs % 100).padStart(2, '0');
  return `Rs ${sign}${indianGrouping(rupees)}.${paisePart}`;
}

function formatDateIst(date) {
  if (!date) {
    return '-';
  }
  return new Date(date).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata'
  });
}

function formatCalendarDate(value) {
  if (!value) {
    return '-';
  }
  if (value instanceof Date) {
    return value.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC'
    });
  }
  const str = String(value).slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (!match) {
    return str;
  }
  const utc = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return utc.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  });
}

function formatBillingMonth(value) {
  if (!value) {
    return '-';
  }
  const match = /^(\d{4})-(\d{2})$/.exec(String(value).trim());
  if (!match) {
    return String(value);
  }
  const utc = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  return utc.toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  });
}

function formatPaymentMethod(method) {
  const raw = String(method || '').trim();
  if (!raw) {
    return '-';
  }
  const lower = raw.toLowerCase();
  if (UPPERCASE_METHODS.has(lower)) {
    return lower.toUpperCase();
  }
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

async function resolveCustomerDetails(payment) {
  let customerName =
    typeof payment.customerName === 'string' && payment.customerName.trim()
      ? payment.customerName.trim()
      : '-';
  let maskedPhone =
    typeof payment.customerPhone === 'string' && payment.customerPhone.trim()
      ? maskPhone(payment.customerPhone.trim())
      : '-';

  if ((customerName === '-' || maskedPhone === '-') && payment.customerId) {
    try {
      const custId = payment.customerId?._id || payment.customerId;
      const customer = await Customer.findById(custId).select('name phone').lean();
      if (customer) {
        if (customerName === '-' && customer.name) {
          customerName = customer.name;
        }
        if (maskedPhone === '-' && customer.phone) {
          maskedPhone = maskPhone(customer.phone);
        }
      }
    } catch (_) {
      // customer lookup is best-effort; receipt still generated
    }
  }

  return { customerName, maskedPhone };
}

function drawTableHeader(doc, y) {
  const headers = [
    { text: 'Month', x: 54, width: 72, align: 'left' },
    { text: 'Due Date', x: 126, width: 88, align: 'left' },
    { text: 'EMI', x: 214, width: 82, align: 'right' },
    { text: 'Late Charges', x: 296, width: 86, align: 'right' },
    { text: 'GST', x: 382, width: 70, align: 'right' },
    { text: 'Line Total', x: 452, width: 89, align: 'right' }
  ];

  const headerHeight = 28;
  doc.save();
  doc.rect(PAGE_LEFT, y, CONTENT_WIDTH, headerHeight).fill(COLORS.tint);
  doc
    .moveTo(PAGE_LEFT, y)
    .lineTo(PAGE_RIGHT, y)
    .lineWidth(0.75)
    .strokeColor(COLORS.ruleDark)
    .stroke();
  doc
    .moveTo(PAGE_LEFT, y + headerHeight)
    .lineTo(PAGE_RIGHT, y + headerHeight)
    .lineWidth(0.75)
    .strokeColor(COLORS.ruleDark)
    .stroke();
  doc.restore();

  doc.fontSize(9).font('Helvetica-Bold').fillColor(COLORS.ink);
  for (const col of headers) {
    doc.text(col.text, col.x, y + 9, {
      width: col.width,
      align: col.align,
      lineBreak: false
    });
  }

  return y + headerHeight;
}

export async function buildReceiptPdf(payment) {
  if (!payment || payment.status !== 'paid') {
    throw new Error('Receipt can only be generated for a paid payment');
  }

  const [{ customerName, maskedPhone }, logoBuffer] = await Promise.all([
    resolveCustomerDetails(payment),
    getLogoBuffer()
  ]);

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: PAGE_LEFT });
      const chunks = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const legalName = env.APP_NAME || 'World Micro Finance Private Limited';
      const companyAddress = env.COMPANY_ADDRESS || '';
      const companyGstin = env.COMPANY_GSTIN || '';

      const headerTop = 44;
      const logoSize = 54;
      if (logoBuffer) {
        doc.image(logoBuffer, PAGE_LEFT, headerTop, { fit: [logoSize, logoSize] });
      }

      const textX = logoBuffer ? PAGE_LEFT + logoSize + 14 : PAGE_LEFT;
      const textWidth = PAGE_RIGHT - textX;

      doc.fontSize(14.5).font('Helvetica-Bold').fillColor(COLORS.ink).text(legalName, textX, headerTop + 2, {
        width: textWidth,
        align: 'left'
      });
      let textY = doc.y + 4;

      if (companyAddress) {
        doc.fontSize(9).font('Helvetica').fillColor(COLORS.muted).text(companyAddress, textX, textY, {
          width: textWidth,
          align: 'left',
          lineGap: 2
        });
        textY = doc.y + 3;
      }

      if (companyGstin) {
        doc.fontSize(9).font('Helvetica').fillColor(COLORS.muted).text(`GSTIN: ${companyGstin}`, textX, textY, {
          width: textWidth,
          align: 'left'
        });
        textY = doc.y;
      }

      const dividerY = Math.max(textY, logoBuffer ? headerTop + logoSize : headerTop) + 16;
      doc
        .moveTo(PAGE_LEFT, dividerY)
        .lineTo(PAGE_RIGHT, dividerY)
        .lineWidth(1)
        .strokeColor(COLORS.ruleDark)
        .stroke();

      let cursorY = dividerY + 18;

      doc.fontSize(14).font('Helvetica-Bold').fillColor(COLORS.ink).text('Payment Receipt', PAGE_LEFT, cursorY + 1, {
        width: 300,
        align: 'left'
      });

      const badgeWidth = 56;
      const badgeHeight = 22;
      const badgeX = PAGE_RIGHT - badgeWidth;
      doc.save();
      doc.roundedRect(badgeX, cursorY - 1, badgeWidth, badgeHeight, 4).fill(COLORS.paidBg);
      doc.restore();
      doc.fontSize(9).font('Helvetica-Bold').fillColor(COLORS.paid).text('PAID', badgeX, cursorY + 6, {
        width: badgeWidth,
        align: 'center',
        lineBreak: false
      });

      cursorY += 32;

      const leftPairs = [
        ['Receipt Number', payment.receiptNo || '-'],
        ['Customer Name', customerName],
        ['Loan Number', payment.loanNumber || '-'],
        ['Registered Mobile', maskedPhone]
      ];
      const rightPairs = [
        ['Paid Date', formatDateIst(payment.paidAt)],
        ['Payment Mode', formatPaymentMethod(payment.method)],
        ['Payment ID', payment.paymentId || '-'],
        ['Order ID', payment.orderId || '-']
      ];

      const cardPaddingX = 16;
      const cardPaddingY = 14;
      const rowStep = 36;
      const cardHeight = cardPaddingY * 2 + leftPairs.length * rowStep - 8;
      const midX = PAGE_LEFT + Math.floor(CONTENT_WIDTH / 2);

      doc.save();
      doc
        .roundedRect(PAGE_LEFT, cursorY, CONTENT_WIDTH, cardHeight, 4)
        .fillAndStroke(COLORS.surface, COLORS.border);
      doc
        .moveTo(midX, cursorY + 10)
        .lineTo(midX, cursorY + cardHeight - 10)
        .lineWidth(0.5)
        .strokeColor(COLORS.rowBorder)
        .stroke();
      doc.restore();

      const col1X = PAGE_LEFT + cardPaddingX;
      const col2X = midX + cardPaddingX;
      const colWidth = Math.floor(CONTENT_WIDTH / 2) - cardPaddingX * 2;

      for (let i = 0; i < leftPairs.length; i += 1) {
        const y = cursorY + cardPaddingY + i * rowStep;
        const [lLabel, lValue] = leftPairs[i];
        const [rLabel, rValue] = rightPairs[i];

        doc.fontSize(8.5).font('Helvetica').fillColor(COLORS.muted).text(lLabel, col1X, y, {
          width: colWidth,
          lineBreak: false
        });
        doc.fontSize(10).font('Helvetica-Bold').fillColor(COLORS.ink).text(lValue, col1X, y + 12, {
          width: colWidth,
          ellipsis: true,
          lineBreak: false
        });

        doc.fontSize(8.5).font('Helvetica').fillColor(COLORS.muted).text(rLabel, col2X, y, {
          width: colWidth,
          lineBreak: false
        });
        doc.fontSize(10).font('Helvetica-Bold').fillColor(COLORS.ink).text(rValue, col2X, y + 12, {
          width: colWidth,
          ellipsis: true,
          lineBreak: false
        });
      }

      cursorY += cardHeight + 24;

      doc.fontSize(11).font('Helvetica-Bold').fillColor(COLORS.ink).text('EMI Breakdown', PAGE_LEFT, cursorY);
      cursorY += 18;

      cursorY = drawTableHeader(doc, cursorY);

      const items =
        payment.breakdown && Array.isArray(payment.breakdown.items)
          ? payment.breakdown.items
          : [];
      let grandTotal = 0;
      const dataRowHeight = 28;

      if (items.length === 0) {
        doc.fontSize(9.5).font('Helvetica').fillColor(COLORS.muted).text(
          'No EMI lines recorded',
          54,
          cursorY + 9,
          { width: CONTENT_WIDTH - 20, align: 'left' }
        );
        cursorY += dataRowHeight;
        doc
          .moveTo(PAGE_LEFT, cursorY)
          .lineTo(PAGE_RIGHT, cursorY)
          .lineWidth(0.75)
          .strokeColor(COLORS.border)
          .stroke();
      } else {
        for (let idx = 0; idx < items.length; idx += 1) {
          if (cursorY + dataRowHeight + 2 > PAGE_BOTTOM_LIMIT) {
            doc.addPage();
            cursorY = drawTableHeader(doc, 48);
          }

          const item = items[idx];
          const rowTotal = Number(item.total || 0);
          grandTotal += rowTotal;

          const cells = [
            { text: formatBillingMonth(item.month), x: 54, width: 72, align: 'left', bold: false },
            { text: formatCalendarDate(item.dueDate), x: 126, width: 88, align: 'left', bold: false },
            { text: formatRupees(item.emi || 0), x: 214, width: 82, align: 'right', bold: false },
            { text: formatRupees(item.charges || 0), x: 296, width: 86, align: 'right', bold: false },
            { text: formatRupees(item.gst || 0), x: 382, width: 70, align: 'right', bold: false },
            { text: formatRupees(rowTotal), x: 452, width: 89, align: 'right', bold: true }
          ];

          for (const cell of cells) {
            doc
              .fontSize(9.5)
              .font(cell.bold ? 'Helvetica-Bold' : 'Helvetica')
              .fillColor(cell.bold ? COLORS.ink : COLORS.body)
              .text(cell.text, cell.x, cursorY + 9, {
                width: cell.width,
                align: cell.align,
                lineBreak: false
              });
          }

          cursorY += dataRowHeight;
          doc
            .moveTo(PAGE_LEFT, cursorY)
            .lineTo(PAGE_RIGHT, cursorY)
            .lineWidth(idx === items.length - 1 ? 0.75 : 0.5)
            .strokeColor(idx === items.length - 1 ? COLORS.border : COLORS.rowBorder)
            .stroke();
        }
      }

      if (cursorY + 100 > PAGE_BOTTOM_LIMIT) {
        doc.addPage();
        cursorY = 56;
      }

      cursorY += 18;

      const totalPaid = payment.breakdown?.total ?? grandTotal;
      const totalBoxWidth = 248;
      const totalBoxHeight = 36;
      const totalBoxX = PAGE_RIGHT - totalBoxWidth;

      doc.save();
      doc.rect(totalBoxX, cursorY, totalBoxWidth, totalBoxHeight).fill(COLORS.tint);
      doc
        .moveTo(totalBoxX, cursorY)
        .lineTo(PAGE_RIGHT, cursorY)
        .lineWidth(0.75)
        .strokeColor(COLORS.ruleDark)
        .stroke();
      doc
        .moveTo(totalBoxX, cursorY + totalBoxHeight)
        .lineTo(PAGE_RIGHT, cursorY + totalBoxHeight)
        .lineWidth(1.25)
        .strokeColor(COLORS.ruleDark)
        .stroke();
      doc.restore();

      doc.fontSize(10.5).font('Helvetica-Bold').fillColor(COLORS.ink).text('Total Paid', totalBoxX + 12, cursorY + 12, {
        width: 96,
        align: 'left',
        lineBreak: false
      });

      doc
        .fontSize(12)
        .font('Helvetica-Bold')
        .fillColor(COLORS.ink)
        .text(formatRupees(totalPaid), totalBoxX + 108, cursorY + 11, {
          width: totalBoxWidth - 120,
          align: 'right',
          lineBreak: false
        });

      cursorY += totalBoxHeight + 32;

      doc
        .moveTo(PAGE_LEFT, cursorY)
        .lineTo(PAGE_RIGHT, cursorY)
        .lineWidth(0.5)
        .strokeColor(COLORS.border)
        .stroke();

      cursorY += 14;

      doc.fontSize(8.5).font('Helvetica').fillColor(COLORS.muted).text(
        'This is a computer-generated receipt and does not require a signature.',
        PAGE_LEFT,
        cursorY,
        { width: CONTENT_WIDTH, align: 'center' }
      );

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
