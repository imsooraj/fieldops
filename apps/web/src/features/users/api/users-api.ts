import { apiRequest } from "../../../lib/api-client";

import type {
  CreateInvitationDTO,
  CreateInvitationResponse,
  InvitationDTO,
} from "../types/user";

export async function createInvitation(
  payload: CreateInvitationDTO
): Promise<InvitationDTO> {
  try {
    const response =
      await apiRequest<CreateInvitationResponse>(
        "/api/v1/invitations",
        {
          method: "POST",
          body: JSON.stringify(payload),
        }
      );

    return response.data;
  } catch (error) {
    console.error("Failed to create invitation:", error);
    throw error;
  }
}