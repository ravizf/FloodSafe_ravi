import { Router, type RequestHandler } from 'express';
import mongoose, { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { FloodAlert, type AlertStatus } from '../models/FloodAlert';
import { Incident, INCIDENT_STATUSES } from '../models/Incident';
import { ResponseTeam } from '../models/ResponseTeam';
import { authenticate, authenticateToken } from '../middleware/authenticate';
import { authorize } from '../middleware/authorize';
import { validateBody, validateQuery } from '../middleware/validate';
import { auditContextFromRequest, recordAudit } from '../services/audit.service';
import { AppError, BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../utils/errors';
import * as s from '../schemas/operations.schema';
import { requireAuthContext } from '../auth/context';
import { env } from '../config/env';
import { reconcileExpiredAssignments } from '../services/assignment-recovery.service';
import { publishOperationalEvent } from '../realtime/events';

const router = Router();
const wrap = (fn: (req: any, res: any) => Promise<void>): RequestHandler => (req, res, next) => { void fn(req, res).catch(next); };
const id = (value: string) => { if (!isValidObjectId(value)) throw new NotFoundError('Resource not found.'); return value; };
const queryFilter = (q: s.ListQuery) => { const f: Record<string, unknown> = {}; if (q.status) f.status = q.status; if (q.severity) f.severity = q.severity; if (q.assignedTeamId) f.assignedTeamId = q.assignedTeamId; if (q.from || q.to) f.createdAt = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) }; return f; };
const pageResult = async (model: any, filter: any, q: s.ListQuery) => { const total = await model.countDocuments(filter); const sortField = ['createdAt','updatedAt','issuedAt'].includes(q.sort) ? q.sort : 'createdAt'; const items = await model.find(filter).sort({ [sortField]: q.order === 'asc' ? 1 : -1, _id: 1 }).skip((q.page-1)*q.limit).limit(q.limit).lean(); return { items, page: q.page, limit: q.limit, total, pages: Math.ceil(total/q.limit) }; };
const audit = async (req: any, action: any, type: string, resource: any, metadata?: any) => { const { user } = requireAuthContext(req); await recordAudit({ action, outcome: 'SUCCESS', actorId: user._id, actorEmail: user.email, resourceType: type, resourceId: String(resource._id), request: auditContextFromRequest(req), metadata }); };
const activeStatus = async () => { await FloodAlert.updateMany({ status: 'ACTIVE', expiresAt: { $lte: new Date(), $ne: null } }, { $set: { status: 'EXPIRED' } }); };
const optionalAuth: RequestHandler = async (req, _res, next) => { try { const header=req.header('authorization'); if (!header) return next(); if(!header.toLowerCase().startsWith('bearer ')) throw new ForbiddenError('Invalid authorization header.'); const token=header.slice(7).trim(); if(!token) throw new ForbiddenError('Invalid authorization header.'); req.auth=await authenticateToken(token); next(); } catch(error){ next(error); } };
async function verifyStation(stationId: string): Promise<void> {
  if (!/^\d{1,19}$/.test(stationId)) throw new BadRequestError('Station reference must be a numeric FastAPI station id.');
  const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(`${env.FASTAPI_BASE_URL.replace(/\/$/, '')}/api/stations/${encodeURIComponent(stationId)}`, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (response.status === 404) throw new NotFoundError('Referenced station does not exist.');
    if (!response.ok) throw new AppError(503, 'STATION_LOOKUP_UNAVAILABLE', 'Station verification service is unavailable.');
    const station: unknown = await response.json();
    if (typeof station !== 'object' || station === null || !('id' in station) || String(station.id) !== stationId) throw new AppError(503, 'STATION_LOOKUP_INVALID_RESPONSE', 'Station verification service returned an invalid response.');
  } catch (error) { if (error instanceof AppError) throw error; throw new AppError(503, 'STATION_LOOKUP_UNAVAILABLE', 'Station verification service is unavailable.'); }
  finally { clearTimeout(timer); }
}

