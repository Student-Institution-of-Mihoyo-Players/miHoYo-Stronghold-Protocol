// Keep spawnSync's bounded pipes, SIGKILL and child reaping off the lobby event loop.
import { parentPort, workerData } from 'node:worker_threads';
import { probeScript } from './scriptPreflight.js';

for (const job of workerData) {
  const report = probeScript(job);
  parentPort.postMessage({ key: job.key, report });
  if (report.code) break;
}
