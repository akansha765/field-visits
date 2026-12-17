import { splitByDay } from '../src/day';
import { FakeServer } from '../src/fakeServer';
import type { SendVisit, Visit, VisitPayload } from '../src/types';
import { retryDelay, SEND_TIMEOUT_MS, VisitLog, type Storage } from '../src/visitLog';

// Fake timers also control Date.now(), so hours of retries run instantly.
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

/** The phone's disk. Giving the same one to a new VisitLog is an app restart. */
function fakeDisk() {
  const data = new Map<string, string>();
  const disk: Storage = {
    getAllKeys: async () => [...data.keys()],
    multiGet: async (keys) => keys.map((key) => [key, data.get(key) ?? null] as const),
    setItem: async (key, value) => void data.set(key, value),
  };
  return { disk, data };
}

let nextId = 0;
const open = (disk: Storage, send: SendVisit) => new VisitLog(disk, send, () => `id-${++nextId}`);
const visit = (shopName: string) => ({ shopName, outcome: 'Order placed' as const, note: '' });
const settle = () => jest.advanceTimersByTimeAsync(0);
const statuses = (log: VisitLog) =>
  Object.fromEntries(log.getState().visits.map((v) => [v.shopName, v.synced]));

test('a visit logged with no signal survives a restart, then syncs when signal returns', async () => {
  const { disk } = fakeDisk();
  const send = jest.fn(async () => {});

  const before = open(disk, send);
  before.setOnline(false);
  await before.add(visit('Corner Store'));
  expect(send).not.toHaveBeenCalled();

  const after = open(disk, send);
  after.setOnline(false);
  await after.load();
  expect(statuses(after)).toEqual({ 'Corner Store': false });

  after.setOnline(true);
  await settle();
  expect(statuses(after)).toEqual({ 'Corner Store': true });

  const later = open(disk, send);
  await later.load();
  expect(statuses(later)).toEqual({ 'Corner Store': true });
  expect(send).toHaveBeenCalledTimes(1);
});

test('a failed send is retried after a growing delay, until it works', async () => {
  const send = jest
    .fn<Promise<void>, [VisitPayload]>()
    .mockRejectedValueOnce(new Error('500'))
    .mockRejectedValueOnce(new Error('500'))
    .mockResolvedValue();
  const log = open(fakeDisk().disk, send);

  await log.add(visit('Corner Store'));
  await settle();
  expect(send).toHaveBeenCalledTimes(1);
  expect(log.getState().visits[0]).toMatchObject({ synced: false, failedAttempts: 1 });

  await jest.advanceTimersByTimeAsync(retryDelay(1) - 1);
  expect(send).toHaveBeenCalledTimes(1); // not too early
  await jest.advanceTimersByTimeAsync(1);
  expect(send).toHaveBeenCalledTimes(2);

  await jest.advanceTimersByTimeAsync(retryDelay(2));
  expect(send).toHaveBeenCalledTimes(3);
  expect(log.getState().visits[0].synced).toBe(true);

  await jest.advanceTimersByTimeAsync(3_600_000);
  expect(send).toHaveBeenCalledTimes(3); // and then it stops
});

test('the retry delay grows but never passes a minute', () => {
  expect([1, 2, 3, 4, 50].map(retryDelay)).toEqual([2000, 4000, 8000, 16000, 60000]);
});

test('when signal returns, it retries at once instead of waiting out the delay', async () => {
  let working = false;
  const send = jest.fn(async () => {
    if (!working) throw new Error('down');
  });
  const log = open(fakeDisk().disk, send);
  await log.add(visit('Corner Store'));
  await jest.advanceTimersByTimeAsync(120_000); // now about a minute between tries

  log.setOnline(false);
  const callsBefore = send.mock.calls.length;
  await jest.advanceTimersByTimeAsync(600_000);
  expect(send).toHaveBeenCalledTimes(callsBefore); // no pointless tries with no signal

  working = true;
  log.setOnline(true);
  await settle();
  expect(statuses(log)).toEqual({ 'Corner Store': true });
});

