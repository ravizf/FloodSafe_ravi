import { Schema, model, type Types } from 'mongoose';
export const TEAM_AVAILABILITY = ['AVAILABLE', 'BUSY', 'OFFLINE'] as const;
export type TeamAvailability = (typeof TEAM_AVAILABILITY)[number];
export interface ResponseTeamFields {
  teamId: string;
  name: string;
  members: string[];
  assignedRegion: string;
  availability: TeamAvailability;
  currentAssignment: Types.ObjectId | null;
  reservationExpiresAt: Date | null;
}
const schema = new Schema<ResponseTeamFields>({
  teamId: { type: String, required: true, unique: true, trim: true, uppercase: true, maxlength: 64 }, name: { type: String, required: true, trim: true, minlength: 2, maxlength: 160 },
  members: { type: [{ type: String, trim: true, minlength: 1, maxlength: 160 }], default: [], validate: { validator: (members: string[]) => members.length <= 100 && new Set(members.map(x => x.toLowerCase())).size === members.length, message: 'Members must be unique and not exceed 100.' } },
  assignedRegion: { type: String, required: true, trim: true, maxlength: 240 }, availability: { type: String, enum: TEAM_AVAILABILITY, default: 'AVAILABLE', required: true, index: true }, currentAssignment: { type: Schema.Types.ObjectId, ref: 'Incident', default: null, index: true }, reservationExpiresAt: { type: Date, default: null, index: true },
}, { timestamps: true, strict: 'throw', toJSON: { transform: (_doc, ret) => { delete (ret as any).__v; return ret; } } });
schema.index({ availability: 1, assignedRegion: 1 });
export const ResponseTeam = model<ResponseTeamFields>('ResponseTeam', schema);
