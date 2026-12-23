import fs from 'node:fs/promises';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { env } from '../config/env.js';
import { maskPhone } from '../utils/mask.js';
import { Customer } from '../models/Customer.js';

const LOGO_PATH = path.resolve(import.meta.dirname, '../assets/logo-512.png');
const LOGO_ERROR_LOG_INTERVAL_MS = 60_000;

const COLORS = {
  ink: '#0F1B3D',
  muted: '#55627A',
  primary: '#0A2C8F',
  accent: '#D9A520',
  accentSoft: '#FBF3DC',
  bg: '#F4F6FA',
  surface: '#FFFFFF',
  border: '#DCE1EA',
  paid: '#177245',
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
    { text: 'Month', x: 52, width: 72, align: 'left' },
    { text: 'Due date', x: 124, width: 88, align: 'left' },
    { text: 'EMI', x: 212, width: 84, align: 'right' },
    { text: 'Late charges', x: 296, width: 86, align: 'right' },
    { text: 'GST', x: 382, width: 72, align: 'right' },
    { text: 'Line total', x: 454, width: 89, align: 'right' }
  ];

  doc.save();
  doc.rect(PAGE_LEFT, y, CONTENT_WIDTH, 24).fill(COLORS.bg);
  doc
    .moveTo(PAGE_LEFT, y)
    .lineTo(PAGE_RIGHT, y)
    .lineWidth(0.75)
    .strokeColor(COLORS.border)
    .stroke();
  doc
    .moveTo(PAGE_LEFT, y + 24)
    .lineTo(PAGE_RIGHT, y + 24)
    .lineWidth(0.75)
    .strokeColor(COLORS.border)
    .stroke();
  doc.restore();

  doc.fontSize(8).font('Helvetica-Bold').fillColor(COLORS.muted);
  for (const col of headers) {
    doc.text(col.text, col.x, y + 8, {
      width: col.width,
      align: col.align,
      lineBreak: false
    });
  }

  return y + 24;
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

      const headerTop = 40;
      const logoSize = 62;
      if (logoBuffer) {
        doc.image(logoBuffer, PAGE_LEFT, headerTop, { fit: [logoSize, logoSize] });
      }

      const textX = logoBuffer ? PAGE_LEFT + logoSize + 14 : PAGE_LEFT;
      const textWidth = PAGE_RIGHT - textX;

      doc.fontSize(14).font('Helvetica-Bold').fillColor(COLORS.ink).text(legalName, textX, headerTop + 2, {
        width: textWidth,
        align: 'left'
      });
      let textY = doc.y + 3;

      if (companyAddress) {
        doc.fontSize(8.5).font('Helvetica').fillColor(COLORS.muted).text(companyAddress, textX, textY, {
          width: textWidth,
          align: 'left',
          lineGap: 1.5
        });
        textY = doc.y + 2;
      }

      if (companyGstin) {
        doc.fontSize(8.5).font('Helvetica').fillColor(COLORS.muted).text(`GSTIN: ${companyGstin}`, textX, textY, {
          width: textWidth,
          align: 'left'
        });
        textY = doc.y;
      }

      const dividerY = Math.max(textY, logoBuffer ? headerTop + logoSize : headerTop) + 14;
      doc
        .moveTo(PAGE_LEFT, dividerY)
        .lineTo(PAGE_RIGHT, dividerY)
        .lineWidth(2)
        .strokeColor(COLORS.accent)
        .stroke();

      let cursorY = dividerY + 18;

      doc.fontSize(18).font('Helvetica-Bold').fillColor(COLORS.ink).text('Payment receipt', PAGE_LEFT, cursorY, {
        width: 300,
        align: 'left'
      });

      const badgeWidth = 52;
      const badgeHeight = 20;
      const badgeX = PAGE_RIGHT - badgeWidth;
      doc.save();
      doc.roundedRect(badgeX, cursorY + 1, badgeWidth, badgeHeight, 4).fill(COLORS.paidBg);
      doc.restore();
      doc.fontSize(8.5).font('Helvetica-Bold').fillColor(COLORS.paid).text('PAID', badgeX, cursorY + 6, {
        width: badgeWidth,
        align: 'center',
        lineBreak: false
      });

      cursorY += 32;

      const leftPairs = [
        ['Receipt number', payment.receiptNo || '-'],
        ['Customer name', customerName],
        ['Loan number', payment.loanNumber || '-'],
        ['Registered mobile', maskedPhone]
      ];
      const rightPairs = [
        ['Paid date', formatDateIst(payment.paidAt)],
        ['Payment method', formatPaymentMethod(payment.method)],
        ['Payment ID', payment.paymentId || '-'],
        ['Order ID', payment.orderId || '-']
      ];

      const cardPaddingX = 14;
      const cardPaddingY = 12;
      const rowStep = 30;
      const cardHeight = cardPaddingY * 2 + leftPairs.length * rowStep - 6;

      doc.save();
      doc
        .roundedRect(PAGE_LEFT, cursorY, CONTENT_WIDTH, cardHeight, 6)
        .fillAndStroke(COLORS.bg, COLORS.border);
      doc.restore();

      const col1X = PAGE_LEFT + cardPaddingX;
      const col2X = PAGE_LEFT + Math.floor(CONTENT_WIDTH / 2) + 10;
      const colWidth = Math.floor(CONTENT_WIDTH / 2) - cardPaddingX - 14;

      for (let i = 0; i < leftPairs.length; i += 1) {
        const y = cursorY + cardPaddingY + i * rowStep;
        const [lLabel, lValue] = leftPairs[i];
        const [rLabel, rValue] = rightPairs[i];

        doc.fontSize(7.5).font('Helvetica').fillColor(COLORS.muted).text(lLabel, col1X, y, {
          width: colWidth,
          lineBreak: false
        });
        doc.fontSize(9.5).font('Helvetica-Bold').fillColor(COLORS.ink).text(lValue, col1X, y + 10, {
          width: colWidth,
          ellipsis: true,
          lineBreak: false
        });

        doc.fontSize(7.5).font('Helvetica').fillColor(COLORS.muted).text(rLabel, col2X, y, {
          width: colWidth,
          lineBreak: false
        });
        doc.fontSize(9.5).font('Helvetica-Bold').fillColor(COLORS.ink).text(rValue, col2X, y + 10, {
          width: colWidth,
          ellipsis: true,
          lineBreak: false
        });
      }

      cursorY += cardHeight + 22;

      doc.fontSize(11).font('Helvetica-Bold').fillColor(COLORS.ink).text('EMI breakdown', PAGE_LEFT, cursorY);
      cursorY += 18;

      cursorY = drawTableHeader(doc, cursorY);

      const items =
        payment.breakdown && Array.isArray(payment.breakdown.items)
          ? payment.breakdown.items
          : [];
      let grandTotal = 0;

      if (items.length === 0) {
        doc.fontSize(9).font('Helvetica').fillColor(COLORS.muted).text(
          'No EMI lines recorded',
          52,
          cursorY + 8,
          { width: CONTENT_WIDTH - 16, align: 'left' }
        );
        cursorY += 24;
      } else {
        for (let idx = 0; idx < items.length; idx += 1) {
          if (cursorY + 26 > PAGE_BOTTOM_LIMIT) {
            doc.addPage();
            cursorY = drawTableHeader(doc, 48);
          }

          const item = items[idx];
          const rowTotal = Number(item.total || 0);
          grandTotal += rowTotal;

          const cells = [
            { text: formatBillingMonth(item.month), x: 52, width: 72, align: 'left', bold: false },
            { text: formatCalendarDate(item.dueDate), x: 124, width: 88, align: 'left', bold: false },
            { text: formatRupees(item.emi || 0), x: 212, width: 84, align: 'right', bold: false },
            { text: formatRupees(item.charges || 0), x: 296, width: 86, align: 'right', bold: false },
            { text: formatRupees(item.gst || 0), x: 382, width: 72, align: 'right', bold: false },
            { text: formatRupees(rowTotal), x: 454, width: 89, align: 'right', bold: true }
          ];

          for (const cell of cells) {
            doc
              .fontSize(8.5)
              .font(cell.bold ? 'Helvetica-Bold' : 'Helvetica')
              .fillColor(COLORS.ink)
              .text(cell.text, cell.x, cursorY + 8, {
                width: cell.width,
                align: cell.align,
                lineBreak: false
              });
          }

          cursorY += 24;
          doc
            .moveTo(PAGE_LEFT, cursorY)
            .lineTo(PAGE_RIGHT, cursorY)
            .lineWidth(0.5)
            .strokeColor(COLORS.border)
            .stroke();
        }
      }

      if (cursorY + 95 > PAGE_BOTTOM_LIMIT) {
        doc.addPage();
        cursorY = 56;
      }

      cursorY += 16;

      const totalPaid = payment.breakdown?.total ?? grandTotal;
      const totalBoxWidth = 256;
      const totalBoxHeight = 34;
      const totalBoxX = PAGE_RIGHT - totalBoxWidth;

      doc.save();
      doc
        .roundedRect(totalBoxX, cursorY, totalBoxWidth, totalBoxHeight, 5)
        .fillAndStroke(COLORS.accentSoft, COLORS.accent);
      doc.restore();

      doc.fontSize(10.5).font('Helvetica-Bold').fillColor(COLORS.ink).text('Total paid', totalBoxX + 12, cursorY + 11, {
        width: 96,
        align: 'left',
        lineBreak: false
      });

      doc
        .fontSize(11.5)
        .font('Helvetica-Bold')
        .fillColor(COLORS.primary)
        .text(formatRupees(totalPaid), totalBoxX + 110, cursorY + 10, {
          width: totalBoxWidth - 122,
          align: 'right',
          lineBreak: false
        });

      cursorY += totalBoxHeight + 28;

      doc
        .moveTo(PAGE_LEFT, cursorY)
        .lineTo(PAGE_RIGHT, cursorY)
        .lineWidth(0.5)
        .strokeColor(COLORS.border)
        .stroke();

      cursorY += 12;

      doc.fontSize(8).font('Helvetica').fillColor(COLORS.muted).text(
        'This is a computer-generated receipt and does not need a signature.',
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
