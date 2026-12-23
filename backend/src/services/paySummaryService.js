import { env } from '../config/env.js';
import { MonthlyEmi } from '../models/MonthlyEmi.js';
import { Payment } from '../models/Payment.js';
import { AppError } from '../utils/appError.js';
import { maskName, maskPhone } from '../utils/mask.js';
import { computeLateDays, computeBreakdown } from './chargeCalculator.js';
import { getSettings } from './chargeSettingsService.js';
import { todayIst, todayIstString, formatUtcDate } from '../utils/dates.js';

export async function getSummary(customer) {
  const [failedEmis, paidPayments, settings] = await Promise.all([
    MonthlyEmi.find({
      customerId: customer._id,
      status: 'failed'
    })
      .sort({ dueDate: 1, month: 1 })
      .lean(),
    Payment.find({
      customerId: customer._id,
      status: 'paid',
      receiptNo: { $exists: true, $ne: null }
    })
      .sort({ paidAt: -1, createdAt: -1 })
      .limit(10)
      .select('paymentId receiptNo paidAt breakdown.total breakdown.items.month')
      .lean(),
    getSettings()
  ]);

  if ((!failedEmis || failedEmis.length === 0) && paidPayments.length === 0) {
    throw new AppError(400, 'NOT_ELIGIBLE', 'No overdue payment found for this loan.');
  }

  const today = todayIst();
  const asOf = todayIstString();

  const items = [];
  const totals = { emi: 0, charges: 0, gst: 0, total: 0 };

  for (const emiDoc of failedEmis || []) {
    const dueDateStr = formatUtcDate(emiDoc.dueDate);
    const lateDays = computeLateDays(dueDateStr, today, settings.graceDays);
    const breakdown = computeBreakdown({
      emi: emiDoc.amount,
      lateDays,
      settings,
      adjustment: emiDoc.adjustment || null
    });

    items.push({
      emiId: String(emiDoc._id),
      month: emiDoc.month,
      dueDate: dueDateStr,
      emi: breakdown.emi,
      lateDays: breakdown.lateDays,
      charges: breakdown.charges,
      gst: breakdown.gst,
      total: breakdown.total
    });

    totals.emi += breakdown.emi;
    totals.charges += breakdown.charges;
    totals.gst += breakdown.gst;
    totals.total += breakdown.total;
  }

  const receipts = paidPayments
    .filter((p) => p.paymentId && p.receiptNo)
    .map((p) => ({
      paymentId: p.paymentId,
      receiptNo: p.receiptNo,
      paidAt: p.paidAt || null,
      amount: p.breakdown?.total || 0,
      months: (p.breakdown?.items || []).map((it) => it.month).filter(Boolean)
    }));

  return {
    maskedName: maskName(customer.name),
    loanNumber: customer.loanNumber,
    maskedPhone: maskPhone(customer.phone),
    items,
    totals,
    paidPayments: receipts,
    currency: 'INR',
    asOf,
    sessionExpiresAt: new Date(Date.now() + env.PAY_SESSION_MINUTES * 60 * 1000).toISOString()
  };
}
