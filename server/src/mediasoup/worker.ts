import mediasoup from "mediasoup";
import { config } from "../utils/config";

let workers: mediasoup.types.Worker[] = [];
let workerIndex = 0;

export async function initWorkers(): Promise<void> {
  console.log(`initializing ${config.mediasoup.numWorkers} workers...`);

  for (let i = 0; i < config.mediasoup.numWorkers; i++) {
    const worker = await mediasoup.createWorker({
      rtcMinPort: config.mediasoup.worker.rtcMinPort,
      rtcMaxPort: config.mediasoup.worker.rtcMaxPort,
      logLevel: config.mediasoup.worker.logLevel,
      logTags: config.mediasoup.worker.logTags,
    });

    // ✅ TypeScript-safe worker event
    worker.on("died", (error?: Error) => {
      console.error("mediasoup Worker died:\n", error);
      setTimeout(() => process.exit(1), 2000);
    });

    // ✅ Initialize appData counter safely
    (worker as any).appData = { routerCount: 0 }; // Type assertion for custom data

    workers.push(worker);
    console.log(`worker created [pid:${worker.pid}]`);
  }
}

export async function createRouter(): Promise<mediasoup.types.Router> {
  // ✅ TypeScript guard - workers guaranteed populated after initWorkers()
  if (workers.length === 0) {
    throw new Error("Workers not initialized. Call initWorkers() first.");
  }

  const worker = workers[workerIndex++ % workers.length]!;
  const mediaCodecs = config.mediasoup.router.mediaCodecs;

  const router = await worker.createRouter({ mediaCodecs });

  // ✅ Safe appData increment (TypeScript workaround)
  if ((worker as any).appData) {
    (worker as any).appData.routerCount!++;
  }

  console.log(
    `router created [workerPid:${worker.pid}, routerId:${router.id}]`
  );
  return router;
}

export function getWorkerStats() {
  return workers.map((worker, i) => ({
    index: i,
    pid: worker.pid,
    // ✅ Safe appData access with fallback
    routerSlotsUsed:
      ((worker as any).appData as { routerCount?: number } | undefined)
        ?.routerCount || 0,
  }));
}
