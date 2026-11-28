export const ROLES = {
  ADMIN: "ADMIN",
  DISPATCHER: "DISPATCHER",
  TECHNICIAN: "TECHNICIAN",
  MANAGER: "MANAGER",
  // Self-service portal users, scoped to a single customer record.
  CUSTOMER: "CUSTOMER",
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

export const ALL_ROLES = Object.values(ROLES) as Role[];

export const STAFF_ROLES: Role[] = [
  ROLES.ADMIN,
  ROLES.DISPATCHER,
  ROLES.MANAGER,
  ROLES.TECHNICIAN,
];

export const OFFICE_ROLES: Role[] = [ROLES.ADMIN, ROLES.DISPATCHER, ROLES.MANAGER];
