import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from '../../backend/node_modules/dotenv/lib/main.js';
import mongoose from '../../backend/node_modules/mongoose/index.js';
import { Payment } from '../../backend/src/models/Payment.js';
import { MonthlyEmi } from '../../backend/src/models/MonthlyEmi.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../backend/.env') });

const COLLECTIONS = [
  'adminusers',
  'customers',
  'monthlyemis',
  'chargesettings',
  'payments',
  'otpsessions',
  'activitylogs',
  'counters'
];

function checkInt(label, value) {
  return {
    field: label,
    value,
    jsType: typeof value,
    bsonType: value?.constructor?.name || typeof value,
    isSafeInteger: Number.isInteger(value)
  };
}

async function main() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    throw new Error('MONGO_URI is missing from backend/.env');
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    console.log('Connected DB:', mongoose.connection.name);
    console.log('=== INDEXES ===');
    for (const name of COLLECTIONS) {
      const indexes = await mongoose.connection.db.collection(name).indexes();
      console.log(`\n[${name}] (${indexes.length} indexes)`);
      for (const idx of indexes) {
        const flags = [];
        if (idx.unique) flags.push('unique');
        if (idx.sparse) flags.push('sparse');
        if (idx.partialFilterExpression) {
          flags.push(`partial=${JSON.stringify(idx.partialFilterExpression)}`);
        }
        if (idx.expireAfterSeconds !== undefined) {
          flags.push(`ttl=${idx.expireAfterSeconds}s`);
        }
        if (idx.weights) {
          flags.push(`textWeights=${JSON.stringify(idx.weights)}`);
        }
        console.log(
          `  - ${idx.name}: ${JSON.stringify(idx.key)}${flags.length ? ` [${flags.join(', ')}]` : ''}`
        );
      }
    }

    console.log('\n=== MONEY INTEGER CHECK (Mongoose + BSON) ===');
    const payment = await Payment.findOne({}).lean();
    const emi = await MonthlyEmi.findOne({}).lean();
    const checks = [];
    if (payment?.breakdown) {
      checks.push(checkInt('payment.breakdown.emi', payment.breakdown.emi));
      checks.push(checkInt('payment.breakdown.charges', payment.breakdown.charges));
      checks.push(checkInt('payment.breakdown.gst', payment.breakdown.gst));
      checks.push(checkInt('payment.breakdown.total', payment.breakdown.total));
      if (Array.isArray(payment.breakdown.items) && payment.breakdown.items[0]) {
        const item = payment.breakdown.items[0];
        checks.push(checkInt('payment.breakdown.items[0].emi', item.emi));
        checks.push(checkInt('payment.breakdown.items[0].charges', item.charges));
        checks.push(checkInt('payment.breakdown.items[0].gst', item.gst));
        checks.push(checkInt('payment.breakdown.items[0].total', item.total));
      }
    }
    if (emi) {
      checks.push(checkInt('monthlyemi.amount', emi.amount));
      if (emi.adjustment?.amount !== undefined) {
        checks.push(checkInt('monthlyemi.adjustment.amount', emi.adjustment.amount));
      }
    }
    console.log(JSON.stringify(checks, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
