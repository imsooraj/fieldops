import {
  NAVIGATION_SECTIONS,
  navigationItems,
  type NavigationItem,
  type NavigationSection,
} from "../app/navigation";
import type { UserRole } from "../features/auth/types/auth";

export const SETTINGS_PATH = "/app/admin/settings";

export type MenuSection = { name: NavigationSection; pages: NavigationItem[] };

export const isCurrent = (item: NavigationItem, pathname: string) =>
  pathname === item.path || pathname.startsWith(`${item.path}/`);

// Main categories across the top; each one's pages go in the sidebar.
// Settings is not in a category: it sits at the bottom of the sidebar.
export function menuFor(role?: UserRole): { sections: MenuSection[]; settings?: NavigationItem } {
  const allowed = navigationItems.filter((item) => role && item.roles.includes(role));

  return {
    sections: NAVIGATION_SECTIONS.map((name) => ({
      name,
      pages: allowed.filter((item) => item.section === name && item.path !== SETTINGS_PATH),
    })).filter((section) => section.pages.length > 0),
    settings: allowed.find((item) => item.path === SETTINGS_PATH),
  };
}

// The category a page belongs to; none for pages such as notifications.
export function sectionOf(pathname: string): NavigationSection | undefined {
  return navigationItems.find((item) => isCurrent(item, pathname))?.section;
}
