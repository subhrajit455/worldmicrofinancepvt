import { fileURLToPath } from 'node:url';
import bcrypt from 'bcrypt';
import { env } from '../config/env.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { AdminUser } from '../models/AdminUser.js';
import { ChargeSettings } from '../models/ChargeSettings.js';

const BCRYPT_ROUNDS = 12;
const KNOWN_SAMPLE_PASSWORDS = new Set(['ChangeMe1234']);

export function validateSeedConfig(config) {
  if (config.NODE_ENV !== 'production') {
    return;
  }
  if (
    !config.SEED_ADMIN_PASSWORD ||
    config.SEED_ADMIN_PASSWORD.length < 12 ||
    KNOWN_SAMPLE_PASSWORDS.has(config.SEED_ADMIN_PASSWORD)
  ) {
    throw new Error(
      'In production, SEED_ADMIN_PASSWORD must be at least 12 characters and not a sample value.'
    );
  }
  if (String(config.SEED_ADMIN_EMAIL || '').toLowerCase().endsWith('@xyz.in')) {
    throw new Error(
      'In production, SEED_ADMIN_EMAIL cannot use the placeholder @xyz.in domain.'
    );
  }
}

async function runSeed() {
  try {
    validateSeedConfig(env);

    await connectDb();

    const existingSuperAdmin = await AdminUser.exists({ role: 'superadmin' });
    if (existingSuperAdmin) {
      console.info('Seed skipped: SuperAdmin already exists');
    } else {
      const passwordHash = await bcrypt.hash(env.SEED_ADMIN_PASSWORD, BCRYPT_ROUNDS);
      await AdminUser.create({
        name: 'Super Admin',
        email: env.SEED_ADMIN_EMAIL,
        passwordHash,
        role: 'superadmin',
        isActive: true,
        mustChangePassword: true
      });
      console.info(`Seeded initial SuperAdmin (${env.SEED_ADMIN_EMAIL})`);
    }

    const existingSettings = await ChargeSettings.exists({ key: 'default' });
    if (existingSettings) {
      console.info('Seed skipped: ChargeSettings default already exists');
    } else {
      await ChargeSettings.create({
        key: 'default',
        mode: 'per_day',
        amount: 0,
        graceDays: 0,
        maxCap: 0,
        gstPercent: 0
      });
      console.info('Seeded default ChargeSettings');
    }

    await disconnectDb();
    process.exit(0);
  } catch (err) {
    console.error(`Seed failed: ${err.message}`);
    await disconnectDb();
    process.exit(1);
  }
}

if (process.argv[1] && pathResolveEqual(process.argv[1], fileURLToPath(import.meta.url))) {
  runSeed();
}

function pathResolveEqual(a, b) {
  return a.replace(/\\/g, '/').toLowerCase() === b.replace(/\\/g, '/').toLowerCase();
}
