import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
export const INCIDENT_STATUSES = ['REPORTED', 'OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];
export type IncidentSeverity = 'MINOR' | 'MODERATE' | 'SEVERE' | 'EXTREME';
export interface IncidentFields {
  incidentId: string;
  incidentType: string;
  location: string;
  coordinates: { latitude: number; longitude: number };
  description: string;
  severity: IncidentSeverity;
  assignedTeamId: Types.ObjectId | null;
  status: IncidentStatus;
  reporterId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
const point = new Schema({ latitude: { type: Number, required: true, min: -90, max: 90 }, longitude: { type: Number, required: true, min: -180, max: 180 } }, { _id: false, strict: 'throw' });
const schema = new Schema<IncidentFields>({
  incidentId: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 64 },
  incidentType: { type: String, required: true, trim: true, maxlength: 80 }, location: { type: String, required: true, trim: true, maxlength: 240 }, coordinates: { type: point, required: true },
  description: { type: String, required: true, trim: true, maxlength: 10000 }, severity: { type: String, enum: ['MINOR', 'MODERATE', 'SEVERE', 'EXTREME'], required: true, index: true },
  assignedTeamId: { type: Schema.Types.ObjectId, ref: 'ResponseTeam', default: null, index: true }, status: { type: String, enum: INCIDENT_STATUSES, default: 'OPEN', index: true, required: true }, reporterId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
}, { timestamps: true, strict: 'throw', toJSON: { transform: (_doc, ret) => { delete (ret as any).__v; return ret; } } });
schema.index({ status: 1, createdAt: -1 }); schema.index({ severity: 1, createdAt: -1 });
export type IncidentDocument = HydratedDocument<IncidentFields>;
export const Incident = model<IncidentFields>('Incident', schema);