test('if the server saved it but the reply was lost, the retry does not create a duplicate', async () => {
  const rolls = [0.3, 0.9]; // reply lost, then success
  const server = new FakeServer(() => rolls.shift()!, 100);
  const log = open(fakeDisk().disk, server.receive);

  await log.add(visit('Corner Store'));
  await jest.advanceTimersByTimeAsync(100);
  expect(server.received.size).toBe(1);
  expect(statuses(log)).toEqual({ 'Corner Store': false });

  await jest.advanceTimersByTimeAsync(retryDelay(1) + 100);
  expect(statuses(log)).toEqual({ 'Corner Store': true });
  expect(server.received.size).toBe(1);
});

test('one visit that keeps failing does not block the others', async () => {
  const log = open(fakeDisk().disk, async ({ shopName }) => {
    if (shopName === 'Bad') throw new Error('500');
  });
  log.setOnline(false);
  await log.add(visit('Bad'));
  await log.add(visit('Good'));
  log.setOnline(true);
  await settle();
  expect(statuses(log)).toEqual({ Bad: false, Good: true });
});

test('a request that hangs is given up on and retried', async () => {
  const send = jest
    .fn<Promise<void>, [VisitPayload]>()
    .mockReturnValueOnce(new Promise(() => {}))
    .mockResolvedValue();
  const log = open(fakeDisk().disk, send);
  await log.add(visit('Corner Store'));
  await jest.advanceTimersByTimeAsync(SEND_TIMEOUT_MS + retryDelay(1));
  expect(statuses(log)).toEqual({ 'Corner Store': true });
});

test('if the app is killed while sending, the visit is still waiting after a restart', async () => {
  const { disk } = fakeDisk();
  const killed = open(disk, () => new Promise(() => {}));
  await killed.add(visit('Corner Store'));
  expect(killed.getState().sendingId).not.toBeNull();

  const restarted = open(disk, async () => {});
  await restarted.load();
  await settle();
  expect(statuses(restarted)).toEqual({ 'Corner Store': true });
});

test('a visit logged while another is sending is sent too, and neither is sent twice', async () => {
  const send = jest.fn(() => new Promise<void>((resolve) => setTimeout(resolve, 500)));
  const log = open(fakeDisk().disk, send);
  await log.add(visit('First'));
  await log.add(visit('Second'));
  void log.retryNow(); // an impatient tap on "Sync now"
  await jest.advanceTimersByTimeAsync(5000);
  expect(statuses(log)).toEqual({ First: true, Second: true });
  expect(send).toHaveBeenCalledTimes(2);
});

test('if the phone cannot store a visit, saving fails loudly', async () => {
  const { disk } = fakeDisk();
  disk.setItem = async () => {
    throw new Error('disk full');
  };
  const send = jest.fn(async () => {});
  const log = open(disk, send);
  await expect(log.add(visit('Corner Store'))).rejects.toThrow('disk full');
  expect(log.getState().visits).toEqual([]);
  expect(send).not.toHaveBeenCalled();
});

test('one unreadable record does not hide the others, and is not deleted', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const { disk, data } = fakeDisk();
  await open(disk, async () => {}).add(visit('Corner Store'));
  data.set('visit:broken', '{"id":');

  const log = open(disk, async () => {});
  await log.load();
  expect(Object.keys(statuses(log))).toEqual(['Corner Store']);
  expect(data.has('visit:broken')).toBe(true);
  warn.mockRestore();
});

test('yesterday’s visits leave the list only once they have synced', () => {
  const now = new Date(2026, 0, 2, 9).getTime();
  const yesterday = new Date(2026, 0, 1, 18).getTime();
  const make = (id: string, visitedAt: number, synced: boolean) =>
    ({ id, visitedAt, synced }) as Visit;
  const { today, earlierWaiting } = splitByDay(
    [make('a', now, true), make('b', yesterday, true), make('c', yesterday, false)],
    now,
  );
  expect(today.map((v) => v.id)).toEqual(['a']);
  expect(earlierWaiting.map((v) => v.id)).toEqual(['c']);
});
