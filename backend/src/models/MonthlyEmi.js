import mongoose from 'mongoose';
import { formatUtcDate } from '../utils/dates.js';

const adjustmentSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['add', 'waive', 'waive_all'],
      required: true
    },
    amount: {
      type: Number,
      min: 1,
      max: 100_000_000,
      validate: {
        validator(value) {
          return value === undefined || (Number.isInteger(value) && value > 0);
        },
        message: 'Adjustment amount must be integer paise greater than 0'
      }
    },
    reason: {
      type: String,
      required: true,
      trim: true
    },
    by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AdminUser'
    },
    at: {
      type: Date
    }
  },
  { _id: false }
);

const monthlyEmiSchema = new mongoose.Schema(
  {
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      required: true
    },
    loanNumber: {
      type: String,
      required: true,
      uppercase: true,
      trim: true
    },
    month: {
      type: String,
      required: true,
      trim: true
    },
    dueDate: {
      type: Date,
      required: true
    },
    amount: {
      type: Number,
      required: true
    },
    status: {
      type: String,
      enum: ['pending', 'failed', 'paid'],
      default: 'pending',
      required: true
    },
    paidAt: {
      type: Date
    },
    paidVia: {
      type: String,
      enum: ['razorpay', 'manual']
    },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment'
    },
    adjustment: {
      type: adjustmentSchema,
      default: undefined
    },
    statusUpdatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AdminUser'
    },
    statusUpdatedAt: {
      type: Date
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        if (ret.dueDate instanceof Date) {
          ret.dueDate = formatUtcDate(ret.dueDate);
        }
        return ret;
      }
    }
  }
);

monthlyEmiSchema.index({ customerId: 1, month: 1 }, { unique: true });
monthlyEmiSchema.index({ month: 1, status: 1 });
monthlyEmiSchema.index({ status: 1, dueDate: 1, loanNumber: 1 });
monthlyEmiSchema.index({ month: 1, status: 1, dueDate: 1, loanNumber: 1 });
monthlyEmiSchema.index({ loanNumber: 1 });
monthlyEmiSchema.index({ customerId: 1, status: 1 });

export const MonthlyEmi = mongoose.model('MonthlyEmi', monthlyEmiSchema);
