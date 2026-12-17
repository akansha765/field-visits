import type { Outcome, SendVisit, Visit, VisitPayload } from './types';

/**
 * The heart of the app: saves visits on the phone first, then syncs them.
 *
 * Rules it keeps:
 *  1. A visit is written to storage before the form is told "saved".
 *  2. A visit is only marked synced after the server has said yes.
 *  3. "Sending" is never stored, so a crash mid-send leaves the visit waiting, not stuck.
 *
 * It knows nothing about React or the real network, so the tests can drive it directly.
 */

/** The part of AsyncStorage we use. */
export type Storage = {
  getAllKeys(): Promise<readonly string[]>;
  multiGet(keys: readonly string[]): Promise<readonly (readonly [string, string | null])[]>;
  setItem(key: string, value: string): Promise<void>;
};

export type VisitLogState = {
  visits: readonly Visit[]; // newest first
  sendingId: string | null;
  online: boolean;
};

const KEY_PREFIX = 'visit:';
export const SEND_TIMEOUT_MS = 15_000;

/** 2s, 4s, 8s ... capped at 1 minute. */
export function retryDelay(failedAttempts: number): number {
  return Math.min(1000 * 2 ** failedAttempts, 60_000);
}

export class VisitLog {
  private state: VisitLogState = { visits: [], sendingId: null, online: true };
  private listeners = new Set<() => void>();
  private currentPass: Promise<void> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private storage: Storage,
    private send: SendVisit,
    private newId: () => string,
  ) {}

  // --- for React's useSyncExternalStore ---

  getState = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  // --- visits ---

  async load(): Promise<void> {
    const keys = (await this.storage.getAllKeys()).filter((key) => key.startsWith(KEY_PREFIX));
    const visits: Visit[] = [];
    for (const [key, json] of await this.storage.multiGet(keys)) {
      try {
        if (json) visits.push(JSON.parse(json));
      } catch {
        // One unreadable record must not hide the rest. It is left in storage, not deleted.
        console.warn(`Could not read ${key}`);
      }
    }
    visits.sort((a, b) => b.visitedAt - a.visitedAt);
    this.update({ visits });
    void this.sync();
  }

  /** Resolves once the visit is safely on the phone. Rejects if it could not be saved. */
  async add(input: { shopName: string; outcome: Outcome; note: string }): Promise<void> {
    const visit: Visit = {
      id: this.newId(),
      shopName: input.shopName.trim(),
      outcome: input.outcome,
      note: input.note.trim(),
      visitedAt: Date.now(),
      synced: false,
      failedAttempts: 0,
      nextAttemptAt: 0,
    };
    await this.write(visit);
    this.update({ visits: [visit, ...this.state.visits] });
    void this.sync(); // in the background: the agent never waits for the network
  }

  // --- sync ---

  setOnline(online: boolean): void {
    if (online === this.state.online) return;
    this.update({ online });
    if (online) void this.retryNow();
    else clearTimeout(this.retryTimer);
  }

  /** Send everything that is due. Only one pass runs at a time. */
  sync(): Promise<void> {
    this.currentPass ??= this.runPass().finally(() => {
      this.currentPass = null;
      this.scheduleNextPass();
    });
    return this.currentPass;
  }

  /** Forget the waiting times and try now, e.g. when the signal comes back. */
  retryNow(): Promise<void> {
    this.update({
      visits: this.state.visits.map((v) => (v.synced ? v : { ...v, nextAttemptAt: 0 })),
    });
    return this.sync();
  }

  private async runPass(): Promise<void> {
    // Look again after every send, so visits logged during a pass are picked up too.
    for (let visit = this.nextDue(); visit; visit = this.nextDue()) {
      await this.sendOne(visit);
    }
  }

  /** Oldest visit that is waiting and allowed to be tried now. */
  private nextDue(): Visit | undefined {
    if (!this.state.online) return undefined;
    return this.state.visits.findLast((v) => !v.synced && v.nextAttemptAt <= Date.now());
  }

  private async sendOne(visit: Visit): Promise<void> {
    this.update({ sendingId: visit.id });
    let result: Visit;
    try {
      await withTimeout(this.send(toPayload(visit)), SEND_TIMEOUT_MS);
      result = { ...visit, synced: true };
      await this.write(result);
    } catch {
      // Also covers "sent, but could not store that it was sent": we send it again,
      // and the server recognises the id.
      const failedAttempts = visit.failedAttempts + 1;
      const nextAttemptAt = Date.now() + retryDelay(failedAttempts);
      result = { ...visit, failedAttempts, nextAttemptAt };
      // If this write fails the stored copy is simply older, and still waiting.
      await this.write(result).catch(() => {});
    }
    this.update({
      sendingId: null,
      visits: this.state.visits.map((v) => (v.id === result.id ? result : v)),
    });
  }

  private scheduleNextPass(): void {
    clearTimeout(this.retryTimer);
    const waiting = this.state.visits.filter((v) => !v.synced);
    if (!this.state.online || waiting.length === 0) return;
    const next = Math.min(...waiting.map((v) => v.nextAttemptAt));
    this.retryTimer = setTimeout(() => void this.sync(), Math.max(0, next - Date.now()));
  }

  // --- helpers ---

  /** One key per visit, so writing one visit can never damage another. */
  private write(visit: Visit): Promise<void> {
    return this.storage.setItem(KEY_PREFIX + visit.id, JSON.stringify(visit));
  }

  private update(change: Partial<VisitLogState>): void {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }
}

function toPayload({ id, shopName, outcome, note, visitedAt }: Visit): VisitPayload {
  return { id, shopName, outcome, note, visitedAt };
}

/** On a weak signal a request can hang forever. Without this it would block the queue. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
