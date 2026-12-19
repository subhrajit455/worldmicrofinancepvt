import { env } from '../../config/env.js';
import * as authService from '../../services/authService.js';
import { AppError } from '../../utils/appError.js';

const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000;
const PENDING_MAX_AGE_MS = 5 * 60 * 1000;

function getSessionCookieOptions() {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/admin',
    maxAge: SESSION_MAX_AGE_MS
  };
}

function getPendingCookieOptions() {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/admin/auth',
    maxAge: PENDING_MAX_AGE_MS
  };
}

export async function login(req, res) {
  const result = await authService.login({
    email: req.body.email,
    password: req.body.password,
    req
  });

  if (result.twoFactorRequired) {
    res.cookie('admin_pending', result.pendingToken, getPendingCookieOptions());
    res.status(200).json({
      success: true,
      data: { twoFactorRequired: true }
    });
    return;
  }

  res.cookie('admin_session', result.token, getSessionCookieOptions());
  res.status(200).json({
    success: true,
    data: {
      user: result.user,
      mustChangePassword: result.mustChangePassword
    }
  });
}

export async function verifyTwoFactor(req, res) {
  const pendingToken = req.cookies?.admin_pending;
  if (!pendingToken) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Two-factor session expired');
  }

  const result = await authService.verifyTwoFactorLogin({
    pendingToken,
    code: req.body.code,
    req
  });

  res.clearCookie('admin_pending', {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/admin/auth'
  });
  res.cookie('admin_session', result.token, getSessionCookieOptions());
  res.status(200).json({
    success: true,
    data: {
      user: result.user,
      mustChangePassword: result.mustChangePassword
    }
  });
}

export async function logout(req, res) {
  await authService.logout({ admin: req.admin, req });

  res.clearCookie('admin_session', {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/admin'
  });
  res.clearCookie('admin_pending', {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/admin/auth'
  });

  res.status(200).json({
    success: true,
    data: { loggedOut: true }
  });
}

export async function getMe(req, res) {
  const data = authService.getMe(req.admin);
  res.status(200).json({ success: true, data });
}

export async function changePassword(req, res) {
  const result = await authService.changePassword({
    userId: req.admin._id,
    currentPassword: req.body.currentPassword,
    newPassword: req.body.newPassword,
    req
  });

  res.cookie('admin_session', result.token, getSessionCookieOptions());
  res.status(200).json({
    success: true,
    data: {
      user: result.user,
      mustChangePassword: result.mustChangePassword
    }
  });
}

export async function setupTwoFactor(req, res) {
  const data = await authService.setupTwoFactor({ userId: req.admin._id });
  res.status(200).json({ success: true, data });
}

export async function enableTwoFactor(req, res) {
  const data = await authService.enableTwoFactor({
    userId: req.admin._id,
    code: req.body.code,
    req
  });
  res.status(200).json({ success: true, data });
}

export async function disableTwoFactor(req, res) {
  const data = await authService.disableTwoFactor({
    userId: req.admin._id,
    password: req.body.password,
    code: req.body.code,
    req
  });
  res.status(200).json({ success: true, data });
}
