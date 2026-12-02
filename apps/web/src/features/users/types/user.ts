import type { UserRole } from "../../auth/types/auth";

export type InvitationRole = UserRole;

export interface CreateInvitationDTO {
  email: string;
  role: InvitationRole;
  customerId?: string;
}

export interface InvitationDTO {
  id: string;
  email: string;
  role: InvitationRole;
  expiresAt: string;
  emailSent: boolean;
  // Present when the server has no email delivery configured.
  acceptUrl: string | null;
}

export interface CreateInvitationResponse {
  success: boolean;
  message: string;
  data: InvitationDTO;
}