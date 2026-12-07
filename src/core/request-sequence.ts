/**
 * Latest-wins guard for overlapping async loads. A screen (or the drawer)
 * can start a second load before the first one answers — a pull-to-refresh
 * during the initial fetch, a push frame that reloads the drawer twice — and
 * the replies can arrive in either order. Each load takes a ticket; only the
 * newest ticket for a key may write state, so an older reply can never
 * overwrite a newer one.
 */
export interface RequestTicket {
  /** Monotonic across every key of one sequence: a larger id started later. */
  readonly id: number;
  /** True while no newer request for the same key has started and no reset happened. */
  isLatest(): boolean;
}

export interface RequestSequence {
  /** Starts a request for `key` (one shared key when omitted). */
  begin(key?: string): RequestTicket;
  /** True when a request for `key` started after `ticket` did. */
  startedSince(key: string, ticket: RequestTicket): boolean;
  /** Invalidates every request in flight (sign-out, account switch). */
  reset(): void;
}

const DEFAULT_KEY = '';

export function createRequestSequence(): RequestSequence {
  const latest = new Map<string, number>();
  let counter = 0;
  return {
    begin(key = DEFAULT_KEY) {
      counter += 1;
      const id = counter;
      latest.set(key, id);
      return { id, isLatest: () => latest.get(key) === id };
    },
    startedSince(key, ticket) {
      return (latest.get(key) ?? 0) > ticket.id;
    },
    reset() {
      latest.clear();
    },
  };
}
