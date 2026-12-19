import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AdminUser } from '../models/AdminUser.js';
import { AppError } from '../utils/appError.js';
import { logActivity } from './activityLogger.js';
import { generateTotpSetup, verifyTotpCode } from './twoFactorService.js';

const BCRYPT_ROUNDS = 12;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const INVALID_LOGIN_MESSAGE = 'Invalid email or password';
const DUMMY_BCRYPT_HASH =
  '$2b$12$C6UzMDM.H6dfI/f/IKxGhu5Q6qU5U/3gS0hQ1z0W4g6U3t0pW7p8K';

function toAuthUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    twoFactorEnabled: Boolean(user.twoFactor?.enabled)
  };
}

export function signSessionToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      role: user.role,
      type: 'admin_session'
    },
    env.JWT_ADMIN_SECRET,
    { expiresIn: '8h' }
  );
}

function signPendingToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      type: 'admin_pending'
    },
    env.JWT_ADMIN_SECRET,
    { expiresIn: '5m' }
  );
}

export function verifyAdminJwt(token, expectedType) {
  const payload = jwt.verify(token, env.JWT_ADMIN_SECRET);
  if (!payload || payload.type !== expectedType || !payload.sub) {
    throw new Error('Invalid token type');
  }
  return payload;
}

export async function login({ email, password, req }) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await AdminUser.findOne({ email: normalizedEmail });

  if (!user) {
    await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
    await logActivity({
      actor: null,
      action: 'auth.login_failed',
      entity: 'auth',
      after: { email: normalizedEmail },
      req
    });
    throw new AppError(401, 'UNAUTHENTICATED', INVALID_LOGIN_MESSAGE);
  }

  const now = new Date();
  if (!user.isActive || (user.lockedUntil && user.lockedUntil > now)) {
    await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
    await logActivity({
      actor: user,
      action: 'auth.login_failed',
      entity: 'auth',
      entityId: user._id,
      after: { reason: !user.isActive ? 'inactive' : 'locked' },
      req
    });
    throw new AppError(401, 'UNAUTHENTICATED', INVALID_LOGIN_MESSAGE);
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    user.failedLoginCount = (user.failedLoginCount || 0) + 1;
    if (user.failedLoginCount >= MAX_FAILED_ATTEMPTS) {
      user.lockedUntil = new Date(Date.now() + LOCKOUT_MS);
    }
    await user.save();

    await logActivity({
      actor: user,
      action: 'auth.login_failed',
      entity: 'auth',
      entityId: user._id,
      after: {
        failedLoginCount: user.failedLoginCount,
        locked: Boolean(user.lockedUntil)
      },
      req
    });
    throw new AppError(401, 'UNAUTHENTICATED', INVALID_LOGIN_MESSAGE);
  }

  user.failedLoginCount = 0;
  user.lockedUntil = undefined;

  if (user.twoFactor?.enabled) {
    await user.save();
    return {
      twoFactorRequired: true,
      pendingToken: signPendingToken(user)
    };
  }

  user.lastLoginAt = new Date();
  await user.save();

  await logActivity({
    actor: user,
    action: 'auth.login',
    entity: 'auth',
    entityId: user._id,
    req
  });

  return {
    twoFactorRequired: false,
    token: signSessionToken(user),
    user: toAuthUser(user),
    mustChangePassword: Boolean(user.mustChangePassword)
  };
}

export async function verifyTwoFactorLogin({ pendingToken, code, req }) {
  let payload;
  try {
    payload = verifyAdminJwt(pendingToken, 'admin_pending');
  } catch {
    throw new AppError(401, 'UNAUTHENTICATED', 'Two-factor session expired');
  }

  const user = await AdminUser.findById(payload.sub);
  if (!user || !user.isActive || !user.twoFactor?.enabled || !user.twoFactor?.secretEnc) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Two-factor session is invalid');
  }

  const verification = verifyTotpCode({
    secretEnc: user.twoFactor.secretEnc,
    code,
    lastTotpStep: user.twoFactor.lastTotpStep
  });

  if (!verification.valid) {
    await logActivity({
      actor: user,
      action: 'auth.login_failed',
      entity: 'auth',
      entityId: user._id,
      after: { reason: verification.replayed ? 'replayed_2fa' : 'invalid_2fa' },
      req
    });
    throw new AppError(401, 'UNAUTHENTICATED', 'Invalid verification code');
  }

  user.twoFactor.lastTotpStep = verification.timeStep;
  user.failedLoginCount = 0;
  user.lockedUntil = undefined;
  user.lastLoginAt = new Date();
  await user.save();

  await logActivity({
    actor: user,
    action: 'auth.login',
    entity: 'auth',
    entityId: user._id,
    after: { method: '2fa' },
    req
  });

  return {
    token: signSessionToken(user),
    user: toAuthUser(user),
    mustChangePassword: Boolean(user.mustChangePassword)
  };
}

