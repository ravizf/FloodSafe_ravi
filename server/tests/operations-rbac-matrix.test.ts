import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { FloodAlert } from '../src/models/FloodAlert';
import type { AlertSeverity } from '../src/models/FloodAlert';
import { Incident } from '../src/models/Incident';
import type { IncidentSeverity } from '../src/models/Incident';
import { ResponseTeam } from '../src/models/ResponseTeam';
import type { AppRole } from '../src/auth/permissions';
import { createTestSession, createTestUser } from './helpers/auth';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from './helpers/test-db';

const app=createApp();
const roles: AppRole[]=['ADMINISTRATOR','EMERGENCY_AUTHORITY','FIELD_RESPONDER','REGISTERED_CITIZEN'];
const managers: AppRole[]=['ADMINISTRATOR','EMERGENCY_AUTHORITY'];
const incidentManagers: AppRole[]=['ADMINISTRATOR','EMERGENCY_AUTHORITY','FIELD_RESPONDER'];
const incidentBody=(incidentId:string):{incidentId:string;incidentType:string;location:string;coordinates:{latitude:number;longitude:number};description:string;severity:IncidentSeverity}=>({incidentId,incidentType:'FLOOD',location:'North',coordinates:{latitude:27,longitude:85},description:'Water rising',severity:'MODERATE'});
const alertBody:{title:string;description:string;severity:AlertSeverity;affectedArea:string;affectedCoordinates:{latitude:number;longitude:number}}={title:'Matrix alert',description:'Flood warning',severity:'HIGH',affectedArea:'North',affectedCoordinates:{latitude:27,longitude:85}};
beforeAll(startTestDatabase); afterAll(stopTestDatabase); beforeEach(clearTestDatabase);

