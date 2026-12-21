export const TEST_MONGO_URI =
  'mongodb://127.0.0.1:27017/autopay_recovery_test?replicaSet=rs0&directConnection=true';

export function extractDbName(uri) {
  if (!uri || typeof uri !== 'string') {
    return '';
  }
  try {
    const parsed = new URL(uri);
    return parsed.pathname.replace(/^\//, '').split('/')[0] || '';
  } catch {
    return '';
  }
}

export function assertTestDatabaseUri(uri) {
  const dbName = extractDbName(uri);
  if (!dbName || !dbName.endsWith('_test')) {
    throw new Error(
      `FATAL: Test setup aborted because MONGO_URI database "${dbName || '(empty)'}" does not end with "_test".`
    );
  }
  return dbName;
}

// Fail fast if caller's shell environment already specifies a non-test database.
if (process.env.MONGO_URI !== undefined && process.env.MONGO_URI !== '') {
  assertTestDatabaseUri(process.env.MONGO_URI);
}

// Overwrite MONGO_URI before dotenv or any application module loads.
process.env.MONGO_URI = TEST_MONGO_URI;
assertTestDatabaseUri(process.env.MONGO_URI);

process.env.NODE_ENV = 'test';
process.env.APP_NAME = 'World Micro Finance Private Limited';
process.env.APP_BASE_URL = 'http://127.0.0.1:5099';
process.env.PORT = '5099';
process.env.TRUST_CLOUDFLARE = 'true';
process.env.EMI_JOB_ENABLED = 'false';

process.env.JWT_ADMIN_SECRET = 'test_admin_jwt_secret_minimum_32_characters_long_01';
process.env.JWT_PAY_SECRET = 'test_pay_jwt_secret_minimum_32_characters_long_02';
process.env.OTP_HMAC_SECRET = 'test_otp_hmac_secret_minimum_32_characters_long_03';
process.env.TWO_FACTOR_ENC_KEY =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

process.env.SEED_ADMIN_EMAIL = 'seed-admin@example.test';
process.env.SEED_ADMIN_PASSWORD = 'SeedPassword1234';

process.env.SMS_PROVIDER = 'mock';
process.env.OTP_CHANNEL = 'sms';
process.env.OTP_EXPIRY_MINUTES = '5';
process.env.OTP_MAX_ATTEMPTS = '5';
process.env.OTP_RESEND_COOLDOWN_SECONDS = '60';
process.env.OTP_RESEND_MAX_PER_HOUR = '3';
process.env.PAY_SESSION_MINUTES = '15';

process.env.RAZORPAY_KEY_ID = 'rzp_test_unit0000000001';
process.env.RAZORPAY_KEY_SECRET = 'test_razorpay_key_secret_12345';
process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_webhook_secret_12345678';

delete process.env.SMTP_HOST;
delete process.env.SMTP_PORT;
delete process.env.SMTP_SECURE;
delete process.env.SMTP_USER;
delete process.env.SMTP_PASS;
delete process.env.MAIL_FROM;
delete process.env.COMPANY_ADDRESS;
delete process.env.COMPANY_GSTIN;
delete process.env.SUPPORT_EMAIL;
