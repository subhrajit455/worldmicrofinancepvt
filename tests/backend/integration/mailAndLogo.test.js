import fs from 'node:fs/promises';
import net from 'node:net';
import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import request from 'supertest';

const { sendMailMock, smtpState } = vi.hoisted(() => {
  process.env.SMTP_HOST = 'smtp.example.test';
  process.env.SMTP_PORT = '587';
  process.env.SMTP_SECURE = 'false';
  process.env.SMTP_USER = 'smtp-test-user';
  process.env.SMTP_PASS = 'smtp-test-password';
  process.env.MAIL_FROM = 'receipts@example.test';

  return {
    sendMailMock: vi.fn(async () => {
      const err = new Error('Authentication unsuccessful');
      err.code = 'EAUTH';
      throw err;
    }),
    smtpState: { overrideTransporter: null }
  };
});

vi.mock('nodemailer', () => {
  const transporterProxy = {
    sendMail: (mailOptions) =>
      smtpState.overrideTransporter
        ? smtpState.overrideTransporter.sendMail(mailOptions)
        : sendMailMock(mailOptions)
  };
  return {
    default: { createTransport: vi.fn(() => transporterProxy) },
    createTransport: vi.fn(() => transporterProxy)
  };
});

import { Payment } from '../../../backend/src/models/Payment.js';
import { buildReceiptPdf } from '../../../backend/src/services/receiptService.js';
import { connectTestDb, clearTestDb, disconnectTestDb } from '../../helpers/db.js';
import { seedAdmin, seedCustomer, seedEmi, seedPayment } from '../../helpers/seed.js';
import { getTestApp, createAdminAgent } from '../../helpers/appAgent.js';

