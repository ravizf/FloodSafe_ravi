import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { connectToDatabase, disconnectFromDatabase } from '../src/config/database';
import { createApp } from '../src/app';
import { createTestSession } from './helpers/auth';
import { AuditLog } from '../src/models/AuditLog';
import { User } from '../src/models/User';
import { Incident } from '../src/models/Incident';
import { ResponseTeam } from '../src/models/ResponseTeam';
import { RefreshToken } from '../src/models/RefreshToken';
import { FloodAlert } from '../src/models/FloodAlert';

let replSet: MongoMemoryReplSet;
const app=createApp();
beforeAll(async()=>{replSet=await MongoMemoryReplSet.create({replSet:{count:1}});await connectToDatabase(replSet.getUri(),{serverSelectionTimeoutMS:10000,autoIndex:true});await Promise.all([User.init(),Incident.init(),ResponseTeam.init(),AuditLog.init(),RefreshToken.init(),FloodAlert.init()]);},60000);
afterAll(async()=>{await disconnectFromDatabase();await replSet.stop();},60000);
beforeEach(async()=>{await Promise.all(Object.values((await import('mongoose')).default.connection.collections).map(c=>c.deleteMany({})));});
describe('replica-set assignment transaction',()=>{
 async function context(){const user=await User.create({name:'Authority',email:'authority@test.invalid',passwordHash:'not-used',role:'EMERGENCY_AUTHORITY',status:'ACTIVE'});const session=await createTestSession(user);return {user,headers:session.headers};}
 const fields={incidentType:'FLOOD',location:'North',coordinates:{latitude:27,longitude:85},description:'Report',severity:'SEVERE' as const};
 it('commits team and incident assignment together',async()=>{const {user,headers}=await context();const incident=await Incident.create({...fields,incidentId:'TX-OK',reporterId:user._id});const team=await ResponseTeam.create({teamId:'TX-TEAM',name:'Team',assignedRegion:'North'});const response=await request(app).patch(`/api/v2/incidents/${incident._id}/assign`).set(headers).send({teamId:String(team._id)});expect(response.status).toBe(200);expect(String((await Incident.findById(incident._id))?.assignedTeamId)).toBe(String(team._id));expect(String((await ResponseTeam.findById(team._id))?.currentAssignment)).toBe(String(incident._id));});
 it('rolls back team reservation when incident claim conflicts',async()=>{const {user,headers}=await context();const other=await Incident.create({...fields,incidentId:'TX-OTHER',reporterId:user._id});const incident=await Incident.create({...fields,incidentId:'TX-TAKEN',reporterId:user._id,assignedTeamId:other._id});const team=await ResponseTeam.create({teamId:'TX-ROLLBACK',name:'Team',assignedRegion:'North'});const response=await request(app).patch(`/api/v2/incidents/${incident._id}/assign`).set(headers).send({teamId:String(team._id)});expect(response.status).toBe(409);const stored=await ResponseTeam.findById(team._id);expect(stored?.availability).toBe('AVAILABLE');expect(stored?.currentAssignment).toBeNull();});
 it('prevents one team being concurrently assigned to two incidents',async()=>{const {user,headers}=await context();const one=await Incident.create({...fields,incidentId:'TX-RACE-1',reporterId:user._id});const two=await Incident.create({...fields,incidentId:'TX-RACE-2',reporterId:user._id});const team=await ResponseTeam.create({teamId:'TX-RACE-TEAM',name:'Race Team',assignedRegion:'North'});const send=(incidentId:string)=>request(app).patch(`/api/v2/incidents/${incidentId}/assign`).set(headers).send({teamId:String(team._id)});const responses=await Promise.all([send(String(one._id)),send(String(two._id))]);expect(responses.filter(x=>x.status===200)).toHaveLength(1);expect(await ResponseTeam.countDocuments({teamId:team.teamId,currentAssignment:{$ne:null}})).toBe(1);expect(await Incident.countDocuments({assignedTeamId:team._id})).toBe(1);});
});
