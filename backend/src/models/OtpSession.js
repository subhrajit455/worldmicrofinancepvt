import mongoose from 'mongoose';

const otpSessionSchema = new mongoose.Schema(
  {
    loanNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      required: true
    },
    otpHash: {
      type: String,
      required: true
    },
    expiresAt: {
      type: Date,
      required: true
    },
    attempts: {
      type: Number,
      default: 0,
      required: true
    },
    resendCount: {
      type: Number,
      default: 0,
      required: true
    },
    lastSentAt: {
      type: Date
    },
    verifiedAt: {
      type: Date
    }
  },
  {
    timestamps: true
  }
);

otpSessionSchema.index({ loanNumber: 1 });
otpSessionSchema.index({ loanNumber: 1, createdAt: -1 });
otpSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });

export const OtpSession = mongoose.model('OtpSession', otpSessionSchema);
