
import { Client } from "pg";

import { prisma } from "../config/database.js";
import { publishToOrganization, publishToUser } from "./sse.service.js";

const CHANNEL = "fieldops_events";
const RECONNECT_DELAY_MS = 5000;

interface NotificationEvent {
  userId: string;
  notificationId: string;
}

let listener: Client | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let isStopping = false;
let startPromise: Promise<void> | null = null;

const processNotificationEvent = async (
  payload: string
): Promise<void> => {
  try {
    const message = JSON.parse(payload) as NotificationEvent & {
      kind?: string;
      organizationId?: string;
      workOrderId?: string;
    };

    if (message.kind === "work-order" && message.organizationId) {
      publishToOrganization(message.organizationId, "work-order", {
        workOrderId: message.workOrderId,
      });
      return;
    }

    const event: NotificationEvent = message;

    if (
      typeof event.userId !== "string" ||
      typeof event.notificationId !== "string"
    ) {
      console.error("Invalid PostgreSQL notification payload");
      return;
    }

    const notification = await prisma.notification.findFirst({
      where: {
        id: event.notificationId,
        userId: event.userId,
      },
    });

    if (!notification) {
      return;
    }

    publishToUser(
      event.userId,
      "notification",
      notification,
      notification.id
    );
  } catch (error) {
    console.error("Failed to process PostgreSQL event:", error);
  }
};

const scheduleReconnect = (): void => {
  if (isStopping || reconnectTimer) {
    return;
  }

  console.log(
    `PostgreSQL listener reconnecting in ${RECONNECT_DELAY_MS}ms...`
  );

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;

    void startPostgresEventListener().catch((error) => {
      console.error("PostgreSQL listener reconnection failed:", error);
      scheduleReconnect();
    });
  }, RECONNECT_DELAY_MS);
};

export async function startPostgresEventListener(): Promise<void> {
  if (isStopping || listener) {
    return;
  }

  if (startPromise) {
    return startPromise;
  }

  startPromise = (async () => {
    let client: Client | null = null;

    try {
      const connectionString = process.env.DATABASE_URL;

      if (!connectionString) {
        throw new Error("DATABASE_URL is not configured");
      }

      client = new Client({ connectionString });

      client.on("notification", (message) => {
        if (
          message.channel !== CHANNEL ||
          !message.payload
        ) {
          return;
        }

        void processNotificationEvent(message.payload);
      });

      client.on("error", (error) => {
        console.error("PostgreSQL event listener error:", error);

        if (listener === client) {
          listener = null;
          scheduleReconnect();
        }
      });

      client.on("end", () => {
        if (listener === client) {
          listener = null;
          console.error("PostgreSQL listener connection ended.");
          scheduleReconnect();
        }
      });

      await client.connect();
      await client.query(`LISTEN ${CHANNEL}`);

      if (isStopping) {
        await client.end();
        return;
      }

      listener = client;

      console.log(`Listening for PostgreSQL events: ${CHANNEL}`);
    } catch (error) {
      if (client) {
        try {
          await client.end();
        } catch (closeError) {
          console.error(
            "Failed to close PostgreSQL listener client:",
            closeError
          );
        }
      }

      throw error;
    }
  })();

  try {
    await startPromise;
  } finally {
    startPromise = null;
  }
}

export async function stopPostgresEventListener(): Promise<void> {
  try {
    isStopping = true;

    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    const client = listener;
    listener = null;

    if (client) {
      await client.end();
    }

    console.log("PostgreSQL event listener stopped");
  } catch (error) {
    console.error("Failed to stop PostgreSQL event listener:", error);
  }
}
