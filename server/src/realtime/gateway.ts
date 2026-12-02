import type { Server as HttpServer } from 'node:http';
import type { Types } from 'mongoose';
import { Server, type Socket } from 'socket.io';

import { verifyAccessToken } from '../auth/tokens';
import { isLiveSessionFamily, isSessionId } from '../auth/session';
import { isAppRole, type AppRole } from '../auth/permissions';
import { env } from '../config/env';
import { FloodAlert, type FloodAlertFields } from '../models/FloodAlert';
import { Incident, type IncidentFields } from '../models/Incident';
import { ResponseTeam, type ResponseTeamFields } from '../models/ResponseTeam';
import { User, type UserDocument } from '../models/User';
import { logger } from '../utils/logger';
import { onOperationalEvent, type OperationalEvent } from './events';

interface SocketPrincipal {
  userId: string;
  role: AppRole;
  name: string;
  tokenExpiresAt: number;
}

interface SocketData {
  principal?: SocketPrincipal;
}

interface ClientToServerEvents {
  'incident:join': (incidentId: unknown, acknowledge?: (result: { ok: boolean; code?: string }) => void) => void;
  'incident:leave': (incidentId: unknown) => void;
}

interface ServerToClientEvents {
  'auth:expired': (payload: { code: 'TOKEN_EXPIRED' }) => void;
  'alert:updated': (payload: { action: string; alert: Record<string, unknown> }) => void;
  'alert:removed': (payload: { id: string }) => void;
  'operations:alert': (payload: { action: string; alert: Record<string, unknown> }) => void;
  'operations:incident': (payload: { action: string; incident: Record<string, unknown> }) => void;
  'incident:updated': (payload: { action: string; incident: Record<string, unknown> }) => void;
  'team:availability': (payload: { action: string; team: Record<string, unknown> }) => void;
  'operations:team': (payload: { action: string; team: Record<string, unknown> }) => void;
}

type FloodSafeSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type FloodSafeIo = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

const roleRoom = (role: AppRole): string => `role:${role}`;
const userRoom = (userId: string): string => `user:${userId}`;
const incidentRoom = (incidentId: string): string => `incident:${incidentId}`;
const managers: readonly AppRole[] = ['ADMINISTRATOR', 'EMERGENCY_AUTHORITY'];
const objectIdPattern = /^[a-f\d]{24}$/i;

function eventToken(socket: FloodSafeSocket): string | null {
  const candidate: unknown = socket.handshake.auth?.accessToken ?? socket.handshake.auth?.token;
  return typeof candidate === 'string' && candidate.length <= 8192 ? candidate : null;
}

function principalFromUser(user: UserDocument, tokenExpiresAt: number): SocketPrincipal {
  return { userId: String(user._id), role: user.role, name: user.name, tokenExpiresAt };
}

async function mayReadIncident(principal: SocketPrincipal, incidentId: string): Promise<boolean> {
  const incident = await Incident.findById(incidentId).select('reporterId assignedTeamId').lean();
  if (!incident) return false;
  if (managers.includes(principal.role)) return true;
  if (String(incident.reporterId) === principal.userId) return true;
  if (principal.role !== 'FIELD_RESPONDER' || !incident.assignedTeamId) return false;
  return Boolean(await ResponseTeam.exists({ _id: incident.assignedTeamId, members: principal.name }));
}

async function emitToRoles(io: FloodSafeIo, roles: readonly AppRole[], deliver: (socket: FloodSafeSocket) => void): Promise<void> {
  const candidates = [...io.sockets.sockets.values()].filter((socket) => {
    const principal = socket.data.principal;
    return principal && roles.includes(principal.role);
  });
  if (candidates.length === 0) return;
  const users = await User.find({ _id: { $in: candidates.map((socket) => socket.data.principal?.userId) }, status: 'ACTIVE' }).select('_id role').lean();
  const currentRoles = new Map(users.map((user) => [String(user._id), user.role]));
  for (const socket of candidates) {
    const principal = socket.data.principal;
    if (!principal) continue;
    if (currentRoles.get(principal.userId) !== principal.role) {
      socket.disconnect(true);
      continue;
    }
    deliver(socket);
  }
}

