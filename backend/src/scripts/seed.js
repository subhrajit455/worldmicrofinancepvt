import bcrypt from 'bcrypt';
import { env } from '../config/env.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { AdminUser } from '../models/AdminUser.js';
import { ChargeSettings } from '../models/ChargeSettings.js';

const BCRYPT_ROUNDS = 12;

async function runSeed() {
  try {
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

runSeed();