// Alerts: public reads expose only currently active, unexpired alerts. Managers can query lifecycle history.
const publicAlert = (doc: any) => ({ _id:doc._id,title:doc.title,description:doc.description,severity:doc.severity,affectedArea:doc.affectedArea,affectedCoordinates:doc.affectedCoordinates,status:doc.status,issuedAt:doc.issuedAt,expiresAt:doc.expiresAt });
router.get('/alerts', optionalAuth, validateQuery(s.listQuery), wrap(async (req,res) => { await activeStatus(); const q=req.validatedQuery as s.ListQuery; const manager = req.auth && ['ADMINISTRATOR','EMERGENCY_AUTHORITY'].includes(req.auth.user.role); const f:any = manager ? queryFilter(q) : { status:'ACTIVE', $or:[{expiresAt:null},{expiresAt:{$gt:new Date()}}] }; const result=await pageResult(FloodAlert,f,q); if(!manager) result.items=result.items.map(publicAlert); res.json(result); }));
router.get('/alerts/:id', optionalAuth, wrap(async(req,res)=>{ await activeStatus(); const doc=await FloodAlert.findById(id(req.params.id)).lean(); if(!doc) throw new NotFoundError('Alert not found.'); const manager=req.auth&&['ADMINISTRATOR','EMERGENCY_AUTHORITY'].includes(req.auth.user.role); if(!manager&&(doc.status!=='ACTIVE'||(doc.expiresAt&&doc.expiresAt<=new Date()))) throw new NotFoundError('Alert not found.'); res.json({item:manager?doc:publicAlert(doc)}); }));
router.post('/alerts', authenticate, authorize('alert:manage'), validateBody(s.alertCreate), wrap(async(req,res)=>{ const {user}=requireAuthContext(req); if(req.body.relatedStationId) await verifyStation(req.body.relatedStationId); const doc=await FloodAlert.create({...req.body,issuedBy:user._id}); await audit(req,'ALERT_CREATED','FloodAlert',doc); publishOperationalEvent({resource:'FloodAlert',resourceId:String(doc._id),action:'CREATED'}); res.status(201).json({item:doc.toJSON()}); }));
router.patch('/alerts/:id', authenticate, authorize('alert:manage'), validateBody(s.alertUpdate), wrap(async(req,res)=>{ const doc=await FloodAlert.findById(id(req.params.id)); if(!doc) throw new NotFoundError('Alert not found.'); if(doc.status!=='DRAFT'&&('issuedAt' in req.body||'issuedBy' in req.body)) throw new ConflictError('Issued alert provenance cannot be changed.'); Object.assign(doc,req.body); await doc.save(); await audit(req,'ALERT_UPDATED','FloodAlert',doc); publishOperationalEvent({resource:'FloodAlert',resourceId:String(doc._id),action:'UPDATED'}); res.json({item:doc.toJSON()}); }));
router.patch('/alerts/:id/status', authenticate, authorize('alert:manage'), validateBody(s.alertStatus), wrap(async(req,res)=>{ const statusValue = s.alertStatus.parse(req.body).status; const doc=await FloodAlert.findById(id(req.params.id)); if(!doc) throw new NotFoundError('Alert not found.'); const allowed: Record<AlertStatus, readonly AlertStatus[]> = { DRAFT:['ACTIVE','CANCELLED'], ACTIVE:['RESOLVED','EXPIRED','CANCELLED'], RESOLVED:[], EXPIRED:[], CANCELLED:[] }; if(!allowed[doc.status].includes(statusValue)) throw new ConflictError('Invalid alert status transition.'); doc.status=statusValue; await doc.save(); await audit(req,'ALERT_STATUS_CHANGED','FloodAlert',doc,{status:doc.status}); publishOperationalEvent({resource:'FloodAlert',resourceId:String(doc._id),action:'STATUS_CHANGED'}); res.json({item:doc.toJSON()}); }));

