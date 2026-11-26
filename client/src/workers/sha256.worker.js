import { IncrementalSha256, bytesToHex, sha256Sync } from '../utils/sha256Pure.js';

const SLICE_BYTES = 1024 * 1024; // 1 MB streaming slice keeps memory O(1) for large files

async function computeDigestBytes(buffer) {
  if (self.crypto?.subtle) {
    const digest = await self.crypto.subtle.digest('SHA-256', buffer);
    return new Uint8Array(digest);
  }
  return sha256Sync(new Uint8Array(buffer));
}

self.onmessage = async (event) => {
  const { id, action, payload } = event.data;

  try {
    if (action === 'hash-file') {
      const { file } = payload;
      const hasher = new IncrementalSha256();
      const total = file.size;
      let offset = 0;
      let lastReportedPct = -1;

      if (total === 0) {
        self.postMessage({ id, type: 'progress', progress: 100 });
        self.postMessage({ id, type: 'result', hash: hasher.digestHex() });
        return;
      }

      while (offset < total) {
        const end = Math.min(offset + SLICE_BYTES, total);
        const sliceBuffer = await file.slice(offset, end).arrayBuffer();
        hasher.update(new Uint8Array(sliceBuffer));
        offset = end;

        const pct = Math.min(100, Math.round((offset / total) * 100));
        if (pct !== lastReportedPct) {
          lastReportedPct = pct;
          self.postMessage({ id, type: 'progress', progress: pct });
        }
      }

      self.postMessage({ id, type: 'result', hash: hasher.digestHex() });
      return;
    }

    if (action === 'hash-chunk') {
      const { buffer } = payload;
      const digestBytes = await computeDigestBytes(buffer);
      self.postMessage(
        {
          id,
          type: 'result',
          digest: digestBytes,
          hex: bytesToHex(digestBytes),
        },
        [digestBytes.buffer]
      );
      return;
    }

    if (action === 'hash-parts') {
      const { buffers } = payload;
      const hasher = new IncrementalSha256();
      const total = buffers.length;
      for (let i = 0; i < total; i += 1) {
        hasher.update(new Uint8Array(buffers[i]));
        if (i % 32 === 0 || i === total - 1) {
          const pct = Math.round(((i + 1) / Math.max(total, 1)) * 100);
          self.postMessage({ id, type: 'progress', progress: pct });
        }
      }
      self.postMessage({ id, type: 'result', hash: hasher.digestHex() });
      return;
    }

    throw new Error(`Unknown hash worker action: ${action}`);
  } catch (err) {
    self.postMessage({
      id,
      type: 'error',
      error: err?.message || 'Hashing failed in Web Worker',
    });
  }
};
