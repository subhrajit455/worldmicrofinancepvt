import mongoose from '../../backend/node_modules/mongoose/index.js';
import bcrypt from '../../backend/node_modules/bcrypt/bcrypt.js';
import { AdminUser } from '../../backend/src/models/AdminUser.js';
import { Customer } from '../../backend/src/models/Customer.js';
import { MonthlyEmi } from '../../backend/src/models/MonthlyEmi.js';
import { ChargeSettings } from '../../backend/src/models/ChargeSettings.js';
import { Payment } from '../../backend/src/models/Payment.js';
import { encryptSecret } from '../../backend/src/services/twoFactorService.js';

export const FIXED_NOW = new Date('2026-12-18T06:00:00.000Z');
export const DEFAULT_PASSWORD = 'TestPassword123';

export async function seedAdmin({
  name = 'Test SuperAdmin',
  email = 'superadmin@example.test',
  password = DEFAULT_PASSWORD,
  role = 'superadmin',
  isActive = true,
  mustChangePassword = false,
  passwordChangedAt = new Date('2026-12-01T00:00:00.000Z'),
  twoFactorSecret = null,
  failedLoginCount = 0,
  lockedUntil = undefined
} = {}) {
  const passwordHash = await bcrypt.hash(password, 4);
  const twoFactor = twoFactorSecret
    ? {
        enabled: true,
        secretEnc: encryptSecret(twoFactorSecret)
      }
    : { enabled: false };

  return AdminUser.create({
    name,
    email,
    passwordHash,
    role,
    isActive,
    mustChangePassword,
    passwordChangedAt,
    twoFactor,
    failedLoginCount,
    lockedUntil
  });
}

export async function seedChargeSettings({
  mode = 'per_day',
  amount = 5000,
  graceDays = 3,
  maxCap = 50000,
  gstPercent = 18,
  updatedBy = undefined
} = {}) {
  return ChargeSettings.findOneAndUpdate(
    { key: 'default' },
    {
      $set: {
        key: 'default',
        mode,
        amount,
        graceDays,
        maxCap,
        gstPercent,
        ...(updatedBy ? { updatedBy } : {})
      }
    },
    { upsert: true, new: true }
  );
}

export async function seedCustomer({
  name = 'Biswajit Biswas',
  phone = '9876543210',
  email = 'customer@example.test',
  loanNumber = 'LN123456',
  loanStartDate = new Date('2026-01-05T00:00:00.000Z'),
  durationMonths = 24,
  emiAmount = 534000,
  emiDueDay = 5,
  isActive = true,
  createdBy = undefined
} = {}) {
  return Customer.create({
    name,
    phone,
    email,
    loanNumber,
    loanStartDate,
    durationMonths,
    emiAmount,
    emiDueDay,
    isActive,
    ...(createdBy ? { createdBy } : {})
  });
}

export async function seedEmi({
  customer,
  month = '2026-12',
  dueDate = new Date('2026-12-05T00:00:00.000Z'),
  amount = undefined,
  status = 'failed',
  paidAt = undefined,
  paidVia = undefined,
  paymentId = undefined,
  adjustment = undefined
}) {
  return MonthlyEmi.create({
    customerId: customer._id,
    loanNumber: customer.loanNumber,
    month,
    dueDate,
    amount: amount ?? customer.emiAmount,
    status,
    paidAt,
    paidVia,
    paymentId,
    adjustment
  });
}

export async function seedPayment({
  customer,
  emiIds = [],
  orderId = 'order_TestOrder001',
  paymentId = undefined,
  receiptNo = undefined,
  status = 'created',
  method = undefined,
  paidAt = undefined,
  reviewFlag = undefined,
  reviewResolved = undefined,
  receiptEmail = undefined,
  breakdown = undefined
}) {
  const defaultBreakdown = breakdown || {
    emi: 534000,
    lateDays: 10,
    charges: 50000,
    gst: 9000,
    total: 593000,
    items: [
      {
        emiId: emiIds[0] || new mongoose.Types.ObjectId(),
        month: '2026-12',
        dueDate: new Date('2026-12-05T00:00:00.000Z'),
        emi: 534000,
        lateDays: 10,
        charges: 50000,
        gst: 9000,
        total: 593000
      }
    ]
  };

  return Payment.create({
    customerId: customer._id,
    loanNumber: customer.loanNumber,
    emiIds,
    orderId,
    paymentId,
    receiptNo,
    status,
    method,
    paidAt,
    reviewFlag,
    reviewResolved,
    receiptEmail,
    breakdown: defaultBreakdown
  });
}