describe('SMTP failure handling and missing receipt logo resilience', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    sendMailMock.mockClear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T06:00:00.000Z'));
  });

  afterEach(() => {
    smtpState.overrideTransporter = null;
    sendMailMock.mockClear();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  it('still builds valid PDF when logo cannot be read, throttles missing-logo console.error, does not cache failures, and caches once read succeeds', async () => {
    const cust = await seedCustomer({ loanNumber: 'LOGOMISS1' });
    const emi = await seedEmi({
      customer: cust,
      month: '2026-12',
      status: 'paid',
      paidVia: 'razorpay',
      paidAt: new Date('2026-12-18T05:00:00.000Z')
    });
    const payment = await seedPayment({
      customer: cust,
      emiIds: [emi._id],
      orderId: 'order_LogoMiss1',
      paymentId: 'pay_LogoMiss1',
      receiptNo: 'RCP-2026-000501',
      status: 'paid',
      method: 'upi',
      paidAt: new Date('2026-12-18T05:00:00.000Z')
    });

    const realReadFile = fs.readFile.bind(fs);
    let readAttempts = 0;
    const readSpy = vi.spyOn(fs, 'readFile').mockImplementation((...args) => {
      readAttempts += 1;
      if (readAttempts <= 2) {
        const err = new Error('ENOENT missing logo');
        err.code = 'ENOENT';
        return Promise.reject(err);
      }
      return realReadFile(...args);
    });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    // 1st failure -> builds PDF without logo and logs error code once
    const buf1 = await buildReceiptPdf(payment.toObject());
    expect(buf1.subarray(0, 5).toString()).toBe('%PDF-');
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(errSpy.mock.calls[0][0]).toContain('ENOENT');

    // 2nd failure within 1 minute -> retries readFile (failure was NOT cached) and throttles console.error
    vi.setSystemTime(new Date('2026-12-18T06:00:20.000Z'));
    const buf2 = await buildReceiptPdf(payment.toObject());
    expect(buf2.subarray(0, 5).toString()).toBe('%PDF-');
    expect(readSpy).toHaveBeenCalledTimes(2);
    expect(errSpy).toHaveBeenCalledTimes(1);

    // 3rd call succeeds reading real logo-512.png and caches it
    const buf3 = await buildReceiptPdf(payment.toObject());
    expect(buf3.subarray(0, 5).toString()).toBe('%PDF-');
    expect(readSpy).toHaveBeenCalledTimes(3);

    // 4th call uses cached buffer without re-reading disk
    const buf4 = await buildReceiptPdf(payment.toObject());
    expect(buf4.subarray(0, 5).toString()).toBe('%PDF-');
    expect(readSpy).toHaveBeenCalledTimes(3);
  });

  it('on mocked SMTP failure keeps Payment paid, saves receiptEmail status failed with errorCode, and logs no address/body', async () => {
    const app = getTestApp();
    const sa = await seedAdmin({ email: 'smtp-sa@example.test', role: 'superadmin' });
    const { cookieHeader } = createAdminAgent(sa);

    const customerEmail = 'smtp.fail.customer@example.test';
    const cust = await seedCustomer({
      name: 'SMTP Fail User',
      email: customerEmail,
      loanNumber: 'SMTPFAIL1'
    });
    const emi = await seedEmi({
      customer: cust,
      month: '2026-12',
      status: 'paid',
      paidVia: 'razorpay',
      paidAt: new Date('2026-12-18T05:00:00.000Z')
    });
    const payment = await seedPayment({
      customer: cust,
      emiIds: [emi._id],
      orderId: 'order_SmtpFail1',
      paymentId: 'pay_SmtpFail1',
      receiptNo: 'RCP-2026-000502',
      status: 'paid',
      method: 'upi',
      paidAt: new Date('2026-12-18T05:00:00.000Z')
    });

    const logChunks = [];
    vi.spyOn(console, 'info').mockImplementation((...a) => logChunks.push(a.join(' ')));
    vi.spyOn(console, 'error').mockImplementation((...a) => logChunks.push(a.join(' ')));
    const origOut = process.stdout.write.bind(process.stdout);
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk, ...rest) => {
      logChunks.push(String(chunk));
      return origOut(chunk, ...rest);
    });

    const res = await request(app)
      .post(`/api/admin/payments/${payment._id}/resend-receipt`)
      .set('Cookie', cookieHeader);

    expect(res.status).toBe(200);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(res.body.data.receiptEmail.status).toBe('failed');
    expect(res.body.data.receiptEmail.errorCode).toBe('EAUTH');

    const saved = await Payment.findById(payment._id).lean();
    expect(saved.status).toBe('paid');
    expect(saved.receiptEmail.status).toBe('failed');
    expect(saved.receiptEmail.errorCode).toBe('EAUTH');

    const logs = logChunks.join('\n');
    expect(logs).not.toContain(customerEmail);
    expect(logs).not.toContain('computer-generated receipt');
    expect(logs).not.toContain('smtp-test-password');
  });

  it('sends a real receipt email with subject, body containing receiptNo, no phone, and PDF attachment to a local net SMTP server on 127.0.0.1', async () => {
    const sockets = new Set();
    const receivedMessages = [];
    let resolveMessage;
    const messageReceived = new Promise((resolve) => {
      resolveMessage = resolve;
    });

    const server = net.createServer((socket) => {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));

      let buffer = '';
      let inData = false;
      let rawMessage = '';
      socket.write('220 127.0.0.1 ESMTP Test\r\n');

      const acceptIfDone = () => {
        const endIdx = buffer.indexOf('\r\n.\r\n');
        if (endIdx === -1) {
          return false;
        }
        rawMessage += buffer.slice(0, endIdx);
        buffer = buffer.slice(endIdx + 5);
        inData = false;
        receivedMessages.push(rawMessage.replace(/^\.\./gm, '.'));
        rawMessage = '';
        socket.write('250 2.0.0 Message accepted\r\n');
        resolveMessage();
        return true;
      };

      socket.on('data', (chunk) => {
        buffer += chunk.toString('latin1');
        if (inData && !acceptIfDone()) {
          return;
        }

        let nl;
        while (!inData && (nl = buffer.indexOf('\r\n')) !== -1) {
          const line = buffer.slice(0, nl);
          buffer = buffer.slice(nl + 2);
          const cmd = line.toUpperCase();
          if (cmd.startsWith('EHLO')) {
            socket.write('250-127.0.0.1\r\n250 OK\r\n');
          } else if (
            cmd.startsWith('HELO') ||
            cmd.startsWith('MAIL FROM') ||
            cmd.startsWith('RCPT TO') ||
            cmd.startsWith('NOOP') ||
            cmd.startsWith('RSET')
          ) {
            socket.write('250 OK\r\n');
          } else if (cmd === 'DATA') {
            inData = true;
            socket.write('354 Start mail input\r\n');
            if (!acceptIfDone()) {
              return;
            }
          } else if (cmd === 'QUIT') {
            socket.write('221 Bye\r\n');
            socket.end();
          } else {
            socket.write('500 Unknown command\r\n');
          }
        }
      });
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();

    const actualNodemailer = await vi.importActual('nodemailer');
    const createRealTransport =
      actualNodemailer.createTransport || actualNodemailer.default?.createTransport;
    smtpState.overrideTransporter = createRealTransport({
      host: '127.0.0.1',
      port,
      secure: false
    });

    let timeoutId;
    try {
      const app = getTestApp();
      const sa = await seedAdmin({ email: 'smtp-ok@example.test', role: 'superadmin' });
      const { cookieHeader } = createAdminAgent(sa);
      const customerEmail = 'smtp.ok.customer@example.test';
      const customerPhone = '9876543210';
      const cust = await seedCustomer({
        name: 'SMTP Ok User',
        phone: customerPhone,
        email: customerEmail,
        loanNumber: 'SMTPOK01'
      });
      const emi = await seedEmi({
        customer: cust,
        month: '2026-12',
        status: 'paid',
        paidVia: 'razorpay',
        paidAt: new Date('2026-12-18T05:00:00.000Z')
      });
      const payment = await seedPayment({
        customer: cust,
        emiIds: [emi._id],
        orderId: 'order_SmtpOk1',
        paymentId: 'pay_SmtpOk1',
        receiptNo: 'RCP-2026-000503',
        status: 'paid',
        method: 'upi',
        paidAt: new Date('2026-12-18T05:00:00.000Z')
      });

      const res = await request(app)
        .post(`/api/admin/payments/${payment._id}/resend-receipt`)
        .set('Cookie', cookieHeader);

      await Promise.race([
        messageReceived,
        new Promise((_, reject) => {
          timeoutId = setTimeout(
            () => reject(new Error('Timed out after 10s waiting for local SMTP server message')),
            10000
          );
        })
      ]);

      expect(res.status).toBe(200);
      expect(res.body.data.receiptEmail.status).toBe('sent');

      const saved = await Payment.findById(payment._id).lean();
      expect(saved.receiptEmail.status).toBe('sent');
      expect(receivedMessages).toHaveLength(1);

      const raw = receivedMessages[0].replace(/\r\n[ \t]+/g, ' ');
      expect(raw).toContain(`To: ${customerEmail}`);
      expect(raw).toContain(
        `Subject: Payment received. Receipt RCP-2026-000503 | ${process.env.APP_NAME}`
      );
      expect(raw).toContain('RCP-2026-000503');
      expect(raw).not.toContain(customerPhone);

      const boundaryMatch = raw.match(
        /Content-Type:\s*multipart\/[^;\r\n]+;\s*boundary="?([^"\r\n;]+)"?/i
      );
      expect(boundaryMatch).toBeTruthy();
      const parts = raw.split(`--${boundaryMatch[1]}`);
      const pdfPart = parts.find((part) => /Content-Type:\s*application\/pdf/i.test(part));
      expect(pdfPart).toBeTruthy();
      const sepIdx = pdfPart.indexOf('\r\n\r\n');
      expect(sepIdx).toBeGreaterThan(-1);
      const partHeaders = pdfPart.slice(0, sepIdx);
      const partBody = pdfPart.slice(sepIdx + 4).trim();
      expect(partHeaders).toMatch(/Content-Transfer-Encoding:\s*base64/i);
      const pdfBuf = Buffer.from(partBody.replace(/\s+/g, ''), 'base64');
      expect(pdfBuf.length).toBeGreaterThan(1024);
      expect(pdfBuf.subarray(0, 5).toString()).toBe('%PDF-');
    } finally {
      clearTimeout(timeoutId);
      smtpState.overrideTransporter = null;
      for (const socket of sockets) {
        socket.destroy();
      }
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