async function emitToActiveUsers(io: FloodSafeIo, recipients: ReadonlySet<string>, event: 'incident:updated', payload: { action: string; incident: Record<string, unknown> }): Promise<void> {
  if (recipients.size === 0) return;
  const activeIds = new Set((await User.find({ _id: { $in: [...recipients] }, status: 'ACTIVE' }).select('_id').lean()).map((user) => String(user._id)));
  for (const socket of io.sockets.sockets.values()) {
    const typedSocket = socket;
    const principal = typedSocket.data.principal;
    if (!principal || !recipients.has(principal.userId)) continue;
    if (!activeIds.has(principal.userId)) {
      typedSocket.disconnect(true);
      continue;
    }
    typedSocket.emit(event, payload);
  }
}

function safeAlert(alert: Pick<FloodAlertFields, 'title' | 'description' | 'severity' | 'affectedArea' | 'affectedCoordinates' | 'status' | 'issuedAt' | 'expiresAt'> & { _id: Types.ObjectId }): Record<string, unknown> {
  return {
    id: String(alert._id), title: alert.title, description: alert.description,
    severity: alert.severity, affectedArea: alert.affectedArea,
    affectedCoordinates: alert.affectedCoordinates, status: alert.status,
    issuedAt: alert.issuedAt, expiresAt: alert.expiresAt,
  };
}

function safeIncident(incident: Pick<IncidentFields, 'incidentId' | 'incidentType' | 'location' | 'coordinates' | 'description' | 'severity' | 'status' | 'createdAt' | 'updatedAt'> & { _id: Types.ObjectId }): Record<string, unknown> {
  return {
    id: String(incident._id), incidentId: incident.incidentId,
    incidentType: incident.incidentType, location: incident.location,
    coordinates: incident.coordinates, description: incident.description,
    severity: incident.severity, status: incident.status,
    createdAt: incident.createdAt, updatedAt: incident.updatedAt,
  };
}

function safeTeam(team: Pick<ResponseTeamFields, 'teamId' | 'name' | 'assignedRegion' | 'availability'> & { _id: Types.ObjectId }): Record<string, unknown> {
  return {
    id: String(team._id), teamId: team.teamId, name: team.name,
    assignedRegion: team.assignedRegion, availability: team.availability,
  };
}

async function emitEvent(io: FloodSafeIo, event: OperationalEvent): Promise<void> {
  if (event.resource === 'FloodAlert') {
    const alert = await FloodAlert.findById(event.resourceId).lean();
    if (!alert) return;
    const payload = safeAlert(alert);
    const managementAlert = { ...payload, issuedBy: String(alert.issuedBy), relatedStationId: alert.relatedStationId };
    await emitToRoles(io, managers, (socket) => socket.emit('operations:alert', { action: event.action, alert: managementAlert }));
    if (alert.status === 'ACTIVE' && (!alert.expiresAt || alert.expiresAt > new Date())) {
      io.to('alerts:public').emit('alert:updated', { action: event.action, alert: payload });
    } else {
      io.to('alerts:public').emit('alert:removed', { id: String(alert._id) });
    }
    return;
  }

  if (event.resource === 'Incident') {
    const incident = await Incident.findById(event.resourceId).lean();
    if (!incident) return;
    const payload = safeIncident(incident);
    await emitToRoles(io, managers, (socket) => socket.emit('operations:incident', { action: event.action, incident: payload }));

    const recipients = new Set<string>([String(incident.reporterId)]);
    if (incident.assignedTeamId) {
      const team = await ResponseTeam.findById(incident.assignedTeamId).select('members').lean();
      if (team?.members.length) {
        const teamUsers = await User.find({ name: { $in: team.members }, status: 'ACTIVE' }).select('_id').lean();
        for (const user of teamUsers) recipients.add(String(user._id));
      }
    }
    await emitToActiveUsers(io, recipients, 'incident:updated', { action: event.action, incident: payload });
    const joinedSockets = io.sockets.adapter.rooms.get(incidentRoom(String(incident._id))) ?? new Set<string>();
    for (const socketId of joinedSockets) {
      const socket = io.sockets.sockets.get(socketId);
      const principal = socket?.data.principal;
      if (!socket || !principal) continue;
      if (await mayReadIncident(principal, String(incident._id))) socket.emit('incident:updated', { action: event.action, incident: payload });
      else await socket.leave(incidentRoom(String(incident._id)));
    }
    return;
  }

  const team = await ResponseTeam.findById(event.resourceId).lean();
  if (!team) return;
  const payload = safeTeam(team);
  io.to('teams:public').emit('team:availability', { action: event.action, team: payload });
  await emitToRoles(io, managers, (socket) => socket.emit('operations:team', { action: event.action, team: payload }));
}

