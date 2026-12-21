import mongoose from 'mongoose';

const activityLogSchema = new mongoose.Schema(
  {
    actor: {
      type: {
        id: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'AdminUser'
        },
        name: {
          type: String,
          trim: true
        },
        role: {
          type: String,
          trim: true
        }
      },
      default: null
    },
    action: {
      type: String,
      required: true,
      trim: true
    },
    entity: {
      type: String,
      required: true,
      enum: ['customer', 'emi', 'charge_settings', 'staff', 'auth', 'payment', 'report']
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId
    },
    before: {
      type: mongoose.Schema.Types.Mixed
    },
    after: {
      type: mongoose.Schema.Types.Mixed
    },
    reason: {
      type: String,
      trim: true
    },
    ip: {
      type: String
    },
    userAgent: {
      type: String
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

activityLogSchema.index({ createdAt: -1 });
activityLogSchema.index({ entity: 1, entityId: 1 });
activityLogSchema.index({ 'actor.id': 1, createdAt: -1 });
activityLogSchema.index({ action: 1 });

export const ActivityLog = mongoose.model('ActivityLog', activityLogSchema);
