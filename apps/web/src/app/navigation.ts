import type { UserRole } from "../features/auth/types/auth";

export type NavigationIconName =
  | "dashboard"
  | "work-orders"
  | "dispatch"
  | "schedule"
  | "review"
  | "customers"
  | "sites"
  | "assets"
  | "maintenance"
  | "checklist"
  | "inventory"
  | "chart"
  | "users"
  | "settings";

export type NavigationSection = "Work" | "Directory" | "Operations" | "Administration";

export type NavigationItem = {
  label: string;
  path: string;
  icon: NavigationIconName;
  section: NavigationSection;
  roles: UserRole[];
};

const OFFICE: UserRole[] = ["ADMIN", "DISPATCHER", "MANAGER"];
const STAFF: UserRole[] = [...OFFICE, "TECHNICIAN"];

export const NAVIGATION_SECTIONS: NavigationSection[] = [
  "Work",
  "Directory",
  "Operations",
  "Administration",
];

const item = (
  section: NavigationSection,
  label: string,
  path: string,
  icon: NavigationIconName,
  roles: UserRole[]
): NavigationItem => ({ section, label, path, icon, roles });

// The single source for both the menu and the route guards.
export const navigationItems: NavigationItem[] = [
  item("Work", "Dashboard", "/app/dashboard", "dashboard", STAFF),
  item("Work", "Your service", "/app/portal", "dashboard", ["CUSTOMER"]),
  item("Work", "Work Orders", "/app/work-orders", "work-orders", STAFF),
  item("Work", "Dispatch Board", "/app/dispatch", "dispatch", ["ADMIN", "DISPATCHER"]),
  item("Work", "Schedule", "/app/schedule", "schedule", STAFF),
  item("Work", "Review Queue", "/app/reviews", "review", ["ADMIN", "MANAGER"]),
  item("Directory", "Customers", "/app/customers", "customers", OFFICE),
  item("Directory", "Sites", "/app/sites", "sites", OFFICE),
  item("Directory", "Assets", "/app/assets", "assets", OFFICE),
  item("Operations", "Maintenance", "/app/maintenance", "maintenance", OFFICE),
  item("Operations", "Checklists", "/app/inspections", "checklist", OFFICE),
  item("Operations", "Inventory", "/app/inventory", "inventory", STAFF),
  item("Operations", "Analytics", "/app/analytics", "chart", OFFICE),
  item("Administration", "User Management", "/app/admin/users", "users", ["ADMIN", "MANAGER"]),
  item("Administration", "Settings", "/app/admin/settings", "settings", ["ADMIN"]),
];

export const rolesFor = (path: string): UserRole[] =>
  navigationItems.find((entry) => entry.path === path)?.roles ?? [];
