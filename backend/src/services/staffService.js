import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { AdminUser } from '../models/AdminUser.js';
import { AppError } from '../utils/appError.js';
import { logActivity } from './activityLogger.js';

const BCRYPT_ROUNDS = 12;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const ALL_CHARS = LETTERS + DIGITS;

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function generateTemporaryPassword(length = 12) {
  const chars = [
    LETTERS[crypto.randomInt(LETTERS.length)],
    DIGITS[crypto.randomInt(DIGITS.length)]
  ];
  for (let i = chars.length; i < length; i += 1) {
    chars.push(ALL_CHARS[crypto.randomInt(ALL_CHARS.length)]);
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export async function listStaff({ q, isActive, page, limit }) {
  const filter = {};
  if (q) {
    const pattern = new RegExp(escapeRegex(q.trim()), 'i');
    filter.$or = [{ name: pattern }, { email: pattern }];
  }
  if (typeof isActive === 'boolean') {
    filter.isActive = isActive;
  }

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    AdminUser.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    AdminUser.countDocuments(filter)
  ]);

  return {
    items: items.map((item) => item.toJSON()),
    page,
    limit,
    total
  };
}

export async function createStaff({ name, email, role, temporaryPassword, actor, req }) {
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await AdminUser.exists({ email: normalizedEmail });
  if (existing) {
    throw new AppError(409, 'CONFLICT', 'An admin account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(temporaryPassword, BCRYPT_ROUNDS);
  const created = await AdminUser.create({
    name: name.trim(),
    email: normalizedEmail,
    passwordHash,
    role,
    isActive: true,
    mustChangePassword: true
  });

  const payload = created.toJSON();
  await logActivity({
    actor,
    action: 'staff.create',
    entity: 'staff',
    entityId: created._id,
    after: payload,
    req
  });

  return payload;
}

export async function updateStaff({ id, name, role, isActive, actor, req }) {
  const target = await AdminUser.findById(id);
  if (!target) {
    throw new AppError(404, 'NOT_FOUND', 'Staff member not found');
  }

  const isSelf = String(target._id) === String(actor._id);
  if (isSelf && isActive === false) {
    throw new AppError(400, 'VALIDATION_ERROR', 'You cannot deactivate your own account');
  }
  if (isSelf && role && role !== target.role) {
    throw new AppError(400, 'VALIDATION_ERROR', 'You cannot change your own role');
  }

  const removingSuperAdmin =
    target.role === 'superadmin' &&
    target.isActive &&
    ((role && role !== 'superadmin') || isActive === false);

  if (removingSuperAdmin) {
    const remaining = await AdminUser.countDocuments({
      role: 'superadmin',
      isActive: true,
      _id: { $ne: target._id }
    });
    if (remaining === 0) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Cannot remove or demote the last active SuperAdmin'
      );
    }
  }

  const before = target.toJSON();

  if (name !== undefined) {
    target.name = name.trim();
  }
  if (role !== undefined) {
    target.role = role;
  }
  if (isActive !== undefined) {
    if (target.isActive && isActive === false) {
      target.passwordChangedAt = new Date();
    }
    target.isActive = isActive;
  }

  await target.save();
  const after = target.toJSON();

  await logActivity({
    actor,
    action: 'staff.update',
    entity: 'staff',
    entityId: target._id,
    before,
    after,
    req
  });

  return after;
}

export async function resetStaffPassword({ id, actor, req }) {
  const target = await AdminUser.findById(id);
  if (!target) {
    throw new AppError(404, 'NOT_FOUND', 'Staff member not found');
  }

  const temporaryPassword = generateTemporaryPassword(12);
  target.passwordHash = await bcrypt.hash(temporaryPassword, BCRYPT_ROUNDS);
  target.mustChangePassword = true;
  target.passwordChangedAt = new Date();
  target.failedLoginCount = 0;
  target.lockedUntil = undefined;
  await target.save();

  await logActivity({
    actor,
    action: 'staff.reset_password',
    entity: 'staff',
    entityId: target._id,
    after: { id: String(target._id), mustChangePassword: true },
    req
  });

  return {
    staff: target.toJSON(),
    temporaryPassword
  };
}
