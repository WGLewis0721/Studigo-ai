import assert from "node:assert/strict";
import { test } from "node:test";
import type { StudyPack } from "./study-pack";
import { clearPacks, getPack, isStoredPack, listPacks, packId, removePack, savePack, toStoredPack } from "./study-pack-store";

const ROOM = "6f1c2a4e-9b3d-4f5a-8c7e-1a2b3c4d5e6f";

function pack(overrides: Partial<StudyPack> = {}): StudyPack {
  return {
    version: 1,
    roomId: ROOM,
    classTitle: "Biology",
    subject: null,
    testDate: "2026-12-30",
    days: [1, 3, 5],
    minutes: 30,
    createdAt: "2026-12-24T10:00:00.000Z",
    sessions: [],
    misses: [],
    topics: [],
    ...overrides
  };
}

type Row = Record<string, unknown> & { id?: string };

/** A small in-memory stand-in for IndexedDB: enough for open, put, get, getAll, delete, clear. */
function fakeIndexedDb() {
  const databases = new Map<string, Map<string, Map<string, Row>>>();
  const later = (work: () => void) => queueMicrotask(work);
  return {
    open(name: string) {
      const request: Record<string, unknown> & { result?: unknown } = {};
      later(() => {
        const fresh = !databases.has(name);
        const stores = databases.get(name) ?? new Map<string, Map<string, Row>>();
        databases.set(name, stores);
        const db = {
          objectStoreNames: { contains: (store: string) => stores.has(store) },
          createObjectStore: (store: string) => { stores.set(store, new Map()); },
          transaction: (store: string) => {
            const data = stores.get(store)!;
            const pending: Array<() => void> = [];
            const requests: Array<{ result?: unknown }> = [];
            const transaction: Record<string, unknown> & { error?: unknown } = {
              objectStore: () => {
                const schedule = (run: () => unknown) => {
                  const req: { result?: unknown } = {};
                  requests.push(req);
                  pending.push(() => { req.result = run(); });
                  return req;
                };
                return {
                  put: (value: Row) => schedule(() => { data.set(String(value.id), value); return value.id; }),
                  get: (key: string) => schedule(() => data.get(key)),
                  getAll: () => schedule(() => [...data.values()]),
                  delete: (key: string) => schedule(() => { data.delete(key); return undefined; }),
                  clear: () => schedule(() => { data.clear(); return undefined; })
                };
              }
            };
            later(() => {
              pending.forEach((run) => run());
              setTimeout(() => (transaction.oncomplete as (() => void) | undefined)?.(), 0);
            });
            return transaction;
          }
        };
        request.result = db;
        if (fresh) (request.onupgradeneeded as (() => void) | undefined)?.();
        (request.onsuccess as (() => void) | undefined)?.();
      });
      return request;
    }
  };
}

test("packId and toStoredPack key a pack by room, days and minutes", () => {
  assert.equal(packId(ROOM, [1, 3, 5], 30), `${ROOM}:1,3,5:30`);
  const stored = toStoredPack(pack(), "2026-12-24T11:00:00.000Z");
  assert.equal(stored.id, `${ROOM}:1,3,5:30`);
  assert.equal(stored.classTitle, "Biology");
  assert.equal(isStoredPack(stored), true);
});

test("isStoredPack rejects a record whose id or pack is wrong", () => {
  const stored = toStoredPack(pack(), "2026-12-24T11:00:00.000Z");
  assert.equal(isStoredPack({ ...stored, id: "other" }), false);
  assert.equal(isStoredPack({ ...stored, pack: { version: 2 } }), false);
  assert.equal(isStoredPack({ ...stored, savedAt: 5 }), false);
  assert.equal(isStoredPack(null), false);
});

test("save, list, get, remove and clear work on the device store", async () => {
  Object.assign(globalThis, { indexedDB: fakeIndexedDb() });
  await savePack(pack(), "2026-12-24T11:00:00.000Z");
  await savePack(pack({ days: [0, 6] }), "2026-12-24T12:00:00.000Z");
  const listed = await listPacks();
  assert.deepEqual(listed.map((row) => row.days), [[0, 6], [1, 3, 5]]);
  const one = await getPack(`${ROOM}:1,3,5:30`);
  assert.equal(one?.savedAt, "2026-12-24T11:00:00.000Z");
  await removePack(`${ROOM}:1,3,5:30`);
  assert.equal(await getPack(`${ROOM}:1,3,5:30`), null);
  assert.equal((await listPacks()).length, 1);
  await clearPacks();
  assert.deepEqual(await listPacks(), []);
});
