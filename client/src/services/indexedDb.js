const DB_NAME = 'netdrop_p2p_db';
const DB_VERSION = 1;
const STORE_TRANSFERS = 'transfers';
const STORE_CHUNKS = 'chunks';

let dbPromise = null;

function openDatabase() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_TRANSFERS)) {
        const transferStore = db.createObjectStore(STORE_TRANSFERS, { keyPath: 'storageKey' });
        transferStore.createIndex('by_status', 'status', { unique: false });
        transferStore.createIndex('by_updated', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_CHUNKS)) {
        const chunkStore = db.createObjectStore(STORE_CHUNKS, {
          keyPath: ['storageKey', 'chunkIndex'],
        });
        chunkStore.createIndex('by_transfer', 'storageKey', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Failed to open IndexedDB'));
    };
  });
  return dbPromise;
}

export function buildTransferStorageKey(direction, transferId, peerId) {
  return `${direction}:${transferId}:${peerId}`;
}

export async function saveTransferState(record) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TRANSFERS, 'readwrite');
    const store = tx.objectStore(STORE_TRANSFERS);
    const payload = {
      ...record,
      updatedAt: Date.now(),
    };
    store.put(payload);
    tx.oncomplete = () => resolve(payload);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getTransferState(storageKey) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TRANSFERS, 'readonly');
    const req = tx.objectStore(STORE_TRANSFERS).get(storageKey);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function listStoredTransfers() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TRANSFERS, 'readonly');
    const req = tx.objectStore(STORE_TRANSFERS).getAll();
    req.onsuccess = () => {
      const rows = (req.result || []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      resolve(rows);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteStoredTransfer(storageKey) {
  const db = await openDatabase();
  await deleteChunksForTransfer(storageKey);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TRANSFERS, 'readwrite');
    tx.objectStore(STORE_TRANSFERS).delete(storageKey);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveChunkData(storageKey, chunkIndex, arrayBuffer) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CHUNKS, 'readwrite');
    tx.objectStore(STORE_CHUNKS).put({
      storageKey,
      chunkIndex,
      data: arrayBuffer,
      byteLength: arrayBuffer.byteLength,
    });
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getReceivedChunkIndices(storageKey) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CHUNKS, 'readonly');
    const index = tx.objectStore(STORE_CHUNKS).index('by_transfer');
    const indices = [];
    let totalBytes = 0;

    const req = index.openCursor(IDBKeyRange.only(storageKey));
    req.onsuccess = (event) => {
      const cursor = event.target.result;
      if (cursor) {
        indices.push(cursor.value.chunkIndex);
        totalBytes += cursor.value.byteLength || 0;
        cursor.continue();
      } else {
        indices.sort((a, b) => a - b);
        resolve({ indices, totalBytes });
      }
    };
    req.onerror = () => reject(req.error);
  });
}

export function computeMissingChunkRanges(totalChunks, receivedIndices) {
  const receivedSet = new Set(receivedIndices);
  const ranges = [];
  let rangeStart = null;

  for (let i = 0; i < totalChunks; i += 1) {
    if (!receivedSet.has(i)) {
      if (rangeStart === null) rangeStart = i;
    } else if (rangeStart !== null) {
      ranges.push([rangeStart, i - 1]);
      rangeStart = null;
    }
  }
  if (rangeStart !== null) {
    ranges.push([rangeStart, totalChunks - 1]);
  }
  return ranges;
}

export function expandChunkRanges(ranges) {
  const list = [];
  for (const [start, end] of ranges || []) {
    for (let i = start; i <= end; i += 1) {
      list.push(i);
    }
  }
  return list;
}

export async function getOrderedChunkBuffers(storageKey, totalChunks) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CHUNKS, 'readonly');
    const index = tx.objectStore(STORE_CHUNKS).index('by_transfer');
    const req = index.getAll(IDBKeyRange.only(storageKey));

    req.onsuccess = () => {
      const rows = req.result || [];
      if (rows.length !== totalChunks) {
        reject(
          new Error(`Expected ${totalChunks} chunks in IndexedDB, found ${rows.length}.`)
        );
        return;
      }
      rows.sort((a, b) => a.chunkIndex - b.chunkIndex);
      const buffers = new Array(totalChunks);
      for (let i = 0; i < totalChunks; i += 1) {
        if (rows[i].chunkIndex !== i) {
          reject(new Error(`Missing chunk index ${i} during reassembly.`));
          return;
        }
        buffers[i] = rows[i].data;
      }
      resolve(buffers);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteChunksForTransfer(storageKey) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CHUNKS, 'readwrite');
    const index = tx.objectStore(STORE_CHUNKS).index('by_transfer');
    const req = index.openKeyCursor(IDBKeyRange.only(storageKey));
    req.onsuccess = (event) => {
      const cursor = event.target.result;
      if (cursor) {
        tx.objectStore(STORE_CHUNKS).delete(cursor.primaryKey);
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllNetDropCache() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_TRANSFERS, STORE_CHUNKS], 'readwrite');
    tx.objectStore(STORE_TRANSFERS).clear();
    tx.objectStore(STORE_CHUNKS).clear();
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getCacheStats() {
  const transfers = await listStoredTransfers();
  let chunkBytes = 0;
  let chunkCount = 0;
  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_CHUNKS, 'readonly');
    const req = tx.objectStore(STORE_CHUNKS).openCursor();
    req.onsuccess = (event) => {
      const cursor = event.target.result;
      if (cursor) {
        chunkCount += 1;
        chunkBytes += cursor.value.byteLength || 0;
        cursor.continue();
      } else {
        resolve();
      }
    };
    req.onerror = () => reject(req.error);
  });

  return {
    transferCount: transfers.length,
    resumableCount: transfers.filter((t) =>
      ['interrupted', 'paused', 'in_progress'].includes(t.status)
    ).length,
    chunkCount,
    chunkBytes,
  };
}
