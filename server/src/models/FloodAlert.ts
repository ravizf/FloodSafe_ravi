import { Schema, model, type Types } from 'mongoose';

export const ALERT_SEVERITIES = ['LOW', 'MODERATE', 'HIGH', 'CRITICAL'] as const;
export type AlertSeverity = (typeof ALERT_SEVERITIES)[number];
export const ALERT_STATUSES = ['DRAFT', 'ACTIVE', 'RESOLVED', 'EXPIRED', 'CANCELLED'] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];
export interface FloodAlertFields {
  title: string;
  description: string;
  severity: AlertSeverity;
  affectedArea: string;
  affectedCoordinates: { latitude: number; longitude: number };
  relatedStationId: string | null;
  status: AlertStatus;
  issuedBy: Types.ObjectId;
  issuedAt: Date;
  expiresAt: Date | null;
}
const coordinates = new Schema({ latitude: { type: Number, required: true, min: -90, max: 90 }, longitude: { type: Number, required: true, min: -180, max: 180 } }, { _id: false, strict: 'throw' });
const schema = new Schema<FloodAlertFields>({
  title: { type: String, required: true, trim: true, minlength: 3, maxlength: 180 },
  description: { type: String, required: true, trim: true, minlength: 1, maxlength: 10000 },
  severity: { type: String, enum: ALERT_SEVERITIES, required: true, index: true },
  affectedArea: { type: String, required: true, trim: true, maxlength: 240 },
  affectedCoordinates: { type: coordinates, required: true },
  relatedStationId: { type: String, default: null, trim: true, maxlength: 100, index: true },
  status: { type: String, enum: ALERT_STATUSES, default: 'ACTIVE', required: true, index: true },
  issuedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  issuedAt: { type: Date, default: Date.now, required: true },
  expiresAt: { type: Date, default: null },
}, { timestamps: true, strict: 'throw', toJSON: { transform: (_doc, ret) => { delete (ret as any).__v; return ret; } } });
schema.index({ status: 1, issuedAt: -1 }); schema.index({ expiresAt: 1 }); schema.index({ severity: 1, status: 1 });
export const FloodAlert = model<FloodAlertFields>('FloodAlert', schema);
