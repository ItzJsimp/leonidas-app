import { randomUUID } from "~/lib/utils";

/**
 * Dictations of this browser that are not written yet. Each second of audio is saved while the user
 * talks, so a closed tab, a dead battery or a lost connection keeps the words. A take leaves the
 * vault when its text is in the composer or the user dismisses it.
 *
 * The page that records a take holds a web lock on it. The browser frees the lock when the page
 * dies, so a take without a lock is an unfinished one.
 */
const DATABASE_NAME = "leonidas:voice-takes";
const STORE_NAME = "chunks";
const MAX_AGE_MS = 30 * 24 * 60 * 60_000;

/** `[take id, part, chunk]`, so one key range holds a take in spoken order. */
type ChunkKey = [string, number, number];

export interface KeptTake {
  /** Save one chunk of a recorder part. It never throws: the take also lives in memory. */
  readonly save: (part: number, chunk: Blob) => void;
  /** The take is done or unwanted: delete its audio. */
  readonly discard: () => Promise<void>;
  /** Keep the audio, and let another composer offer it. */
  readonly release: () => void;
}

export interface UnfinishedTake extends KeptTake {
  readonly parts: readonly Blob[];
}

let database: Promise<IDBDatabase> | undefined;

function openDatabase() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.addEventListener("upgradeneeded", () => request.result.createObjectStore(STORE_NAME));
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => {
      database = undefined;
      reject(request.error);
    });
  }));
}

async function withStore<A>(
  mode: IDBTransactionMode,
  use: (store: IDBObjectStore) => IDBRequest<A>,
): Promise<A> {
  const transaction = (await openDatabase()).transaction(STORE_NAME, mode);
  const request = use(transaction.objectStore(STORE_NAME));
  await new Promise<void>((resolve, reject) => {
    transaction.addEventListener("complete", () => resolve());
    transaction.addEventListener("abort", () => reject(transaction.error));
  });
  return request.result;
}

const supported = () => Boolean(globalThis.indexedDB && globalThis.navigator?.locks);
const lockName = (id: string) => `leonidas:voice-take:${id}`;
/** An array sorts after every string and number, so `[id, []]` ends the range of one take. */
const rangeOf = (id: string) => IDBKeyRange.bound([id], [id, []]);
const deleteTake = (id: string) => withStore("readwrite", (store) => store.delete(rangeOf(id)));

function handle(id: string, release: () => void): KeptTake {
  let writes: Promise<unknown> = Promise.resolve();
  let chunks = 0;
  let dropped = false;
  return {
    save: (part, chunk) => {
      if (dropped || chunk.size === 0) return;
      const key: ChunkKey = [id, part, chunks++];
      writes = writes
        .then(() => withStore("readwrite", (store) => store.put(chunk, key)))
        // No space or a private window: the take goes on in memory.
        .catch(() => {});
    },
    discard: async () => {
      dropped = true;
      await writes;
      await deleteTake(id).catch(() => {});
      release();
    },
    release,
  };
}

/** Start to keep a new take. */
export function keepTake(): KeptTake {
  if (!supported()) return { save: () => {}, discard: async () => {}, release: () => {} };
  const id = `${Date.now()}-${randomUUID()}`;
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  void navigator.locks.request(lockName(id), () => held).catch(() => {});
  return handle(id, release);
}

async function readParts(id: string): Promise<Blob[]> {
  const [keys, chunks] = await Promise.all([
    withStore("readonly", (store) => store.getAllKeys(rangeOf(id))),
    withStore<Blob[]>("readonly", (store) => store.getAll(rangeOf(id))),
  ]);
  const parts = new Map<number, Blob[]>();
  chunks.forEach((chunk, index) => {
    const part = (keys[index] as ChunkKey)[1];
    parts.set(part, [...(parts.get(part) ?? []), chunk]);
  });
  return [...parts.values()].map((list) => new Blob(list, { type: list[0]!.type }));
}

/**
 * The newest take that no page works on. When every take is still in use, it waits until one is
 * free: a composer that closes in the middle of a take hands it to the next one. Null: no takes.
 */
export async function claimUnfinishedTake(signal: AbortSignal): Promise<UnfinishedTake | null> {
  if (!supported()) return null;
  const keys = (await withStore("readonly", (store) => store.getAllKeys())) as ChunkKey[];
  const ids = [...new Set(keys.map(([id]) => id))].sort().toReversed();
  const expired = ids.filter((id) => Date.now() - Number.parseInt(id, 10) > MAX_AGE_MS);
  await Promise.all(expired.map(deleteTake));
  const waiting = ids.filter((id) => !expired.includes(id));
  if (waiting.length === 0 || signal.aborted) return null;
  const others = new AbortController();
  signal.addEventListener("abort", () => others.abort(), { once: true });
  return new Promise((resolve) => {
    let claimed = false;
    const requests = waiting.map((id) =>
      navigator.locks
        .request(lockName(id), { signal: others.signal }, async () => {
          // No parts: the page that held the lock finished its take.
          const parts = await readParts(id);
          if (claimed || signal.aborted || parts.length === 0) return;
          claimed = true;
          others.abort();
          await new Promise<void>((release) => resolve({ ...handle(id, release), parts }));
        })
        .catch(() => {}),
    );
    void Promise.all(requests).then(() => resolve(null));
  });
}
