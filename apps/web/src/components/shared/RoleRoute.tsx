import { Navigate, Outlet } from 'react-router-dom'
import type { UserRole } from '../../features/auth/types/auth'
import { useCurrentUser } from '../../features/auth/hooks/useCurrentUser'
import { PageHeader } from '../ui/Page'

type RoleRouteProps = {
  allowedRoles: UserRole[]
}

// A usability guard only; the API enforces authorization.
function RoleRoute({ allowedRoles }: RoleRouteProps) {
  const { data: user, isPending, isError } = useCurrentUser()

  if (isPending) {
    return <p>Checking permissions...</p>
  }

  if (isError || !user) {
    return <Navigate to="/login" replace />
  }

  if (!allowedRoles.includes(user.role)) {
    return (
      <PageHeader
        eyebrow="403"
        title="Access denied"
        description="Your role does not allow this page."
      />
    )
  }

  return <Outlet />
}

export default RoleRoute