export function attachRealtime(httpServer: HttpServer): Server {
  const io: FloodSafeIo = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(httpServer, {
    cors: { origin: env.CORS_ORIGINS, credentials: true },
    transports: ['websocket', 'polling'],
    maxHttpBufferSize: 16_384,
  });

  io.use((rawSocket, next) => {
    const socket = rawSocket as FloodSafeSocket;
    void (async () => {
      const token = eventToken(socket);
      if (!token) throw new Error('Authentication required.');
      const claims = verifyAccessToken(token);
      if (!isAppRole(claims.appRole) || !claims.exp) throw new Error('Authentication invalid.');
      if (!claims.sid || !isSessionId(claims.sid)) throw new Error('Session is invalid.');
      const [user, sessionLive] = await Promise.all([
        User.findById(claims.sub),
        isLiveSessionFamily(claims.sid, claims.sub),
      ]);
      if (!user || user.status !== 'ACTIVE' || user.role !== claims.appRole || !sessionLive) {
        throw new Error('Account is unavailable.');
      }
      socket.data.principal = principalFromUser(user, claims.exp);
      next();
    })().catch(() => next(new Error('Socket authentication failed.')));
  });

  io.on('connection', (rawSocket) => {
    const socket = rawSocket as FloodSafeSocket;
    const principal = socket.data.principal;
    if (!principal) {
      socket.disconnect(true);
      return;
    }
    socket.join([roleRoom(principal.role), userRoom(principal.userId), 'alerts:public', 'teams:public']);

    const expiryDelay = Math.max(0, principal.tokenExpiresAt * 1000 - Date.now());
    const expiryTimer = setTimeout(() => {
      socket.emit('auth:expired', { code: 'TOKEN_EXPIRED' });
      socket.disconnect(true);
    }, Math.min(expiryDelay, 2_147_000_000));
    expiryTimer.unref();
    socket.on('disconnect', () => clearTimeout(expiryTimer));

    socket.on('incident:join', (input, acknowledge) => {
      void (async () => {
        const incidentId = typeof input === 'string' ? input : null;
        if (!incidentId || !objectIdPattern.test(incidentId)) {
          acknowledge?.({ ok: false, code: 'NOT_FOUND' });
          return;
        }
        if (!await mayReadIncident(principal, incidentId)) {
          acknowledge?.({ ok: false, code: 'NOT_FOUND' });
          return;
        }
        await socket.join(incidentRoom(incidentId));
        acknowledge?.({ ok: true });
      })().catch(() => acknowledge?.({ ok: false, code: 'UNAVAILABLE' }));
    });

    socket.on('incident:leave', (input) => {
      const incidentId = typeof input === 'string' ? input : null;
      if (incidentId && objectIdPattern.test(incidentId)) void socket.leave(incidentRoom(incidentId));
    });
  });

  const unsubscribe = onOperationalEvent((event) => {
    void emitEvent(io, event).catch((error: unknown) => {
      logger.error({ err: error, eventType: event.resource, action: event.action }, 'Realtime event delivery failed');
    });
  });
  io.on('close', unsubscribe);
  return io;
}
