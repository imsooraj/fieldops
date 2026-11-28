
import { useEffect, useState } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { navigationItems, type NavigationIconName } from "../app/navigation";
import { Toaster } from "../components/ui/Page";
import { showToast } from "../components/ui/toast";
import { useNotifications } from "../features/notifications/hooks/useNotifications";
import { useRealtime } from "../features/notifications/hooks/useRealtime";
import SyncIndicator from "../features/offline/components/SyncIndicator";
import GlobalSearch from "../features/search/components/GlobalSearch";
import { api, SESSION_EXPIRED_EVENT } from "../lib/api-client";
import { useCurrentUser } from "../features/auth/hooks/useCurrentUser";
import { logout } from "../features/auth/api/auth-api";

import "./DashboardLayout.css";

const EXTRA_ICONS: Partial<Record<NavigationIconName, string>> = {
  directory: "M4 21V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v16M17 9h3v12M8 8h5M8 12h5M8 16h5",
  checklist: "M9 6h12M9 12h12M9 18h12M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2",
  inventory: "M3 8l9-5 9 5v8l-9 5-9-5V8zM3 8l9 5 9-5M12 13v8",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  settings: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2",
};

// Sessions are rotated while the app stays in use.
const SESSION_REFRESH_MS = 30 * 60 * 1000;

function NavigationIcon({
  name,
}: {
  name: NavigationIconName;
}) {
  const path = EXTRA_ICONS[name];

  if (path) {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={path} />
      </svg>
    );
  }

  if (name === "dashboard") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    );
  }

  if (name === "work-orders") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 8h8M8 12h8M8 16h5" />
      </svg>
    );
  }

  if (name === "dispatch") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M8 2v4M16 2v4M3 9h18M8 13h3M8 16h7" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="10" cy="7" r="4" />
      <path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function DashboardLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const { data: user } = useCurrentUser();
  const unread = useNotifications().data?.unreadCount ?? 0;
  useRealtime(user?.id);

  useEffect(() => {
    const expire = () => {
      queryClient.clear();
      showToast("Your session has expired. Please sign in again.", "info");
      navigate("/login", { replace: true });
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, expire);

    const timer = window.setInterval(() => {
      if (navigator.onLine && !document.hidden) {
        void api.post("/auth/refresh").catch(() => undefined);
      }
    }, SESSION_REFRESH_MS);

    return () => {
      window.removeEventListener(SESSION_EXPIRED_EVENT, expire);
      window.clearInterval(timer);
    };
  }, [navigate, queryClient]);

  const logoutMutation = useMutation({
    mutationFn: logout,

    onSuccess: () => {
      sessionStorage.removeItem("fieldops_organization_id");
      queryClient.clear();
      navigate("/login", { replace: true });
    },
  });

  const closeSidebar = () => {
    setIsSidebarOpen(false);
  };

  const handleLogout = async () => {
    try {
      await logoutMutation.mutateAsync();
    } catch (error) {
      console.error("Unable to sign out:", error);
    }
  };

  const currentPage =
    navigationItems.find(
      (item) =>
        location.pathname === item.path ||
        location.pathname.startsWith(`${item.path}/`)
    )?.label ?? "Workspace";

  const initials =
    user?.name
      ?.trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "U";

  const visibleNavigationItems = navigationItems.filter(
    (item) => user && item.roles.includes(user.role)
  );

  return (
    <div className="dashboard-layout">
      {isSidebarOpen && (
        <button
          type="button"
          className="sidebar-overlay"
          aria-label="Close navigation menu"
          onClick={closeSidebar}
        />
      )}

      <aside
        className={`sidebar ${isSidebarOpen ? "sidebar-open" : ""}`}
      >
        <div className="sidebar-brand">
          <div className="sidebar-brand-icon">F</div>

          <div>
            <h2>FieldOps</h2>
            <span>Operations workspace</span>
          </div>

          <button
            type="button"
            className="sidebar-close-button"
            onClick={closeSidebar}
            aria-label="Close navigation"
          >
            ×
          </button>
        </div>

        <div className="sidebar-section-label">WORKSPACE</div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          {visibleNavigationItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === "/app/dashboard"}
              onClick={closeSidebar}
              className={({ isActive }) =>
                `sidebar-nav-link ${isActive ? "active" : ""}`
              }
            >
              <span className="sidebar-nav-icon">
                <NavigationIcon name={item.icon} />
              </span>

              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <span className="sidebar-help-icon">?</span>

            <div>
              <strong>Need assistance?</strong>
              <span>Contact your administrator</span>
            </div>
          </div>

          <div className="sidebar-version">FieldOps · v1.0</div>
        </div>
      </aside>

      <div className="main-section">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="menu-button"
              aria-label="Open navigation menu"
              aria-expanded={isSidebarOpen}
              onClick={() =>
                setIsSidebarOpen((previous) => !previous)
              }
            >
              <span />
              <span />
              <span />
            </button>

            <div className="topbar-breadcrumb">
              <span>Workspace</span>
              <span className="breadcrumb-separator">/</span>
              <strong>{currentPage}</strong>
            </div>
          </div>

          <div className="topbar-right">
            {user && user.role !== "CUSTOMER" && <GlobalSearch />}
            <SyncIndicator />
            <Link
              className="notification-link"
              to="/app/notifications"
              aria-label={`Notifications, ${unread} unread`}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M10 21h4" />
              </svg>
              {unread > 0 && <span>{unread > 99 ? "99+" : unread}</span>}
            </Link>
            <Link className="topbar-user" to="/app/profile">
              <div className="user-avatar">{initials}</div>

              <div className="user-details">
                <strong>{user?.name ?? "Loading..."}</strong>
                <span>
                  {user?.role?.replaceAll("_", " ") ?? ""}
                </span>
              </div>
            </Link>

            <button
              type="button"
              className="logout-button"
              onClick={handleLogout}
              disabled={logoutMutation.isPending}
            >
              {logoutMutation.isPending
                ? "Signing out..."
                : "Sign out"}
            </button>
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>
        <Toaster />
      </div>
    </div>
  );
}

export default DashboardLayout;
