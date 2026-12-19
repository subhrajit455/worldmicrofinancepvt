import crypto from 'node:crypto';
import { generateSecret, generateURI, verifySync } from 'otplib';
import { env } from '../config/env.js';

const ISSUER = 'AutoPay Recovery';
const ALGORITHM = 'aes-256-gcm';

function getEncryptionKey() {
  return Buffer.from(env.TWO_FACTOR_ENC_KEY, 'hex');
}

export function encryptSecret(secret) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(payload) {
  const parts = String(payload || '').split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted two-factor secret');
  }
  const [ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    getEncryptionKey(),
    Buffer.from(ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final()
  ]);
  return decrypted.toString('utf8');
}

export function generateTotpSetup({ email }) {
  const secret = generateSecret();
  const otpauthUrl = generateURI({
    issuer: ISSUER,
    label: email,
    secret
  });
  return {
    secret,
    otpauthUrl,
    secretEnc: encryptSecret(secret)
  };
}

export function verifyTotpCode({ secretEnc, code, lastTotpStep }) {
  const secret = decryptSecret(secretEnc);
  const result = verifySync({
    secret,
    token: code,
    epochTolerance: 30
  });

  if (!result.valid) {
    return { valid: false, replayed: false };
  }

  if (lastTotpStep !== undefined && lastTotpStep !== null && result.timeStep <= lastTotpStep) {
    return { valid: false, replayed: true };
  }

  return { valid: true, timeStep: result.timeStep };
}
