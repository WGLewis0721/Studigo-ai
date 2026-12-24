import { isStudyPack, type StudyPack } from "./study-pack";

const DB_NAME = "studigo-packs";
const STORE = "packs";
const DB_VERSION = 1;

export type StoredPack = {
  id: string;
  roomId: string;
  classTitle: string;
  testDate: string | null;
  days: number[];
  minutes: number;
  savedAt: string;
  pack: StudyPack;
};

export function packId(roomId: string, days: number[], minutes: number): string {
  return `${roomId}:${days.join(",")}:${minutes}`;
}

export function toStoredPack(pack: StudyPack, savedAt: string): StoredPack {
  return {
    id: packId(pack.roomId, pack.days, pack.minutes),
    roomId: pack.roomId,
    classTitle: pack.classTitle,
    testDate: pack.testDate,
    days: pack.days,
    minutes: pack.minutes,
    savedAt,
    pack
  };
}

export function isStoredPack(value: unknown): value is StoredPack {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<StoredPack>;
  return typeof record.savedAt === "string"
    && isStudyPack(record.pack)
    && record.id === packId(record.pack.roomId, record.pack.days, record.pack.minutes);
}

let database: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("This device cannot keep a pack offline."));
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      database = null;
      reject(new Error("Could not open offline storage on this device."));
    };
  });
  return database;
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = work(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error ?? new Error("Offline storage failed."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Offline storage was interrupted."));
  });
}

export async function savePack(pack: StudyPack, savedAt: string = new Date().toISOString()): Promise<void> {
  await run("readwrite", (store) => store.put(toStoredPack(pack, savedAt)));
}

/** Newest first. A record that no longer has the expected shape is skipped, not shown. */
export async function listPacks(): Promise<StoredPack[]> {
  const rows = await run("readonly", (store) => store.getAll());
  return rows.filter(isStoredPack).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function getPack(id: string): Promise<StoredPack | null> {
  const row: unknown = await run("readonly", (store) => store.get(id));
  return isStoredPack(row) ? row : null;
}

export async function removePack(id: string): Promise<void> {
  await run("readwrite", (store) => store.delete(id));
}

/** Asks the service worker to store the reader itself. False means a saved pack will not open without internet. */
export async function keepPackPage(wait = 15_000): Promise<boolean> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return false;
  const late = new Promise<false>((resolve) => setTimeout(() => resolve(false), wait));
  const kept = navigator.serviceWorker.ready.then((registration) => new Promise<boolean>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = (event) => resolve(event.data === true);
    registration.active?.postMessage("keep-pack-page", [channel.port2]);
  })).catch(() => false);
  return Promise.race([kept, late]);
}

/** Called at sign-out, so no pack outlives the account on this device. */
export async function clearPacks(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  await run("readwrite", (store) => store.clear());
}
