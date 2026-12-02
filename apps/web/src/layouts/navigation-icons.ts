import type { NavigationIconName, NavigationSection } from "../app/navigation";

export const ICONS: Record<NavigationIconName, string> = {
  dashboard: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  "work-orders": "M5 3h14v18H5zM8 8h8M8 12h8M8 16h5",
  dispatch: "M2 6h11v10H2zM13 10h5l3 3v3h-8M6 19a2 2 0 1 0 0-.1M17 19a2 2 0 1 0 0-.1",
  schedule: "M3 5h18v16H3zM8 3v4M16 3v4M3 10h18M8 14h3M8 17h7",
  review: "M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM8.500 12l2.500 2.500 4.500-5",
  customers: "M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M9.500 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM21 21v-2a4 4 0 0 0-3-3.900M16 3.100a4 4 0 0 1 0 7.800",
  sites: "M12 21s7-6.200 7-11.500a7 7 0 0 0-14 0C5 14.800 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z",
  assets: "M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4",
  maintenance: "M15 6a4 4 0 0 0-5.300 5L3 17.700 6.300 21l6.700-6.700A4 4 0 0 0 18 9l-3 3-3-3z",
  checklist: "M10 6h11M10 12h11M10 18h11M3 6l1.500 1.500L7 5M3 12l1.500 1.500L7 11M3 18l1.500 1.500L7 17",
  inventory: "M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  users: "M19 8v6M22 11h-6M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
};

export const SECTION_ICONS: Record<NavigationSection, string> = {
  Work: "M3 7h18v13H3zM8 7V4h8v3M3 12h18",
  Directory: "M5 3h14v18H5zM9 3v18M12 8h4M12 12h4",
  Operations: "M14 4l6 6-3 1-5-5zM4 20l8-8M5 5l4 4M4 8l4-4",
  Administration: "M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6z",
};

export const UI_ICONS = {
  menu: "M5 7h14M5 12h9M5 17h14",
  profile: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  signOut: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  bell: "M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M10 21h4",
};
