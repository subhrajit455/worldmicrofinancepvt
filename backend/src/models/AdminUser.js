import mongoose from 'mongoose';

const adminUserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },
    passwordHash: {
      type: String,
      required: true
    },
    role: {
      type: String,
      enum: ['superadmin', 'staff'],
      default: 'staff',
      required: true
    },
    isActive: {
      type: Boolean,
      default: true
    },
    mustChangePassword: {
      type: Boolean,
      default: false
    },
    passwordChangedAt: {
      type: Date
    },
    twoFactor: {
      enabled: {
        type: Boolean,
        default: false
      },
      secretEnc: {
        type: String
      },
      lastTotpStep: {
        type: Number
      }
    },
    failedLoginCount: {
      type: Number,
      default: 0
    },
    lockedUntil: {
      type: Date
    },
    lastLoginAt: {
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
        delete ret.passwordHash;
        delete ret.failedLoginCount;
        delete ret.lockedUntil;
        ret.twoFactor = {
          enabled: Boolean(ret.twoFactor?.enabled)
        };
        return ret;
      }
    }
  }
);

adminUserSchema.index({ role: 1, isActive: 1 });

export const AdminUser = mongoose.model('AdminUser', adminUserSchema);
