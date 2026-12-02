import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';

import { createApp } from '../src/app';
import { FloodAlert } from '../src/models/FloodAlert';
import { Incident } from '../src/models/Incident';
import { ResponseTeam } from '../src/models/ResponseTeam';
import { User } from '../src/models/User';
import type { UserDocument } from '../src/models/User';
import { RefreshToken } from '../src/models/RefreshToken';
import { attachRealtime } from '../src/realtime/gateway';
import { publishOperationalEvent } from '../src/realtime/events';
import { createTestSession, createTestUser } from './helpers/auth';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from './helpers/test-db';

const httpServer = createServer(createApp());
const realtime = attachRealtime(httpServer);
let origin = '';
const clients: ClientSocket[] = [];

async function connectAs(user: UserDocument, expiresInSeconds?: number) {
  const session = await createTestSession(user, expiresInSeconds === undefined ? {} : { expiresInSeconds });
  const socket = connect(origin, {
    auth: { accessToken: session.token },
    transports: ['websocket'],
    reconnection: false,
  });
  clients.push(socket);
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', reject);
    setTimeout(() => reject(new Error('Socket connection timed out')), 3000).unref();
  });
  return socket;
}

function receive<T>(socket: ClientSocket, event: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), 3000);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

beforeAll(async () => {
  await startTestDatabase();
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const address = httpServer.address() as AddressInfo;
  origin = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => {
  await new Promise<void>((resolve) => realtime.close(() => resolve()));
  await stopTestDatabase();
});
beforeEach(clearTestDatabase);
afterEach(() => {
  for (const socket of clients.splice(0)) socket.disconnect();
});

describe('authenticated Socket.IO gateway', () => {
  it('rejects unauthenticated socket connections', async () => {
    const socket = connect(origin, { transports: ['websocket'], reconnection: false });
    clients.push(socket);
    await expect(new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', reject);
      setTimeout(() => reject(new Error('Socket connection timed out')), 3000).unref();
    })).rejects.toThrow('Socket authentication failed.');
  });

  it('authenticates current role and joins only server-derived rooms', async () => {
    const { user } = await createTestUser({ role: 'REGISTERED_CITIZEN' });
    const socket = await connectAs(user);
    const rooms = realtime.sockets.adapter.rooms;
    const socketId = socket.id;
    if (!socketId) throw new Error('Connected socket has no id.');
    expect(rooms.get(`role:${user.role}`)?.has(socketId)).toBe(true);
    expect(rooms.get(`user:${String(user._id)}`)?.has(socketId)).toBe(true);
    expect(rooms.get('alerts:public')?.has(socketId)).toBe(true);
    expect(rooms.get('role:ADMINISTRATOR')?.has(socketId)).not.toBe(true);
  });

  it('restricts incident room joins to the incident owner or authorized operations roles', async () => {
    const owner = await createTestUser({ role: 'REGISTERED_CITIZEN' });
    const other = await createTestUser({ role: 'REGISTERED_CITIZEN' });
    const incident = await Incident.create({
      incidentId: 'SOCKET-ROOM', incidentType: 'FLOOD', location: 'North',
      coordinates: { latitude: 27, longitude: 85 }, description: 'Water rising',
      severity: 'MODERATE', reporterId: owner.user._id,
    });
    const ownerSocket = await connectAs(owner.user);
    const otherSocket = await connectAs(other.user);
    const admin = await createTestUser({ role: 'ADMINISTRATOR' });
    const adminSocket = await connectAs(admin.user);
    const join = (socket: ClientSocket) => new Promise<{ ok: boolean; code?: string }>((resolve) => {
      socket.emit('incident:join', String(incident._id), resolve);
    });
    await expect(join(ownerSocket)).resolves.toEqual({ ok: true });
    await expect(join(otherSocket)).resolves.toEqual({ ok: false, code: 'NOT_FOUND' });
    await expect(join(adminSocket)).resolves.toEqual({ ok: true });
  });

  it('sends approved public alert fields without operational references', async () => {
    const citizen = await createTestUser({ role: 'REGISTERED_CITIZEN' });
    const manager = await createTestUser({ role: 'EMERGENCY_AUTHORITY' });
    const citizenSocket = await connectAs(citizen.user);
    const managerSocket = await connectAs(manager.user);
    const alert = await FloodAlert.create({
      title: 'Socket flood alert', description: 'Evacuate low areas', severity: 'HIGH',
      affectedArea: 'North', affectedCoordinates: { latitude: 27, longitude: 85 },
      relatedStationId: '12', issuedBy: manager.user._id,
    });
    const publicEvent = receive<{ alert: Record<string, unknown> }>(citizenSocket, 'alert:updated');
    const managerEvent = receive<{ alert: Record<string, unknown> }>(managerSocket, 'operations:alert');
    publishOperationalEvent({ resource: 'FloodAlert', resourceId: String(alert._id), action: 'CREATED' });
    const [{ alert: publicAlert }, { alert: managementAlert }] = await Promise.all([publicEvent, managerEvent]);
    expect(publicAlert).not.toHaveProperty('issuedBy');
    expect(publicAlert).not.toHaveProperty('relatedStationId');
    expect(managementAlert).toHaveProperty('issuedBy');
    expect(managementAlert).toHaveProperty('relatedStationId', '12');
  });

  it('delivers incident updates to the reporter and managers but not unrelated citizens', async () => {
    const reporter = await createTestUser({ role: 'REGISTERED_CITIZEN' });
    const other = await createTestUser({ role: 'REGISTERED_CITIZEN' });
    const manager = await createTestUser({ role: 'ADMINISTRATOR' });
    const incident = await Incident.create({
      incidentId: 'SOCKET-INCIDENT', incidentType: 'FLOOD', location: 'South',
      coordinates: { latitude: 28, longitude: 86 }, description: 'Road flooded',
      severity: 'SEVERE', reporterId: reporter.user._id,
    });
    const reporterSocket = await connectAs(reporter.user);
    const otherSocket = await connectAs(other.user);
    const managerSocket = await connectAs(manager.user);
    let unrelatedReceived = false;
    otherSocket.once('incident:updated', () => { unrelatedReceived = true; });
    const reporterEvent = receive<{ incident: Record<string, unknown> }>(reporterSocket, 'incident:updated');
    const managerEvent = receive<{ incident: Record<string, unknown> }>(managerSocket, 'operations:incident');
    publishOperationalEvent({ resource: 'Incident', resourceId: String(incident._id), action: 'CREATED' });
    const [{ incident: privateData }, { incident: managementData }] = await Promise.all([reporterEvent, managerEvent]);
    expect(privateData.id).toBe(String(incident._id));
    expect(privateData).not.toHaveProperty('reporterId');
    expect(privateData).not.toHaveProperty('assignedTeamId');
    expect(managementData.incidentId).toBe('SOCKET-INCIDENT');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(unrelatedReceived).toBe(false);
  });

  it('publishes only the public team projection to the public team room', async () => {
    const user = await createTestUser({ role: 'FIELD_RESPONDER' });
    const socket = await connectAs(user.user);
    const team = await ResponseTeam.create({
      teamId: 'SOCKET-TEAM', name: 'North Team', members: [user.user.name],
      assignedRegion: 'North', availability: 'BUSY',
      currentAssignment: '000000000000000000000001',
    });
    const event = receive<{ team: Record<string, unknown> }>(socket, 'team:availability');
    publishOperationalEvent({ resource: 'ResponseTeam', resourceId: String(team._id), action: 'AVAILABILITY_CHANGED' });
    const { team: publicTeam } = await event;
    expect(publicTeam).not.toHaveProperty('members');
    expect(publicTeam).not.toHaveProperty('currentAssignment');
  });

  it('rechecks role changes before sending management events', async () => {
    const admin = await createTestUser({ role: 'ADMINISTRATOR' });
    const socket = await connectAs(admin.user);
    await User.updateOne({ _id: admin.user._id }, { $set: { role: 'REGISTERED_CITIZEN' } });
    let received = false;
    socket.once('operations:alert', () => { received = true; });
    const alert = await FloodAlert.create({
      title: 'Role revocation alert', description: 'Private update', severity: 'HIGH',
      affectedArea: 'North', affectedCoordinates: { latitude: 27, longitude: 85 },
      issuedBy: admin.user._id,
    });
    publishOperationalEvent({ resource: 'FloodAlert', resourceId: String(alert._id), action: 'UPDATED' });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(received).toBe(false);
    expect(socket.connected).toBe(false);
  });

  it('rejects a socket whose session family was revoked', async () => {
    const { user } = await createTestUser({ role: 'REGISTERED_CITIZEN' });
    const session = await createTestSession(user);
    await RefreshToken.updateOne(
      { familyId: session.familyId },
      { $set: { revokedAt: new Date() } },
    );

    const socket = connect(origin, {
      auth: { accessToken: session.token },
      transports: ['websocket'],
      reconnection: false,
    });
    clients.push(socket);

    await expect(new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', reject);
      setTimeout(() => reject(new Error('Socket connection timed out')), 3000).unref();
    })).rejects.toThrow('Socket authentication failed.');
  });

  it('disconnects expired access tokens and accepts a refreshed token on reconnect', async () => {
    const user = await createTestUser({ role: 'FIELD_RESPONDER' });
    const socket = await connectAs(user.user, 1);
    const disconnected = new Promise<void>((resolve) => socket.once('disconnect', () => resolve()));
    await expect(receive<{ code: string }>(socket, 'auth:expired')).resolves.toEqual({ code: 'TOKEN_EXPIRED' });
    await disconnected;
    const connected = new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', reject);
    });
    socket.auth = { accessToken: (await createTestSession(user.user)).token };
    socket.connect();
    await connected;
    expect(socket.connected).toBe(true);
  });
});