describe('all operational routes authorization matrix',()=>{
 it('covers anonymous access to every route',async()=>{
  const user=await createTestUser({role:'ADMINISTRATOR'}); const alert=await FloodAlert.create({...alertBody,issuedBy:user.user._id}); const incident=await Incident.create({...incidentBody('ANON-INC'),reporterId:user.user._id}); const team=await ResponseTeam.create({teamId:'ANON-TEAM',name:'Team',assignedRegion:'North'});
  // Explicit calls are kept visible so adding/removing an operational route requires updating this matrix.
  const calls=[
   request(app).get('/api/v2/alerts'), request(app).get(`/api/v2/alerts/${String(alert._id)}`), request(app).post('/api/v2/alerts').send(alertBody), request(app).patch(`/api/v2/alerts/${String(alert._id)}`).send({title:'Changed alert'}), request(app).patch(`/api/v2/alerts/${String(alert._id)}/status`).send({status:'CANCELLED'}),
   request(app).get('/api/v2/incidents'), request(app).get(`/api/v2/incidents/${String(incident._id)}`), request(app).post('/api/v2/incidents').send(incidentBody('ANON-POST')), request(app).patch(`/api/v2/incidents/${String(incident._id)}`).send({description:'Changed'}), request(app).patch(`/api/v2/incidents/${String(incident._id)}/assign`).send({teamId:String(team._id)}), request(app).patch(`/api/v2/incidents/${String(incident._id)}/status`).send({status:'IN_PROGRESS'}),
   request(app).get('/api/v2/teams'), request(app).get(`/api/v2/teams/${String(team._id)}`), request(app).post('/api/v2/teams').send({teamId:'ANON-NEW',name:'New team',assignedRegion:'North'}), request(app).patch(`/api/v2/teams/${String(team._id)}`).send({name:'Changed'}), request(app).patch(`/api/v2/teams/${String(team._id)}/availability`).send({availability:'OFFLINE'}),
  ];
  const expected=[200,200,401,401,401,401,401,401,401,401,401,200,200,401,401,401];
  expect(calls).toHaveLength(expected.length);
  const responses=await Promise.all(calls); for(const [i,response] of responses.entries()){expect(response.status,`unauthenticated operational route #${i+1}`).toBe(expected[i]);}
 });

 it.each(roles)('%s follows the permission/ownership policy on every route',async(role)=>{
  const actor=await createTestUser({role}); const headers=(await createTestSession(actor.user)).headers;
  const alert=await FloodAlert.create({...alertBody,title:`Alert ${role}`,issuedBy:actor.user._id});
  const incident=await Incident.create({...incidentBody(`INC-${role}`),reporterId:actor.user._id});
  const team=await ResponseTeam.create({teamId:`TEAM-${role}`,name:'Team',assignedRegion:'North'});
  const externalIncident=await Incident.create({...incidentBody(`EXT-${role}`),reporterId:(await createTestUser({role:'REGISTERED_CITIZEN'})).user._id});
  const alertManage=managers.includes(role), incidentManage=incidentManagers.includes(role), teamManage=managers.includes(role);
  const cases=[
   ['GET alert list',()=>request(app).get('/api/v2/alerts').set(headers),200],
   ['GET active alert',()=>request(app).get(`/api/v2/alerts/${String(alert._id)}`).set(headers),200],
   ['POST alert',()=>request(app).post('/api/v2/alerts').set(headers).send({...alertBody,title:`Post ${role}`}),alertManage?201:403],
   ['PATCH alert',()=>request(app).patch(`/api/v2/alerts/${String(alert._id)}`).set(headers).send({title:`Changed ${role}`}),alertManage?200:403],
   ['PATCH alert status',()=>request(app).patch(`/api/v2/alerts/${String(alert._id)}/status`).set(headers).send({status:'CANCELLED'}),alertManage?200:403],
   ['PATCH invalid alert status transition',()=>request(app).patch(`/api/v2/alerts/${String(alert._id)}/status`).set(headers).send({status:'ACTIVE'}),alertManage?409:403],
   ['GET incident list',()=>request(app).get('/api/v2/incidents').set(headers),200],
   ['GET own incident',()=>request(app).get(`/api/v2/incidents/${String(incident._id)}`).set(headers),200],
   ['GET another reporter incident',()=>request(app).get(`/api/v2/incidents/${String(externalIncident._id)}`).set(headers),role==='REGISTERED_CITIZEN'?404:role==='FIELD_RESPONDER'?404:200],
   ['POST citizen report',()=>request(app).post('/api/v2/incidents').set(headers).send(incidentBody(`POST-${role}`)),201],
   ['PATCH incident observation',()=>request(app).patch(`/api/v2/incidents/${String(incident._id)}`).set(headers).send({description:'New observation'}),incidentManage?200:403],
   ['PATCH incident severity',()=>request(app).patch(`/api/v2/incidents/${String(incident._id)}`).set(headers).send({severity:'EXTREME'}),role==='ADMINISTRATOR'||role==='EMERGENCY_AUTHORITY'?200:403],
   ['PATCH incident status',()=>request(app).patch(`/api/v2/incidents/${String(incident._id)}/status`).set(headers).send({status:'IN_PROGRESS'}),incidentManage?200:403],
   ['PATCH invalid incident status transition',()=>request(app).patch(`/api/v2/incidents/${String(incident._id)}/status`).set(headers).send({status:'CLOSED'}),incidentManage?409:403],
   ['GET team list',()=>request(app).get('/api/v2/teams').set(headers),200],
   ['GET team detail',()=>request(app).get(`/api/v2/teams/${String(team._id)}`).set(headers),200],
   ['POST team',()=>request(app).post('/api/v2/teams').set(headers).send({teamId:`NEW-${role}`,name:'New team',assignedRegion:'North'}),teamManage?201:403],
   ['PATCH team',()=>request(app).patch(`/api/v2/teams/${String(team._id)}`).set(headers).send({name:'Changed team'}),teamManage?200:403],
   ['PATCH team availability offline',()=>request(app).patch(`/api/v2/teams/${String(team._id)}/availability`).set(headers).send({availability:'OFFLINE'}),teamManage?200:403],
   ['PATCH team availability restore',()=>request(app).patch(`/api/v2/teams/${String(team._id)}/availability`).set(headers).send({availability:'AVAILABLE'}),teamManage?200:403],
   ['PATCH incident assignment',()=>request(app).patch(`/api/v2/incidents/${String(incident._id)}/assign`).set(headers).send({teamId:String(team._id)}),teamManage?200:403],
   ['GET malformed alert id',()=>request(app).get('/api/v2/alerts/not-an-object-id').set(headers),404],
   ['PATCH malformed alert id',()=>request(app).patch('/api/v2/alerts/not-an-object-id').set(headers).send({title:'Changed title'}),alertManage?404:403],
   ['PATCH malformed alert status id',()=>request(app).patch('/api/v2/alerts/not-an-object-id/status').set(headers).send({status:'CANCELLED'}),alertManage?404:403],
   ['GET malformed incident id',()=>request(app).get('/api/v2/incidents/not-an-object-id').set(headers),404],
   ['PATCH malformed incident id',()=>request(app).patch('/api/v2/incidents/not-an-object-id').set(headers).send({description:'X'}),incidentManage?404:403],
   ['PATCH malformed incident assignment id',()=>request(app).patch('/api/v2/incidents/not-an-object-id/assign').set(headers).send({teamId:String(team._id)}),teamManage?404:403],
   ['PATCH malformed incident status id',()=>request(app).patch('/api/v2/incidents/not-an-object-id/status').set(headers).send({status:'IN_PROGRESS'}),incidentManage?404:403],
   ['GET malformed team id',()=>request(app).get('/api/v2/teams/not-an-object-id').set(headers),404],
   ['PATCH malformed team id',()=>request(app).patch('/api/v2/teams/not-an-object-id').set(headers).send({name:'Changed team'}),teamManage?404:403],
   ['PATCH malformed team availability id',()=>request(app).patch('/api/v2/teams/not-an-object-id/availability').set(headers).send({availability:'OFFLINE'}),teamManage?404:403],
  ] as const;
  for(const [label,send,expected] of cases){const response=await send();expect(response.status,`${role}: ${label}; received ${response.status}: ${JSON.stringify(response.body)}`).toBe(expected);}
 });
});
