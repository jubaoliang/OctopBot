import { createRequestSequence } from '../request-sequence';

describe('createRequestSequence', () => {
  it('lets only the newest request apply', () => {
    const seq = createRequestSequence();
    const first = seq.begin();
    expect(first.isLatest()).toBe(true);
    const second = seq.begin();
    expect(first.isLatest()).toBe(false);
    expect(second.isLatest()).toBe(true);
  });

  it('drops an older reply that lands after a newer one', () => {
    const seq = createRequestSequence();
    const applied: string[] = [];
    const apply = (ticket: { isLatest(): boolean }, value: string) => {
      if (ticket.isLatest()) {
        applied.push(value);
      }
    };
    const slow = seq.begin();
    const fast = seq.begin();
    apply(fast, 'new');
    apply(slow, 'old');
    expect(applied).toEqual(['new']);
  });

  it('tracks keys independently', () => {
    const seq = createRequestSequence();
    const a = seq.begin('a');
    const b = seq.begin('b');
    expect(a.isLatest()).toBe(true);
    expect(b.isLatest()).toBe(true);
    seq.begin('a');
    expect(a.isLatest()).toBe(false);
    expect(b.isLatest()).toBe(true);
  });

  it('reports requests that started after a ticket', () => {
    const seq = createRequestSequence();
    const tree = seq.begin('tree');
    expect(seq.startedSince('agent', tree)).toBe(false);
    seq.begin('agent');
    expect(seq.startedSince('agent', tree)).toBe(true);
    const laterTree = seq.begin('tree');
    expect(seq.startedSince('agent', laterTree)).toBe(false);
  });

  it('invalidates everything in flight on reset', () => {
    const seq = createRequestSequence();
    const a = seq.begin();
    const b = seq.begin('b');
    seq.reset();
    expect(a.isLatest()).toBe(false);
    expect(b.isLatest()).toBe(false);
    expect(seq.startedSince('b', a)).toBe(false);
    const next = seq.begin();
    expect(next.isLatest()).toBe(true);
    expect(next.id).toBeGreaterThan(b.id);
  });
});
