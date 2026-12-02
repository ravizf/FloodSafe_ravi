import { Incident } from '../models/Incident';
import { ResponseTeam } from '../models/ResponseTeam';

/** Recover expired standalone reservation leases without clearing committed assignments. */
export async function reconcileExpiredAssignments(now = new Date()): Promise<number> {
  const expired = await ResponseTeam.find({ reservationExpiresAt: { $lte: now }, currentAssignment: { $ne: null } }).select('_id currentAssignment').lean();
  let reconciled = 0;
  for (const team of expired) {
    const isCommitted = await Incident.exists({ _id: team.currentAssignment, assignedTeamId: team._id });
    if (isCommitted) {
      const result = await ResponseTeam.updateOne({ _id: team._id, currentAssignment: team.currentAssignment, reservationExpiresAt: { $lte: now } }, { $set: { reservationExpiresAt: null } });
      reconciled += result.modifiedCount;
    } else {
      const result = await ResponseTeam.updateOne({ _id: team._id, currentAssignment: team.currentAssignment, reservationExpiresAt: { $lte: now } }, { $set: { currentAssignment: null, reservationExpiresAt: null, availability: 'AVAILABLE' } });
      reconciled += result.modifiedCount;
    }
  }
  return reconciled;
}