// Incidents: reporters may create and read their own record; operational roles manage all records.
router.get('/incidents', authenticate, validateQuery(s.listQuery), wrap(async(req,res)=>{ const q=req.validatedQuery as s.ListQuery; const {user}=requireAuthContext(req); const f=queryFilter(q); if(user.role==='REGISTERED_CITIZEN') f.reporterId=user._id; if(user.role==='FIELD_RESPONDER') { const teams=await ResponseTeam.find({members:user.name}).distinct('_id'); f.$or=[{reporterId:user._id},{assignedTeamId:{$in:teams}}]; } const result=await pageResult(Incident,f,q); if(user.role==='REGISTERED_CITIZEN') result.items=result.items.map((doc:Record<string,unknown>)=>{const {assignedTeamId:_assignment,...item}=doc;return item}); res.json(result); }));
router.get('/incidents/:id', authenticate, wrap(async(req,res)=>{ const {user}=requireAuthContext(req); const doc=await Incident.findById(id(req.params.id)).lean(); if(!doc) throw new NotFoundError('Incident not found.'); if(user.role==='REGISTERED_CITIZEN'&&String(doc.reporterId)!==String(user._id)) throw new NotFoundError('Incident not found.'); if(user.role==='FIELD_RESPONDER'&&String(doc.reporterId)!==String(user._id)){ const ok=await ResponseTeam.exists({_id:doc.assignedTeamId,members:user.name}); if(!ok) throw new NotFoundError('Incident not found.'); } if(user.role==='REGISTERED_CITIZEN') { const {assignedTeamId: _assignment, ...publicItem}=doc; res.json({item:publicItem}); return; } res.json({item:doc}); }));
router.post('/incidents', authenticate, validateBody(s.incidentCreate), wrap(async(req,res)=>{ const {user}=requireAuthContext(req); if(!['ADMINISTRATOR','EMERGENCY_AUTHORITY','FIELD_RESPONDER','REGISTERED_CITIZEN'].includes(user.role)) throw new ForbiddenError(); const doc=await Incident.create({...req.body,reporterId:user._id}); await audit(req,'INCIDENT_CREATED','Incident',doc); publishOperationalEvent({resource:'Incident',resourceId:String(doc._id),action:'CREATED'}); res.status(201).json({item:doc.toJSON()}); }));
router.patch('/incidents/:id', authenticate, authorize('incident:manage'), validateBody(s.incidentUpdate), wrap(async(req,res)=>{ const {user}=requireAuthContext(req); const doc=await Incident.findById(id(req.params.id)); if(!doc) throw new NotFoundError('Incident not found.'); if(user.role==='REGISTERED_CITIZEN'&&String(doc.reporterId)!==String(user._id)) throw new NotFoundError('Incident not found.'); if(user.role==='FIELD_RESPONDER'&&Object.keys(req.body).some((key)=>!['description','location','coordinates'].includes(key))) throw new ForbiddenError('Field responders may update incident observations only.'); Object.assign(doc,req.body); await doc.save(); await audit(req,'INCIDENT_UPDATED','Incident',doc); publishOperationalEvent({resource:'Incident',resourceId:String(doc._id),action:'UPDATED'}); res.json({item:doc.toJSON()}); }));
router.patch('/incidents/:id/assign', authenticate, authorize('team:manage'), validateBody(s.assignment), wrap(async(req,res)=>{
  await reconcileExpiredAssignments();
  const incidentId=id(req.params.id); const teamId=req.body.teamId ? id(req.body.teamId) : null;
  const current=await Incident.findById(incidentId); if(!current) throw new NotFoundError('Incident not found.');
  if(teamId&&!await ResponseTeam.exists({_id:teamId})) throw new NotFoundError('Team not found.');
  if(teamId && String(current.assignedTeamId)===teamId){ const team=await ResponseTeam.findOne({_id:teamId,currentAssignment:incidentId}); if(team){res.json({item:current.toJSON()});return;} }
  const session=await mongoose.startSession(); let updatedIncident: InstanceType<typeof Incident> | null=null;
  try {
    const hello = await mongoose.connection.db?.admin().command({ hello: 1 });
    const transactionsSupported = Boolean(hello && (hello.setName || hello.msg === 'isdbgrid'));
    const claim = async (sessionArg?: mongoose.ClientSession) => {
      if(teamId){ const team=await ResponseTeam.findOneAndUpdate({_id:teamId,availability:'AVAILABLE',currentAssignment:null},{$set:{availability:'BUSY',currentAssignment:incidentId}},{returnDocument:'after',session:sessionArg}); if(!team) throw new ConflictError('Team is unavailable or already assigned.'); }
      updatedIncident=await Incident.findOneAndUpdate({_id:incidentId,assignedTeamId:null},{$set:{assignedTeamId:teamId}},{returnDocument:'after',session:sessionArg});
      if(!updatedIncident) throw new ConflictError('Incident already has an active team assignment.');
    };
    if (transactionsSupported) await session.withTransaction(() => claim(session));
    else {
      if(teamId){ const lease=new Date(Date.now()+120_000); const team=await ResponseTeam.findOneAndUpdate({_id:teamId,availability:'AVAILABLE',currentAssignment:null},{$set:{availability:'BUSY',currentAssignment:incidentId,reservationExpiresAt:lease}},{returnDocument:'after'}); if(!team) throw new ConflictError('Team is unavailable or already assigned.'); }
      updatedIncident=await Incident.findOneAndUpdate({_id:incidentId,assignedTeamId:null},{$set:{assignedTeamId:teamId}},{returnDocument:'after'});
      if(!updatedIncident){ if(teamId) await ResponseTeam.updateOne({_id:teamId,currentAssignment:incidentId},{$set:{availability:'AVAILABLE',currentAssignment:null,reservationExpiresAt:null}}); throw new ConflictError('Incident already has an active team assignment.'); }
      if(teamId) await ResponseTeam.updateOne({_id:teamId,currentAssignment:incidentId},{$set:{reservationExpiresAt:null}});
    }
  } catch(error) {
    throw error;
  } finally { await session.endSession(); }
  if(!updatedIncident) throw new ConflictError('Assignment was not completed.');
  const {user}=requireAuthContext(req); await recordAudit({action:'INCIDENT_ASSIGNED',outcome:'SUCCESS',actorId:user._id,actorEmail:user.email,resourceType:'Incident',resourceId:String(updatedIncident._id),request:auditContextFromRequest(req),metadata:{teamId}}); publishOperationalEvent({resource:'Incident',resourceId:String(updatedIncident._id),action:'ASSIGNED'}); if(teamId) publishOperationalEvent({resource:'ResponseTeam',resourceId:teamId,action:'AVAILABILITY_CHANGED'});
  res.json({item:updatedIncident.toJSON()});
}));
router.patch('/incidents/:id/status', authenticate, authorize('incident:manage'), validateBody(s.incidentStatus), wrap(async(req,res)=>{ const statusValue: (typeof INCIDENT_STATUSES)[number] = s.incidentStatus.parse(req.body).status; const doc=await Incident.findById(id(req.params.id)); if(!doc) throw new NotFoundError('Incident not found.'); type IncidentStatus = (typeof INCIDENT_STATUSES)[number]; const allowed: Record<IncidentStatus, readonly IncidentStatus[]> = { OPEN:['IN_PROGRESS','CLOSED'], REPORTED:['OPEN','IN_PROGRESS','CLOSED'], IN_PROGRESS:['RESOLVED'], RESOLVED:['CLOSED'], CLOSED:[] }; if(!allowed[doc.status].includes(statusValue)) throw new ConflictError('Invalid incident status transition.'); doc.status=statusValue; await doc.save(); let releasedTeamId: string | null=null; if(['RESOLVED','CLOSED'].includes(doc.status)&&doc.assignedTeamId){releasedTeamId=String(doc.assignedTeamId);await ResponseTeam.updateOne({_id:doc.assignedTeamId,currentAssignment:doc._id},{$set:{currentAssignment:null,availability:'AVAILABLE'}});doc.assignedTeamId=null;await doc.save();} await audit(req,'INCIDENT_STATUS_CHANGED','Incident',doc,{status:doc.status}); publishOperationalEvent({resource:'Incident',resourceId:String(doc._id),action:'STATUS_CHANGED'}); if(releasedTeamId) publishOperationalEvent({resource:'ResponseTeam',resourceId:releasedTeamId,action:'AVAILABILITY_CHANGED'}); res.json({item:doc.toJSON()}); }));

