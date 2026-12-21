import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export function signPaySession(payload) {
  return jwt.sign(
    { ...payload, type: 'pay_session' },
    env.JWT_PAY_SECRET,
    { expiresIn: `${env.PAY_SESSION_MINUTES}m` }
  );
}

export function verifyPaySession(token) {
  const payload = jwt.verify(token, env.JWT_PAY_SECRET);
  if (!payload || payload.type !== 'pay_session' || !payload.sub) {
    throw new Error('Invalid token type');
  }
  return payload;
}
