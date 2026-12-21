import mongoose from 'mongoose';
import { formatUtcDate } from '../utils/dates.js';

const customerSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },
    phone: {
      type: String,
      required: true,
      trim: true
    },
    email: {
      type: String,
      lowercase: true,
      trim: true
    },
    loanNumber: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true
    },
    loanStartDate: {
      type: Date,
      required: true
    },
    durationMonths: {
      type: Number,
      required: true
    },
    emiAmount: {
      type: Number,
      required: true
    },
    emiDueDay: {
      type: Number,
      required: true
    },
    isActive: {
      type: Boolean,
      default: true
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AdminUser'
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        if (ret.loanStartDate instanceof Date) {
          ret.loanStartDate = formatUtcDate(ret.loanStartDate);
        }
        return ret;
      }
    }
  }
);

customerSchema.index({ phone: 1 });
customerSchema.index({ name: 'text' });
customerSchema.index({ createdAt: -1 });
customerSchema.index({ isActive: 1, createdAt: -1 });

export const Customer = mongoose.model('Customer', customerSchema);
