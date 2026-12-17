export const OUTCOMES = ['Order placed', 'No order', 'Shop closed', 'Follow up'] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** What the agent types into the form. */
export type VisitDraft = {
  shopName: string;
  outcome: Outcome | null;
  note: string;
};

/** What the server receives. `id` is made on the phone, so resending is safe. */
export type VisitPayload = {
  id: string;
  shopName: string;
  outcome: Outcome;
  note: string;
  visitedAt: number;
};

/** What is stored on the phone: the visit plus how its sync is going. */
export type Visit = VisitPayload & {
  synced: boolean;
  failedAttempts: number;
  /** Don't retry before this time (ms). 0 means "as soon as possible". */
  nextAttemptAt: number;
};

export type SendVisit = (visit: VisitPayload) => Promise<void>;
