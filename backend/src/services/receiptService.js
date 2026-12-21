import fs from 'node:fs/promises';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { env } from '../config/env.js';
import { maskPhone } from '../utils/mask.js';
import { Customer } from '../models/Customer.js';

const LOGO_PATH = path.resolve(import.meta.dirname, '../assets/logo-512.png');
const LOGO_ERROR_LOG_INTERVAL_MS = 60_000;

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

function formatRupees(paise) {
  const rupees = Math.floor(Number(paise) / 100);
  const paisePart = String(Math.round(Number(paise) % 100)).padStart(2, '0');
  const sign = rupees < 0 ? '-' : '';
  const abs = Math.abs(rupees);
  return `Rs ${sign}${indianGrouping(abs)}.${paisePart}`;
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

function formatDateIst(date) {
  if (!date) {
    return '-';
  }
  return new Date(date).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata'
  });
}

export async function buildReceiptPdf(payment) {
  if (!payment || payment.status !== 'paid') {
    throw new Error('Receipt can only be generated for a paid payment');
  }

  let customerName = '-';
  let maskedPhone = '-';
  try {
    const customer = await Customer.findById(payment.customerId).select('name phone').lean();
    if (customer) {
      customerName = customer.name || '-';
      maskedPhone = maskPhone(customer.phone);
    }
  } catch (_) {
    // customer lookup is best-effort; receipt still generated
  }

  const logoBuffer = await getLogoBuffer();

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 50 });
      const chunks = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const legalName = env.APP_NAME || 'World Micro Finance Private Limited';
      const companyAddress = env.COMPANY_ADDRESS || '';
      const companyGstin = env.COMPANY_GSTIN || '';

      if (logoBuffer) {
        doc.image(logoBuffer, 50, 45, { width: 72, height: 72 });
      }
      const textX = logoBuffer ? 135 : 50;
      const textWidth = logoBuffer ? 410 : 495;
      doc.fontSize(13).font('Helvetica-Bold').text(legalName, textX, 50, {
        width: textWidth,
        align: 'left'
      });
      let cursorY = 70;
      if (companyAddress) {
        doc.fontSize(8.5).font('Helvetica').text(companyAddress, textX, cursorY, {
          width: textWidth,
          align: 'left'
        });
        cursorY += 12;
      }
      if (companyGstin) {
        doc.fontSize(8.5).font('Helvetica').text(`GSTIN: ${companyGstin}`, textX, cursorY, {
          width: textWidth,
          align: 'left'
        });
        cursorY += 12;
      }

      doc.moveTo(50, cursorY + 8).lineTo(545, cursorY + 8).stroke();
      cursorY += 20;

      doc.fontSize(17).font('Helvetica-Bold').text('Payment receipt', 50, cursorY);
      cursorY += 24;

      const detailRows = [
        ['Receipt number', payment.receiptNo || '-'],
        ['Paid date', formatDateIst(payment.paidAt)],
        ['Customer name', customerName],
        ['Loan number', payment.loanNumber || '-'],
        ['Registered mobile', maskedPhone],
        ['Order ID', payment.orderId || '-'],
        ['Payment ID', payment.paymentId || '-'],
        [
          'Payment method',
          (payment.method || '-').charAt(0).toUpperCase() + (payment.method || '').slice(1)
        ]
      ];

      doc.fontSize(9).font('Helvetica-Bold');
      for (const [label, value] of detailRows) {
        doc.text(label, 50, cursorY, { width: 150, align: 'left', continued: true });
        doc.font('Helvetica').text(value, 200, cursorY, { width: 345, align: 'left' });
        doc.font('Helvetica-Bold');
        cursorY += 16;
      }

      cursorY += 8;

      doc.fontSize(9).font('Helvetica-Bold').text('EMI breakdown', 50, cursorY);
      cursorY += 10;

      const headers = ['Month', 'Due date', 'EMI', 'Late charges', 'GST', 'Line total'];
      const colX = [50, 120, 200, 290, 370, 440];
      const colWidths = [65, 75, 80, 85, 75, 95];

      doc.fontSize(7.5).font('Helvetica-Bold');
      headers.forEach((h, i) => {
        doc.text(h, colX[i], cursorY, { width: colWidths[i], align: 'right' });
      });
      cursorY += 10;
      doc.moveTo(50, cursorY).lineTo(545, cursorY).stroke();
      cursorY += 6;

      const items = payment.breakdown && payment.breakdown.items ? payment.breakdown.items : [];
      let grandTotal = 0;
      doc.fontSize(8).font('Helvetica');
      for (const item of items) {
        const rowTotal = Number(item.total || 0);
        grandTotal += rowTotal;
        const values = [
          item.month || '-',
          item.dueDate || '-',
          formatRupees(item.emi || 0),
          formatRupees(item.charges || 0),
          formatRupees(item.gst || 0),
          formatRupees(rowTotal)
        ];
        values.forEach((v, i) => {
          doc.text(v, colX[i], cursorY, { width: colWidths[i], align: 'right' });
        });
        cursorY += 12;
      }

      if (items.length === 0) {
        doc.text('No EMI lines', 50, cursorY, { width: 495, align: 'left' });
        cursorY += 12;
      }

      doc.moveTo(50, cursorY).lineTo(545, cursorY).stroke();
      cursorY += 12;

      doc.fontSize(11).font('Helvetica-Bold').text('Total paid', 50, cursorY, { width: 440, align: 'right' });
      doc.text(formatRupees(payment.breakdown.total || grandTotal), 440, cursorY, { width: 105, align: 'right' });
      cursorY += 26;

      doc.fontSize(7.5).font('Helvetica-Oblique').text(
        'This is a computer-generated receipt and does not need a signature.',
        50,
        cursorY,
        { width: 495, align: 'center' }
      );

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
