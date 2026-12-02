import { processPendingOutboxEvents } from "./workers/outbox.worker.js";
import { runMonitoring, purgeExpiredRecords } from "./jobs/monitoring.job.js";
import { generateDueMaintenance } from "./services/maintenance.service.js";

const POLLING_INTERVAL = 5000;
const MONITORING_INTERVAL = 60_000;
const HOUSEKEEPING_INTERVAL = 60 * 60_000;

async function runJob(name: string, job: () => Promise<unknown>): Promise<void> {
  try {
    await job();
  } catch (error) {
    // One failing job must not stop the others.
    console.error(`Background job failed: ${name}`, error);
  }
}

async function startWorker(): Promise<void> {
  console.log("SimpliField background worker started");

  let nextMonitoring = 0;
  let nextHousekeeping = 0;

  while (true) {
    const now = Date.now();

    if (now >= nextMonitoring) {
      nextMonitoring = now + MONITORING_INTERVAL;
      await runJob("sla-monitoring", runMonitoring);
    }

    if (now >= nextHousekeeping) {
      nextHousekeeping = now + HOUSEKEEPING_INTERVAL;
      await runJob("preventive-maintenance", generateDueMaintenance);
      await runJob("retention", purgeExpiredRecords);
    }

    await runJob("outbox", processPendingOutboxEvents);
    await new Promise<void>((resolve) => setTimeout(resolve, POLLING_INTERVAL));
  }
}

void startWorker();
