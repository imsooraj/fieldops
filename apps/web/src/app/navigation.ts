import type { UserRole } from "../features/auth/types/auth";

export type NavigationIconName =
  | "dashboard"
  | "work-orders"
  | "dispatch"
  | "users"
  | "directory"
  | "checklist"
  | "inventory"
  | "chart"
  | "settings";

export type NavigationItem = {
  label: string;
  path: string;
  icon: NavigationIconName;
  roles: UserRole[];
};

const OFFICE: UserRole[] = ["ADMIN", "DISPATCHER", "MANAGER"];
const STAFF: UserRole[] = [...OFFICE, "TECHNICIAN"];

// The single source for both the menu and the route guards.
export const navigationItems: NavigationItem[] = [
  { label: "Dashboard", path: "/app/dashboard", icon: "dashboard", roles: STAFF },
  { label: "Your service", path: "/app/portal", icon: "dashboard", roles: ["CUSTOMER"] },
  { label: "Work Orders", path: "/app/work-orders", icon: "work-orders", roles: STAFF },
  { label: "Dispatch Board", path: "/app/dispatch", icon: "dispatch", roles: ["ADMIN", "DISPATCHER"] },
  { label: "Schedule", path: "/app/schedule", icon: "dispatch", roles: STAFF },
  { label: "Review Queue", path: "/app/reviews", icon: "checklist", roles: ["ADMIN", "MANAGER"] },
  { label: "Customers", path: "/app/customers", icon: "directory", roles: OFFICE },
  { label: "Sites", path: "/app/sites", icon: "directory", roles: OFFICE },
  { label: "Assets", path: "/app/assets", icon: "directory", roles: OFFICE },
  { label: "Maintenance", path: "/app/maintenance", icon: "dispatch", roles: OFFICE },
  { label: "Checklists", path: "/app/inspections", icon: "checklist", roles: OFFICE },
  { label: "Inventory", path: "/app/inventory", icon: "inventory", roles: STAFF },
  { label: "Analytics", path: "/app/analytics", icon: "chart", roles: OFFICE },
  { label: "User Management", path: "/app/admin/users", icon: "users", roles: ["ADMIN", "MANAGER"] },
  { label: "Settings", path: "/app/admin/settings", icon: "settings", roles: ["ADMIN"] },
];

export const rolesFor = (path: string): UserRole[] =>
  navigationItems.find((item) => item.path === path)?.roles ?? [];