export async function logout({ admin, req }) {
  await logActivity({
    actor: admin,
    action: 'auth.logout',
    entity: 'auth',
    entityId: admin._id,
    req
  });
}

export function getMe(admin) {
  return {
    user: toAuthUser(admin),
    mustChangePassword: Boolean(admin.mustChangePassword)
  };
}

export async function changePassword({ userId, currentPassword, newPassword, req }) {
  const user = await AdminUser.findById(userId);
  if (!user || !user.isActive) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required');
  }

  const matches = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!matches) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Current password is incorrect');
  }

  if (newPassword === currentPassword) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'New password must differ from current password'
    );
  }

  user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  user.mustChangePassword = false;
  user.passwordChangedAt = new Date();
  await user.save();

  await logActivity({
    actor: user,
    action: 'auth.password_change',
    entity: 'auth',
    entityId: user._id,
    req
  });

  return {
    token: signSessionToken(user),
    user: toAuthUser(user),
    mustChangePassword: false
  };
}

export async function setupTwoFactor({ userId }) {
  const user = await AdminUser.findById(userId);
  if (!user || !user.isActive) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required');
  }
  if (user.twoFactor?.enabled) {
    throw new AppError(409, 'CONFLICT', 'Two-factor authentication is already enabled');
  }

  const { secret, otpauthUrl, secretEnc } = generateTotpSetup({ email: user.email });
  user.twoFactor = {
    enabled: false,
    secretEnc,
    lastTotpStep: user.twoFactor?.lastTotpStep
  };
  await user.save();

  return { secret, otpauthUrl };
}

export async function enableTwoFactor({ userId, code, req }) {
  const user = await AdminUser.findById(userId);
  if (!user || !user.isActive) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required');
  }
  if (user.twoFactor?.enabled) {
    throw new AppError(409, 'CONFLICT', 'Two-factor authentication is already enabled');
  }
  if (!user.twoFactor?.secretEnc) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Two-factor setup has not been started');
  }

  const verification = verifyTotpCode({
    secretEnc: user.twoFactor.secretEnc,
    code,
    lastTotpStep: user.twoFactor.lastTotpStep
  });

  if (!verification.valid) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid verification code');
  }

  user.twoFactor.enabled = true;
  user.twoFactor.lastTotpStep = verification.timeStep;
  await user.save();

  await logActivity({
    actor: user,
    action: 'auth.2fa_enable',
    entity: 'auth',
    entityId: user._id,
    req
  });

  return { twoFactorEnabled: true };
}

export async function disableTwoFactor({ userId, password, code, req }) {
  const user = await AdminUser.findById(userId);
  if (!user || !user.isActive) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required');
  }
  if (!user.twoFactor?.enabled || !user.twoFactor?.secretEnc) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Two-factor authentication is not enabled');
  }

  const matches = await bcrypt.compare(password, user.passwordHash);
  if (!matches) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Password is incorrect');
  }

  const verification = verifyTotpCode({
    secretEnc: user.twoFactor.secretEnc,
    code,
    lastTotpStep: user.twoFactor.lastTotpStep
  });

  if (!verification.valid) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid verification code');
  }

  user.twoFactor = {
    enabled: false,
    secretEnc: undefined,
    lastTotpStep: verification.timeStep
  };
  await user.save();

  await logActivity({
    actor: user,
    action: 'auth.2fa_disable',
    entity: 'auth',
    entityId: user._id,
    req
  });

  return { twoFactorEnabled: false };
}
