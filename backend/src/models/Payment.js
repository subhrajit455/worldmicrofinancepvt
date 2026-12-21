import mongoose from 'mongoose';

const breakdownItemSchema = new mongoose.Schema(
  {
    emiId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MonthlyEmi',
      required: true
    },
    month: {
      type: String,
      required: true,
      trim: true
    },
    dueDate: {
      type: String,
      required: true,
      trim: true
    },
    emi: {
      type: Number,
      required: true,
      min: 0
    },
    lateDays: {
      type: Number,
      required: true,
      min: 0
    },
    charges: {
      type: Number,
      required: true,
      min: 0
    },
    gst: {
      type: Number,
      required: true,
      min: 0
    },
    total: {
      type: Number,
      required: true,
      min: 0
    }
  },
  { _id: false }
);

const breakdownSchema = new mongoose.Schema(
  {
    emi: {
      type: Number,
      required: true,
      min: 0
    },
    lateDays: {
      type: Number,
      required: true,
      min: 0
    },
    charges: {
      type: Number,
      required: true,
      min: 0
    },
    gst: {
      type: Number,
      required: true,
      min: 0
    },
    total: {
      type: Number,
      required: true,
      min: 0
    },
    items: {
      type: [breakdownItemSchema],
      required: true,
      validate: {
        validator(items) {
          return Array.isArray(items) && items.length > 0;
        },
        message: 'Breakdown must contain at least one EMI line'
      }
    }
  },
  { _id: false }
);

const paymentSchema = new mongoose.Schema(
  {
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      required: true
    },
    loanNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    orderId: {
      type: String,
      required: true,
      trim: true,
      unique: true,
      index: true
    },
    paymentId: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
      index: true
    },
    emiIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: 'MonthlyEmi',
      required: true
    },
    breakdown: {
      type: breakdownSchema,
      required: true
    },
    currency: {
      type: String,
      required: true,
      default: 'INR',
      trim: true
    },
    status: {
      type: String,
      enum: ['created', 'paid', 'expired'],
      required: true,
      default: 'created',
      index: true
    },
    method: {
      type: String,
      trim: true
    },
    lastFailureReason: {
      type: String,
      trim: true
    },
    lastFailureCode: {
      type: String,
      trim: true
    },
    reviewFlag: {
      type: String,
      enum: ['amount_mismatch', 'emi_already_paid'],
      trim: true
    },
    reviewResolved: {
      by: { type: mongoose.Schema.Types.ObjectId, ref: 'AdminUser' },
      at: { type: Date },
      note: { type: String, trim: true }
    },
    receiptNo: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
      index: true
    },
    receiptEmail: {
      status: { type: String, enum: ['sent', 'failed', 'skipped'], trim: true },
      at: { type: Date },
      errorCode: { type: String, trim: true }
    },
    paidAt: {
      type: Date
    },
    webhookEventIds: {
      type: [String],
      default: []
    },
    rawEvent: {
      type: mongoose.Schema.Types.Mixed
    }
  },
  {
    timestamps: true
  }
);

paymentSchema.index({ customerId: 1, status: 1 });
paymentSchema.index(
  { customerId: 1 },
  { unique: true, partialFilterExpression: { status: 'created' } }
);
paymentSchema.index({ status: 1, paidAt: -1 });
paymentSchema.index({ loanNumber: 1 });
paymentSchema.index({ reviewFlag: 1, 'reviewResolved.at': 1 }, { sparse: true });
paymentSchema.index({ createdAt: -1 });

export const Payment = mongoose.model('Payment', paymentSchema);
