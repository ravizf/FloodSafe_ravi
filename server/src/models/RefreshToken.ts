import { Schema, model, type Types } from 'mongoose';

export interface RefreshTokenAttrs {
  tokenHash: string;
  familyId: string;
  userId: Types.ObjectId;
  expiresAt: Date;
  revokedAt?: Date | null;
  replacedByTokenHash?: string | null;
  lastUsedAt?: Date | null;
  createdByIp?: string | null;
  userAgent?: string | null;
  createdAt?: Date;
}

/**
 * Refresh tokens are opaque random strings. Only their SHA-256 hash is stored,
 * so a database read cannot be replayed as a session. Rows are retained after
 * revocation until manual cleanup so reuse of a rotated token can be detected.
 */
const refreshTokenSchema = new Schema<RefreshTokenAttrs>(
  {
    tokenHash: { type: String, required: true },
    familyId: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    replacedByTokenHash: { type: String, default: null },
    lastUsedAt: { type: Date, default: null },
    createdByIp: { type: String, default: null, maxlength: 64 },
    userAgent: { type: String, default: null, maxlength: 220 },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

refreshTokenSchema.index({ tokenHash: 1 }, { unique: true });
refreshTokenSchema.index({ familyId: 1 });
refreshTokenSchema.index({ userId: 1, revokedAt: 1 });
refreshTokenSchema.index({ expiresAt: 1 });

export const RefreshToken = model<RefreshTokenAttrs>('RefreshToken', refreshTokenSchema);
