import { z } from 'zod';
const point = z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).strict();
const page = { page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20), sort: z.enum(['createdAt', 'updatedAt', 'issuedAt']).default('createdAt'), order: z.enum(['asc', 'desc']).default('desc'), from: z.coerce.date().optional(), to: z.coerce.date().optional() };
export const listQuery = z.object({ ...page, status: z.string().max(32).optional(), severity: z.string().max(32).optional(), region: z.string().max(240).optional(), assignedTeamId: z.string().regex(/^[a-f\d]{24}$/i).optional() }).strict();
export const alertCreate = z.object({ title: z.string().trim().min(3).max(180), description: z.string().trim().min(1).max(10000), severity: z.enum(['LOW','MODERATE','HIGH','CRITICAL']), affectedArea: z.string().trim().min(1).max(240), affectedCoordinates: point, relatedStationId: z.string().trim().min(1).max(100).nullable().optional(), expiresAt: z.coerce.date().nullable().optional() }).strict();
export const alertUpdate = alertCreate.partial().strict();
export const alertStatus = z.object({ status: z.enum(['ACTIVE','RESOLVED','CANCELLED']) }).strict();
export const incidentCreate = z.object({ incidentId: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/), incidentType: z.string().trim().min(1).max(80), location: z.string().trim().min(1).max(240), coordinates: point, description: z.string().trim().min(1).max(10000), severity: z.enum(['MINOR','MODERATE','SEVERE','EXTREME']) }).strict();
export const incidentUpdate = incidentCreate.omit({ incidentId: true }).partial().strict();
export const assignment = z.object({ teamId: z.string().regex(/^[a-f\d]{24}$/i).nullable() }).strict();
export const incidentStatus = z.object({ status: z.enum(['IN_PROGRESS','RESOLVED','CLOSED','OPEN']) }).strict();
export const teamCreate = z.object({ teamId: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/), name: z.string().trim().min(2).max(160), members: z.array(z.string().trim().min(1).max(160)).max(100).default([]), assignedRegion: z.string().trim().min(1).max(240), availability: z.enum(['AVAILABLE','BUSY','OFFLINE']).default('AVAILABLE') }).strict();
// Re-declare availability without teamCreate's default: a partial update that
// omits availability must not silently become AVAILABLE.
export const teamUpdate = teamCreate.omit({ teamId: true, availability: true }).extend({ availability: z.enum(['AVAILABLE','BUSY','OFFLINE']).optional() }).partial().strict();
export const availability = z.object({ availability: z.enum(['AVAILABLE','BUSY','OFFLINE']) }).strict();
export type ListQuery = z.infer<typeof listQuery>;
