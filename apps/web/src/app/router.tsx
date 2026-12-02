import { lazy, Suspense, type ComponentType } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";

import DashboardLayout from "../layouts/DashboardLayout";
import ProtectedRoute from "../components/shared/ProtectedRoute";
import RoleRoute from "../components/shared/RoleRoute";
import LoginPage from "../features/auth/pages/LoginPage";
import DashboardPage from "../features/dashboard/pages/DashboardPage";
import WorkOrdersPage from "../features/work-orders/pages/WorkOrdersPage";
import { rolesFor } from "./navigation";
import type { UserRole } from "../features/auth/types/auth";

// Less frequently used screens are split into their own bundles.
const named = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) =>
  lazy(() => load().then((module) => ({ default: module[name] })));

const account = () => import("../features/auth/pages/AccountPages");
const lists = () => import("../features/directory/pages/DirectoryListPages");
const details = () => import("../features/directory/pages/DirectoryDetailPages");

const AcceptInvitationPage = named(account, "AcceptInvitationPage");
const ResetPasswordPage = named(account, "ResetPasswordPage");
const ProfilePage = named(account, "ProfilePage");
const CustomersPage = named(lists, "CustomersPage");
const SitesPage = named(lists, "SitesPage");
const AssetsPage = named(lists, "AssetsPage");
const CustomerDetailPage = named(details, "CustomerDetailPage");
const SiteDetailPage = named(details, "SiteDetailPage");
const AssetDetailPage = named(details, "AssetDetailPage");
const AnalyticsPage = lazy(() => import("../features/analytics/pages/AnalyticsPage"));
const ImageViewPage = lazy(() => import("../features/gallery/pages/ImageViewPage"));
const NewWorkOrderPage = lazy(() => import("../features/work-orders/pages/NewWorkOrderPage"));
const WorkOrderDetailsPage = lazy(() => import("../features/work-orders/pages/WorkOrderDetailsPage"));
const DispatchBoardPage = lazy(() => import("../features/dispatch/pages/DispatchBoardPage"));
const SchedulePage = lazy(() => import("../features/scheduling/pages/SchedulePage"));
const ReviewQueuePage = lazy(() => import("../features/reviews/pages/ReviewQueuePage"));
const MaintenancePage = lazy(() => import("../features/maintenance/pages/MaintenancePage"));
const ChecklistTemplatesPage = lazy(() => import("../features/inspections/pages/ChecklistTemplatesPage"));
const InventoryPage = lazy(() => import("../features/inventory/pages/InventoryPage"));
const UsersAdminPage = lazy(() => import("../features/users/pages/UsersAdminPage"));
const SettingsPage = lazy(() => import("../features/settings/pages/SettingsPage"));
const NotificationsPage = lazy(() => import("../features/notifications/pages/NotificationsPage"));
const PortalPage = lazy(() => import("../features/portal/pages/PortalPage"));

const guard = (roles: UserRole[]) => <RoleRoute allowedRoles={roles} />;

function AppRouter() {
  return (
    <BrowserRouter>
      <Suspense fallback={<p className="ui-state">Loading…</p>}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/accept-invitation" element={<AcceptInvitationPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          <Route element={<ProtectedRoute />}>
            {/* Full-screen, outside the app shell. */}
            <Route path="/app/gallery/:id" element={<ImageViewPage />} />

            <Route path="/app" element={<DashboardLayout />}>
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="notifications" element={<NotificationsPage />} />

              <Route element={guard(rolesFor("/app/portal"))}>
                <Route path="portal" element={<PortalPage />} />
              </Route>

              <Route element={guard(rolesFor("/app/work-orders"))}>
                <Route path="work-orders" element={<WorkOrdersPage />} />
                <Route path="work-orders/:workOrderId" element={<WorkOrderDetailsPage />} />
                <Route path="schedule" element={<SchedulePage />} />
                <Route path="inventory" element={<InventoryPage />} />
              </Route>

              <Route element={guard(rolesFor("/app/dispatch"))}>
                <Route path="dispatch" element={<DispatchBoardPage />} />
                <Route path="work-orders/new" element={<NewWorkOrderPage />} />
              </Route>

              <Route element={guard(rolesFor("/app/reviews"))}>
                <Route path="reviews" element={<ReviewQueuePage />} />
              </Route>

              <Route element={guard(rolesFor("/app/customers"))}>
                <Route path="customers" element={<CustomersPage />} />
                <Route path="customers/:id" element={<CustomerDetailPage />} />
                <Route path="sites" element={<SitesPage />} />
                <Route path="sites/:id" element={<SiteDetailPage />} />
                <Route path="assets" element={<AssetsPage />} />
                <Route path="assets/:id" element={<AssetDetailPage />} />
                <Route path="maintenance" element={<MaintenancePage />} />
                <Route path="inspections" element={<ChecklistTemplatesPage />} />
                <Route path="analytics" element={<AnalyticsPage />} />
              </Route>

              <Route element={guard(rolesFor("/app/admin/users"))}>
                <Route path="admin/users" element={<UsersAdminPage />} />
              </Route>

              <Route element={guard(rolesFor("/app/admin/settings"))}>
                <Route path="admin/settings" element={<SettingsPage />} />
              </Route>
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/app/dashboard" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default AppRouter;
