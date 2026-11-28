
import type { Response } from "express";

const connectedClients = new Map<string, Set<Response>>();
// Connections that may receive organization-wide events (staff only).
const staffConnections = new Map<Response, string>();

export function addStaffConnection(organizationId: string, response: Response): void {
  staffConnections.set(response, organizationId);
}

export function publishToOrganization(organizationId: string, event: string, data: unknown): void {
  const message = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

  for (const [response, connectionOrganizationId] of staffConnections) {
    if (connectionOrganizationId !== organizationId) continue;

    try {
      response.write(message);
    } catch (error) {
      console.error("Failed to publish SSE event:", error);
      staffConnections.delete(response);
    }
  }
}

export function addSseClient(
  userId: string,
  response: Response
): void {
  try {
    let userConnections = connectedClients.get(userId);

    if (!userConnections) {
      userConnections = new Set<Response>();
      connectedClients.set(userId, userConnections);
    }

    userConnections.add(response);

    console.log(
      `SSE client connected: ${userId}. Connections: ${userConnections.size}`
    );
  } catch (error) {
    console.error("Failed to register SSE client:", error);
    throw error;
  }
}

export function removeSseClient(
  userId: string,
  response: Response
): void {
  try {
    staffConnections.delete(response);

    const userConnections = connectedClients.get(userId);

    if (!userConnections) {
      return;
    }

    userConnections.delete(response);

    if (userConnections.size === 0) {
      connectedClients.delete(userId);
    }

    console.log(`SSE client disconnected: ${userId}`);
  } catch (error) {
    console.error("Failed to remove SSE client:", error);
  }
}

export function publishToUser(
  userId: string,
  event: string,
  data: unknown,
  eventId?: string
): void {
  try {
    const userConnections = connectedClients.get(userId);

    if (!userConnections || userConnections.size === 0) {
      return;
    }

    const serializedData = JSON.stringify(data);

    const message = [
      ...(eventId ? [`id: ${eventId}`] : []),
      `event: ${event}`,
      `data: ${serializedData}`,
      "",
      "",
    ].join("\n");

    for (const response of userConnections) {
      try {
        response.write(message);
      } catch (error) {
        console.error("Failed to publish SSE event:", error);
        removeSseClient(userId, response);
      }
    }
  } catch (error) {
    console.error("Failed to publish SSE message:", error);
  }
}
