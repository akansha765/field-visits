import type { VisitPayload } from './types';

/**
 * Stands in for the real backend. It is slow and fails about 1 time in 3, on purpose,
 * so retries can be seen without any setup.
 *
 * To use a real backend, replace `receive` with a fetch() that throws unless the
 * response is ok. The server must treat `id` as unique.
 */
export class FakeServer {
  /** Visits the server has accepted, by id. The same id twice is still one visit. */
  readonly received = new Map<string, VisitPayload>();

  constructor(
    private random: () => number = Math.random,
    private latencyMs = 900,
  ) {}

  receive = async (visit: VisitPayload): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, this.latencyMs));
    const roll = this.random();
    if (roll < 0.2) throw new Error('Request never arrived');
    this.received.set(visit.id, visit);
    // The nasty case: the server saved it, but the phone never hears back.
    if (roll < 0.35) throw new Error('Reply was lost');
  };
}
