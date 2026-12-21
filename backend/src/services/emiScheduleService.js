import cron from 'node-cron';
import { env } from '../config/env.js';
import { Customer } from '../models/Customer.js';
import { MonthlyEmi } from '../models/MonthlyEmi.js';
import { getScheduledMonths, todayIst } from '../utils/dates.js';
import { logActivity } from './activityLogger.js';

const BATCH_SIZE = 200;

function buildDueDocs(customer, today) {
  const schedule = getScheduledMonths(customer);
  const docs = [];

  for (const entry of schedule) {
    if (entry.dueDate <= today) {
      docs.push({
        customerId: customer._id,
        loanNumber: customer.loanNumber,
        month: entry.month,
        dueDate: entry.dueDate,
        amount: customer.emiAmount,
        status: 'pending'
      });
    }
  }

  return docs;
}

async function insertPendingRows(docs) {
  if (docs.length === 0) {
    return 0;
  }

  try {
    const inserted = await MonthlyEmi.insertMany(docs, { ordered: false });
    return inserted.length;
  } catch (err) {
    const rawWriteErrors = err?.writeErrors;
    const writeErrors = Array.isArray(rawWriteErrors)
      ? rawWriteErrors
      : rawWriteErrors
        ? [rawWriteErrors]
        : [];
    const nonDuplicate = writeErrors.find(
      (e) => (e?.code ?? e?.err?.code) !== 11000
    );
    if (nonDuplicate || (writeErrors.length === 0 && err?.code !== 11000)) {
      throw err;
    }
    return docs.length - (writeErrors.length || 1);
  }
}

export async function createDueRowsForCustomer(customer) {
  const docs = buildDueDocs(customer, todayIst());
  const created = await insertPendingRows(docs);
  return { created };
}

export async function createDueRowsForCustomers(customers) {
  if (!Array.isArray(customers) || customers.length === 0) {
    return { customers: 0, created: 0 };
  }

  const today = todayIst();
  let totalCreated = 0;

  for (let i = 0; i < customers.length; i += BATCH_SIZE) {
    const batch = customers.slice(i, i + BATCH_SIZE);
    const docs = [];
    for (const customer of batch) {
      docs.push(...buildDueDocs(customer, today));
    }
    totalCreated += await insertPendingRows(docs);
  }

  return {
    customers: customers.length,
    created: totalCreated
  };
}

export async function createDueRowsForAll() {
  const today = todayIst();
  let lastId = null;
  let totalCustomers = 0;
  let totalCreated = 0;

  while (true) {
    const query = { isActive: true };
    if (lastId) {
      query._id = { $gt: lastId };
    }

    const batch = await Customer.find(query)
      .sort({ _id: 1 })
      .limit(BATCH_SIZE)
      .select('_id loanNumber loanStartDate durationMonths emiAmount emiDueDay')
      .lean();

    if (batch.length === 0) {
      break;
    }

    lastId = batch[batch.length - 1]._id;
    totalCustomers += batch.length;

    const docs = [];
    for (const customer of batch) {
      docs.push(...buildDueDocs(customer, today));
    }
    totalCreated += await insertPendingRows(docs);

    if (batch.length < BATCH_SIZE) {
      break;
    }
  }

  return {
    customers: totalCustomers,
    created: totalCreated
  };
}

export function startDailyEmiJob() {
  if (env.NODE_ENV === 'test' || !env.EMI_JOB_ENABLED) {
    return null;
  }

  async function runJob() {
    try {
      const { customers, created } = await createDueRowsForAll();
      if (created > 0) {
        await logActivity({
          actor: null,
          action: 'emi.auto_generate',
          entity: 'emi',
          after: { customers, created }
        });
      }
    } catch (err) {
      console.error(`Daily EMI job failed: ${err.message}`);
    }
  }

  const task = cron.schedule('5 0 * * *', runJob, {
    timezone: 'Asia/Kolkata'
  });

  void runJob();

  return task;
}
