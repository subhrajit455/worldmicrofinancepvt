import mongoose from 'mongoose';

const chargeSettingsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: 'default',
      unique: true,
      required: true
    },
    mode: {
      type: String,
      enum: ['per_day', 'fixed'],
      default: 'per_day',
      required: true
    },
    amount: {
      type: Number,
      default: 0,
      required: true
    },
    graceDays: {
      type: Number,
      default: 0,
      required: true
    },
    maxCap: {
      type: Number,
      default: 0,
      required: true
    },
    gstPercent: {
      type: Number,
      default: 0,
      required: true
    },
    updatedBy: {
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
        return ret;
      }
    }
  }
);

export const ChargeSettings = mongoose.model('ChargeSettings', chargeSettingsSchema);
