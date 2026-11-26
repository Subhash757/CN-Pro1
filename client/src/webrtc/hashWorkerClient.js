import { bytesToHex, sha256Sync } from '../utils/sha256Pure.js';

let workerInstance = null;
let jobCounter = 0;
const pendingJobs = new Map();

function getWorker() {
  if (workerInstance) return workerInstance;
  if (typeof Worker === 'undefined') return null;

  workerInstance = new Worker(new URL('../workers/sha256.worker.js', import.meta.url), {
    type: 'module',
  });

  workerInstance.onmessage = (event) => {
    const { id, type, progress, hash, digest, hex, error } = event.data;
    const job = pendingJobs.get(id);
    if (!job) return;

    if (type === 'progress') {
      job.onProgress?.(progress);
      return;
    }

    pendingJobs.delete(id);
    if (type === 'error') {
      job.reject(new Error(error || 'Worker hashing error'));
    } else if (type === 'result') {
      job.resolve(hash ? { hash } : { digest, hex });
    }
  };

  workerInstance.onerror = (err) => {
    for (const job of pendingJobs.values()) {
      job.reject(new Error(err?.message || 'Hash Web Worker crashed'));
    }
    pendingJobs.clear();
    workerInstance = null;
  };

  return workerInstance;
}

function runJob(action, payload, onProgress, transferables = []) {
  const worker = getWorker();
  if (!worker) {
    return Promise.reject(new Error('Web Workers are unavailable in this environment.'));
  }
  jobCounter += 1;
  const id = `job-${jobCounter}`;

  return new Promise((resolve, reject) => {
    pendingJobs.set(id, { resolve, reject, onProgress });
    worker.postMessage({ id, action, payload }, transferables);
  });
}

export async function hashFileInWorker(file, onProgress) {
  const result = await runJob('hash-file', { file }, onProgress);
  return result.hash;
}

export async function hashChunkBytes(arrayBuffer) {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', arrayBuffer);
    return new Uint8Array(digest);
  }
  return sha256Sync(new Uint8Array(arrayBuffer));
}

export async function verifyChunkDigest(arrayBuffer, expectedBytes) {
  const actual = await hashChunkBytes(arrayBuffer);
  if (actual.length !== expectedBytes.length) return false;
  for (let i = 0; i < actual.length; i += 1) {
    if (actual[i] !== expectedBytes[i]) return false;
  }
  return true;
}

export async function hashOrderedBuffersInWorker(buffers, onProgress) {
  // Clone views into transferable buffers or fall back safely if shared
  const result = await runJob('hash-parts', { buffers }, onProgress);
  return result.hash;
}

export function formatHashPreview(hex) {
  if (!hex || hex.length < 16) return hex || '—';
  return `${hex.slice(0, 10)}...${hex.slice(-8)}`;
}

export { bytesToHex };
