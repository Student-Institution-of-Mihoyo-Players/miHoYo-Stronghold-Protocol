// C1 registration preflight (DESIGN §32.10); no author imports in the lobby.
import { Worker } from 'node:worker_threads';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { canonicalJson } from '../../shared/plugins/identity.js';
import { nodeSha256 } from './identity.js';
import { sandboxProcessOptions } from '../match/host/childHost.js';

// [ASSUMED] One uncached probe — the child's start (the engine, and SES for a sandboxed script) and
// the plugin's setup — may take SCRIPT_PROBE_TIMEOUT_MS before SIGKILL; results (failures too) are kept, 256 per registry,
// including per-plugin settings. 1 s killed honest sandboxed plugins under load (the child
// alone needed more), so the default is 5 s; SP_SCRIPT_PROBE_MS (500–60000) sets it for a slow or a busy server.
const probeEnv = Number.parseInt(process.env.SP_SCRIPT_PROBE_MS ?? '', 10);
export const SCRIPT_PROBE_TIMEOUT_MS =
  Number.isInteger(probeEnv) && probeEnv >= 500 && probeEnv <= 60000 ? probeEnv : 5000;
const caches = new WeakMap();
const failure = (message) => ({ code: 'PLUGIN_SCRIPT_CHECK', message });

const running = new WeakSet();

export function probeScript({ script, part, settings }) {
  let report;
  const { execArgv = [], ...processOptions } = script.execution === 'sandbox' ? sandboxProcessOptions(128) : {};
  const probe = spawnSync(
    process.execPath,
    [...execArgv, fileURLToPath(new URL('./scriptProbe.js', import.meta.url))],
    {
      ...processOptions,
      input: JSON.stringify({
        scripts: [script],
        hashInput: { plugins: [part], settings: { [script.id]: settings } },
      }),
      encoding: 'utf8',
      timeout: SCRIPT_PROBE_TIMEOUT_MS,
      killSignal: 'SIGKILL',
      maxBuffer: 8 * 1024 * 1024,
      stdio: ['pipe', 'ignore', 'pipe', 'pipe'],
    },
  );
  // spawnSync waits/reaps the child before returning, including after timeout's SIGKILL.
  // A report written before a later hang is not success: status/error/signal must agree.
  try {
    report = JSON.parse(probe.output?.[3]);
  } catch {
    report = failure('script setup failed');
  }
  if (probe.error || probe.signal)
    report = failure(
      probe.error?.code === 'ETIMEDOUT'
        ? `script setup exceeded ${SCRIPT_PROBE_TIMEOUT_MS} ms; child terminated (${probe.signal}); a slow or busy server can raise SP_SCRIPT_PROBE_MS`
        : 'script setup process failed: ' + (probe.error?.message || probe.signal),
    );
  else if (probe.status !== 0 && !report?.code) report = failure('script setup failed');
  if (
    !report?.code &&
    (!Array.isArray(report?.registrations) ||
      report.registrations.some((r) => typeof r?.key !== 'string' || r.pluginId !== script.id))
  )
    report = failure('invalid script registration report');

  return report;
}

function remember(cache, key, report) {
  cache.delete(key);
  cache.set(key, report);
  if (cache.size > 256) cache.delete(cache.keys().next().value);
}

// One cold batch per registry bounds child processes even when many rooms change sets together.
function warm(registry, cache, jobs) {
  running.add(registry);
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./scriptProbeWorker.js', import.meta.url), { workerData: jobs, execArgv: [] });
    worker.on('message', ({ key, report }) => remember(cache, key, report));
    worker.once('error', reject);
    worker.once('exit', (code) => (code ? reject(new Error('script probe worker exited: ' + code)) : resolve()));
  }).finally(() => running.delete(registry));
}

export function preflightScripts(registry, scripts, hashInput, probeMode = 'sync') {
  const cache = caches.get(registry) ?? new Map();
  caches.set(registry, cache);
  const jobs = scripts.map((script) => {
    const part = hashInput.plugins.find((p) => p.id === script.id);
    const settings = hashInput.settings[script.id];
    // Settings and actual descriptor bytes matter even when a CLI test has an absent or stale lock.
    const key = canonicalJson([script.id, script.hash, part.files['@script'], nodeSha256(canonicalJson(settings))]);
    return { script, part, settings, key };
  });
  const owners = new Map();
  for (const job of jobs) {
    let report = cache.get(job.key);
    if (!report) {
      if (probeMode !== 'sync') {
        if (probeMode === 'cached' || running.has(registry))
          return { code: 'PLUGIN_BUSY', message: 'script checks in progress or selection changed; retry' };
        // Keep hits recent so the batch cannot evict its own inputs.
        for (const { key } of jobs) if (cache.has(key)) remember(cache, key, cache.get(key));
        return {
          pending: warm(
            registry,
            cache,
            jobs.filter((j) => !cache.has(j.key)),
          ),
        };
      }
      report = probeScript(job);
      remember(cache, job.key, report);
    }
    if (report.code) return report;
    for (const { key, pluginId } of report.registrations) {
      if (owners.has(key))
        return {
          code: 'PLUGIN_SCRIPT_CONFLICT',
          message: `${key}: ${owners.get(key)} and ${pluginId} both register this id`,
        };
      owners.set(key, pluginId);
    }
  }
  return null;
}
