import { Schema, model, type HydratedDocument } from 'mongoose';

import { APP_ROLES, type AppRole } from '../auth/permissions';

export type AccountStatus = 'ACTIVE' | 'SUSPENDED';

export interface UserAttrs {
  name: string;
  email: string;
  passwordHash: string;
  role: AppRole;
  status: AccountStatus;
  legacyUserId?: string | null;
  lastLoginAt?: Date | null;
  failedLoginAttempts: number;
  lockoutUntil?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export type UserDocument = HydratedDocument<UserAttrs>;

const userSchema = new Schema<UserAttrs>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    // Excluded from queries by default; login must explicitly select it.
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: APP_ROLES, required: true, default: 'REGISTERED_CITIZEN' },
    status: { type: String, enum: ['ACTIVE', 'SUSPENDED'], required: true, default: 'ACTIVE' },
    legacyUserId: { type: String, default: null, trim: true },
    lastLoginAt: { type: Date, default: null },
    failedLoginAttempts: { type: Number, default: 0, min: 0 },
    lockoutUntil: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_document, returned: Record<string, unknown>) {
        delete returned.passwordHash;
        delete returned.__v;
        return returned;
      },
    },
  },
);

userSchema.index({ email: 1 }, { unique: true });
// Partial (not sparse) so the many unlinked accounts, which store null, do not
// collide on the unique index. Only real legacy identifiers are constrained.
userSchema.index(
  { legacyUserId: 1 },
  { unique: true, partialFilterExpression: { legacyUserId: { $type: 'string' } } },
);
userSchema.index({ role: 1, status: 1 });
userSchema.index({ createdAt: -1 });

export const User = model<UserAttrs>('User', userSchema);
