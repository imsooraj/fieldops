import app from "./app.js";
import {
  startPostgresEventListener,
  stopPostgresEventListener,
} from "./services/postgres-events.service.js";
import { prisma } from "./config/database.js";

const PORT = Number(process.env.PORT) || 5000;

const startServer = async (): Promise<void> => {
  try {
    await startPostgresEventListener();

    const server = app.listen(PORT, () => {
      console.log(`SimpliField API running on http://localhost:${PORT}`);
    });

    server.on("error", (error) => {
      console.error("HTTP server error:", error);
    });

    const shutdown = async (signal: string): Promise<void> => {
      console.log(`${signal} received. Shutting down SimpliField API...`);

      try {
        await new Promise<void>((resolve, reject) => {
          server.close((error) => {
            if (error) {
              reject(error);
              return;
            }

            resolve();
          });
        });

        await stopPostgresEventListener();
        await prisma.$disconnect();

        console.log("SimpliField API shut down successfully.");
        process.exit(0);
      } catch (error) {
        console.error("Error during server shutdown:", error);
        process.exit(1);
      }
    };

    process.once("SIGINT", () => {
      void shutdown("SIGINT");
    });

    process.once("SIGTERM", () => {
      void shutdown("SIGTERM");
    });
  } catch (error) {
    console.error("Failed to start SimpliField API:", error);
    process.exitCode = 1;
  }
};

void startServer();
