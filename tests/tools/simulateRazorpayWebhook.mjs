import crypto from 'node:crypto';
import { createHmac } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MongoClient } from '../../backend/node_modules/mongodb/lib/index.js';

const REPO_ROOT = join(import.meta.dirname, '..', '..');
const BACKEND_ENV = join(REPO_ROOT, 'backend', '.env');

function parseEnv(path) {
  const env = {};
  if (!existsSync(path)) {
    return env;
  }
  const text = readFileSync(path, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const eq = trimmed.indexOf('=');
    if (eq === -1) {
      continue;
    }
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        args[key] = next;
        i += 1;
      } else {
        args[key] = true;
      }
    }
  }
  return args;
}

function randomId(prefix) {
  return `${prefix}_${Math.random().toString(36).slice(2, 14)}`;
}

async function readPaymentTotal(orderId) {
  const env = parseEnv(BACKEND_ENV);
  const uri = env.MONGO_URI;
  if (!uri) {
    throw new Error('MONGO_URI not found in backend/.env');
  }
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db(client.databaseName || 'autopay_recovery');
    const payment = await db.collection('payments').findOne({ orderId });
    if (!payment) {
      throw new Error(`No Payment found for orderId ${orderId}`);
    }
    return Number(payment.breakdown && payment.breakdown.total);
  } finally {
    await client.close();
  }
}

function buildEvent({ event, orderId, paymentId, amount, eventId }) {
  const now = Math.floor(Date.now() / 1000);
  const isFailed = event === 'payment.failed';
  const paymentEntity = {
    id: paymentId,
    order_id: orderId,
    amount,
    currency: 'INR',
    status: isFailed ? 'failed' : 'captured',
    method: 'upi',
    captured: !isFailed,
    error_code: isFailed ? 'authorization_failed' : null,
    error_description: isFailed ? 'Authorization failed' : null,
    created_at: now
  };
  const payload = { payment: { entity: paymentEntity } };
  if (event === 'order.paid') {
    payload.order = {
      entity: { id: orderId, amount, currency: 'INR', status: 'paid' }
    };
  }
  return { id: eventId, event, payload };
}

function postWebhook(body, signature, eventId, targetUrl) {
  const parsed = new URL(targetUrl);
  const transport = parsed.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = transport.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          'X-Razorpay-Signature': signature,
          'X-Razorpay-Event-Id': eventId
        }
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          resolve({ status: res.statusCode, body: data });
        });
      }
    );
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!args.order) {
    console.error('Error: --order <orderId> is required');
    process.exit(2);
  }

  const event = args.event || 'payment.captured';
  const eventId = args.eventId || randomId('evt');
  const paymentId = args.paymentId || randomId('pay');

  const env = parseEnv(BACKEND_ENV);
  const secret = args.secret || env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    console.error('Error: RAZORPAY_WEBHOOK_SECRET not found in backend/.env (or pass --secret)');
    process.exit(2);
  }

  let amount = args.amount ? Number(args.amount) : null;
  if (!amount) {
    amount = await readPaymentTotal(args.order);
  }

  const eventObj = buildEvent({ event, orderId: args.order, paymentId, amount, eventId });
  const body = JSON.stringify(eventObj);

  const isBadSignature = args['bad-signature'] === true;

  let signature;
  if (isBadSignature) {
    signature = createHmac('sha256', 'wrong_secret').update(body).digest('hex');
  } else {
    signature = createHmac('sha256', secret).update(body).digest('hex');
  }

  const port = args.port ? Number(args.port) : Number(env.PORT || 5000);
  const baseUrl = (args.url || `http://127.0.0.1:${port}`).replace(/\/+$/, '');
  const targetUrl = baseUrl.endsWith('/api/webhooks/razorpay')
    ? baseUrl
    : `${baseUrl}/api/webhooks/razorpay`;

  const res = await postWebhook(body, signature, eventId, targetUrl);
  let json;
  try {
    json = JSON.parse(res.body);
  } catch {
    json = res.body;
  }

  console.log(`HTTP ${res.status}`);
  console.log(JSON.stringify(json, null, 2));
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
