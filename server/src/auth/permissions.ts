/**
 * Central authorization matrix for FloodSafe 2.0.
 *
 * The matrix is the single source of truth for backend authorization. The
 * frontend may hide controls for convenience, but every protected endpoint
 * enforces these permissions server-side.
 */

export const APP_ROLES = [
  'ADMINISTRATOR',
  'EMERGENCY_AUTHORITY',
  'FIELD_RESPONDER',
  'REGISTERED_CITIZEN',
] as const;

export type AppRole = (typeof APP_ROLES)[number];

export const PERMISSIONS = {
  USER_MANAGE: 'user:manage',
  ALERT_MANAGE: 'alert:manage',
  INCIDENT_MANAGE: 'incident:manage',
  TEAM_MANAGE: 'team:manage',
  ADVISORY_MANAGE: 'advisory:manage',
  PUBLIC_DATA_READ: 'public:read',
  AI_ASSIST: 'ai:use',
  AUDIT_READ: 'audit:read',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: readonly Permission[] = Object.values(PERMISSIONS);

/**
 * Least-privilege grants.
 *
 * - Administrators manage the platform and every operational domain.
 * - Emergency authorities command alerts, incidents, teams and advisories.
 * - Field responders report on and update incidents but cannot command teams or
 *   publish advisories.
 * - Registered citizens read public data and use the AI assistant only.
 */
export const ROLE_PERMISSIONS: Readonly<Record<AppRole, readonly Permission[]>> = {
  ADMINISTRATOR: ALL_PERMISSIONS,
  EMERGENCY_AUTHORITY: [
    PERMISSIONS.ALERT_MANAGE,
    PERMISSIONS.INCIDENT_MANAGE,
    PERMISSIONS.TEAM_MANAGE,
    PERMISSIONS.ADVISORY_MANAGE,
    PERMISSIONS.PUBLIC_DATA_READ,
    PERMISSIONS.AI_ASSIST,
    PERMISSIONS.AUDIT_READ,
  ],
  FIELD_RESPONDER: [
    PERMISSIONS.INCIDENT_MANAGE,
    PERMISSIONS.PUBLIC_DATA_READ,
    PERMISSIONS.AI_ASSIST,
  ],
  REGISTERED_CITIZEN: [PERMISSIONS.PUBLIC_DATA_READ, PERMISSIONS.AI_ASSIST],
};

/** Least-privilege legacy FastAPI role carried alongside the Express appRole. */
export const LEGACY_ROLE_BY_APP_ROLE: Readonly<Record<AppRole, 'ADMIN' | 'RESPONDER' | 'VIEWER'>> = {
  ADMINISTRATOR: 'ADMIN',
  EMERGENCY_AUTHORITY: 'RESPONDER',
  // Legacy FastAPI RESPONDER can write across several unrelated domains.
  // Keep field responders read-only there; their incident updates use v2 APIs.
  FIELD_RESPONDER: 'VIEWER',
  REGISTERED_CITIZEN: 'VIEWER',
};

export function isAppRole(value: unknown): value is AppRole {
  return typeof value === 'string' && (APP_ROLES as readonly string[]).includes(value);
}

export function permissionsForRole(role: AppRole): Permission[] {
  return [...ROLE_PERMISSIONS[role]];
}

export function roleHasPermission(role: AppRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function legacyRoleFor(role: AppRole): 'ADMIN' | 'RESPONDER' | 'VIEWER' {
  return LEGACY_ROLE_BY_APP_ROLE[role];
}
