import { createTransport } from 'nodemailer';
import { env } from '../config/env.js';
import { Customer } from '../models/Customer.js';
import { Payment } from '../models/Payment.js';
import { buildReceiptPdf } from './receiptService.js';

function isSmtpConfigured() {
  if (!env.SMTP_HOST || !env.MAIL_FROM) {
    return false;
  }
  if (env.NODE_ENV === 'production') {
    return Boolean(env.SMTP_USER && env.SMTP_PASS);
  }
  return true;
}

let transporter = null;
if (isSmtpConfigured()) {
  const transportOptions = {
    host: env.SMTP_HOST,
    port: env.SMTP_PORT || 587,
    secure: env.SMTP_SECURE === 'true'
  };
  if (env.SMTP_USER && env.SMTP_PASS) {
    transportOptions.auth = {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS
    };
  }
  transporter = createTransport(transportOptions);
}

function shortName() {
  return env.APP_NAME || 'World Micro Finance';
}

async function getCustomerEmail(customerId) {
  if (!customerId) {
    return null;
  }
  const customer = await Customer.findById(customerId).select('email').lean();
  return customer ? customer.email || null : null;
}

function formatAddress(email) {
  return env.MAIL_FROM || '';
}

function formatPaiseRupees(paise) {
  const n = Math.max(0, Math.round(Number(paise || 0)));
  const rupees = Math.floor(n / 100);
  const rem = String(n % 100).padStart(2, '0');
  return `${rupees.toLocaleString('en-IN')}.${rem}`;
}

async function persistReceiptEmail(paymentId, result) {
  try {
    await Payment.updateOne(
      {
        _id: paymentId,
        $or: [
          { 'receiptEmail.at': { $exists: false } },
          { 'receiptEmail.at': null },
          { 'receiptEmail.at': { $lte: result.at } }
        ]
      },
      {
        $set: {
          receiptEmail: {
            status: result.status,
            at: result.at,
            errorCode: result.errorCode || null
          }
        }
      }
    );
  } catch {
    // Never throw to caller
  }
}

async function sendReceiptEmail(payment) {
  const result = { status: 'skipped', at: new Date(), errorCode: null };

  if (!payment || payment.status !== 'paid') {
    return result;
  }

  try {
    const email = await getCustomerEmail(payment.customerId);
    if (!email || !isSmtpConfigured() || !transporter) {
      await persistReceiptEmail(payment._id, result);
      return result;
    }

    const receiptBuffer = await buildReceiptPdf(payment);
    const amountText = formatPaiseRupees(payment.breakdown?.total || 0);
    const paidDateText = new Date(payment.paidAt).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Kolkata'
    });

    await transporter.sendMail({
      from: formatAddress(),
      to: email,
      subject: `Payment received. Receipt ${payment.receiptNo} | ${shortName()}`,
      text: [
        `Hello,`,
        ``,
        `We have received your payment of Rs ${amountText}.`,
        `Receipt number: ${payment.receiptNo}`,
        `Payment ID: ${payment.paymentId || '-'}`,
        `Order ID: ${payment.orderId}`,
        `Loan number: ${payment.loanNumber}`,
        `Paid date: ${paidDateText}`,
        ``,
        `The receipt PDF is attached to this email.`,
        ``,
        `This is a computer-generated receipt and does not need a signature.`,
        ``,
        `Thank you,`,
        `${shortName()}`
      ].join('\n'),
      html: [
        `<p>Hello,</p>`,
        `<p>We have received your payment of <strong>Rs ${amountText}</strong>.</p>`,
        `<p><strong>Receipt number:</strong> ${payment.receiptNo}</p>`,
        `<p><strong>Payment ID:</strong> ${payment.paymentId || '-'}</p>`,
        `<p><strong>Order ID:</strong> ${payment.orderId}</p>`,
        `<p><strong>Loan number:</strong> ${payment.loanNumber}</p>`,
        `<p><strong>Paid date:</strong> ${paidDateText}</p>`,
        `<p>The receipt PDF is attached to this email.</p>`,
        `<p><small>This is a computer-generated receipt and does not need a signature.</small></p>`,
        `<p>Thank you,<br />${shortName()}</p>`
      ].join(''),
      attachments: [
        {
          filename: `receipt-${payment.receiptNo}.pdf`,
          content: receiptBuffer,
          contentType: 'application/pdf'
        }
      ]
    });

    result.status = 'sent';
    await persistReceiptEmail(payment._id, result);
    return result;
  } catch (err) {
    result.status = 'failed';
    result.errorCode = String(err?.code || 'EMAIL_SEND_FAILED');
    await persistReceiptEmail(payment._id, result);
    return result;
  }
}

export { sendReceiptEmail, isSmtpConfigured };
