export interface AuthContext {
  userId: string;
  organizationId: string;
  role: string;
  // Present only for CUSTOMER portal members.
  customerId: string | null;
}
