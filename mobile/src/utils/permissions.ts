import type { Role } from '../types';

const ADMIN_ROLES: Role[] = ['superadmin', 'facility_admin'];
const DISTRICT_ADMIN_ROLES: Role[] = ['superadmin', 'facility_admin', 'district_biostatistician'];
/** Roles that may create/edit FP registrations (reviewer is read-only). */
const WRITE_ROLES: Role[] = ['superadmin', 'facility_admin', 'facility_user', 'district_biostatistician'];

export function canCreateRegistration(role: Role): boolean {
  return WRITE_ROLES.includes(role);
}

export function canEditRegistration(role: Role): boolean {
  return WRITE_ROLES.includes(role);
}

export function canDeleteRegistration(role: Role): boolean {
  return ADMIN_ROLES.includes(role);
}

export function canManageUsers(role: Role): boolean {
  return DISTRICT_ADMIN_ROLES.includes(role);
}

export function canViewAuditLogs(role: Role): boolean {
  return [...ADMIN_ROLES, 'district_biostatistician'].includes(role);
}

/** Mirrors the roles allowed on POST /reports/family-planning/sync. Sending is done in the web app. */
export function canSendReports(role: Role): boolean {
  return DISTRICT_ADMIN_ROLES.includes(role);
}

export function isAdmin(role: Role): boolean {
  return ADMIN_ROLES.includes(role);
}

export function isSuperAdmin(role: Role): boolean {
  return role === 'superadmin';
}

/** Mirrors models.ReminderRoles on the server: the people who send monthly reports on to DHIS2. */
const REMINDER_ROLES: Role[] = ['district_biostatistician'];

export function receivesReportReminders(role: Role): boolean {
  return REMINDER_ROLES.includes(role);
}