const publicTeam = (doc:any) => ({_id:doc._id,teamId:doc.teamId,name:doc.name,assignedRegion:doc.assignedRegion,availability:doc.availability});
router.get('/teams', validateQuery(s.listQuery), wrap(async(req,res)=>{ const q=req.validatedQuery as s.ListQuery; const f:any={}; if(q.status) f.availability=q.status; if(q.region) f.assignedRegion=q.region; const result=await pageResult(ResponseTeam,f,q); result.items=result.items.map(publicTeam); res.json(result); }));
router.get('/teams/:id', wrap(async(req,res)=>{ const doc=await ResponseTeam.findById(id(req.params.id)).lean(); if(!doc) throw new NotFoundError('Team not found.'); res.json({item:publicTeam(doc)}); }));
router.post('/teams', authenticate, authorize('team:manage'), validateBody(s.teamCreate), wrap(async(req,res)=>{ const doc=await ResponseTeam.create(req.body); await audit(req,'TEAM_CREATED','ResponseTeam',doc); publishOperationalEvent({resource:'ResponseTeam',resourceId:String(doc._id),action:'CREATED'}); res.status(201).json({item:doc.toJSON()}); }));
router.patch('/teams/:id', authenticate, authorize('team:manage'), validateBody(s.teamUpdate), wrap(async(req,res)=>{ const doc=await ResponseTeam.findById(id(req.params.id)); if(!doc) throw new NotFoundError('Team not found.'); if(doc.currentAssignment&&req.body.availability&&req.body.availability!=='BUSY') throw new ConflictError('Assigned team availability is controlled by its incident.'); Object.assign(doc,req.body); await doc.save(); await audit(req,'TEAM_UPDATED','ResponseTeam',doc); publishOperationalEvent({resource:'ResponseTeam',resourceId:String(doc._id),action:'UPDATED'}); res.json({item:doc.toJSON()}); }));
router.patch('/teams/:id/availability', authenticate, authorize('team:manage'), validateBody(s.availability), wrap(async(req,res)=>{ const doc=await ResponseTeam.findById(id(req.params.id)); if(!doc) throw new NotFoundError('Team not found.'); if(doc.currentAssignment&&req.body.availability!=='BUSY') throw new ConflictError('Assigned team cannot be marked available or offline.'); doc.availability=req.body.availability; await doc.save(); await audit(req,'TEAM_AVAILABILITY_CHANGED','ResponseTeam',doc,{availability:doc.availability}); publishOperationalEvent({resource:'ResponseTeam',resourceId:String(doc._id),action:'AVAILABILITY_CHANGED'}); res.json({item:doc.toJSON()}); }));
export const createOperationsRouter = () => router;
