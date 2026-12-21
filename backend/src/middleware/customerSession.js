import { Customer } from '../models/Customer.js';
import { AppError } from '../utils/appError.js';
import { verifyPaySession } from '../services/payJwt.js';

const SESSION_EXPIRED_MESSAGE = 'Session expired. Please start again.';

export async function customerSession(req, _res, next) {
  const token = req.cookies?.pay_session;
  if (!token) {
    next(new AppError(401, 'SESSION_EXPIRED', SESSION_EXPIRED_MESSAGE));
    return;
  }

  let payload;
  try {
    payload = verifyPaySession(token);
  } catch {
    next(new AppError(401, 'SESSION_EXPIRED', SESSION_EXPIRED_MESSAGE));
    return;
  }

  const customer = await Customer.findOne({
    _id: payload.sub,
    isActive: true,
    loanNumber: payload.loanNumber
  }).lean();

  if (!customer) {
    next(new AppError(401, 'SESSION_EXPIRED', SESSION_EXPIRED_MESSAGE));
    return;
  }

  req.payCustomer = customer;
  next();
}

export { SESSION_EXPIRED_MESSAGE };
