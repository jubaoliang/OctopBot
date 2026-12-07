import type { ServerFrame } from '../../api/types';
import { createReplyHapticTracker } from '../reply-haptics';

const started: ServerFrame = { type: 'turn.started', turn_id: 't1', seq: 1, phase: 'run' };
const token = (content: string): ServerFrame => ({ type: 'token', content });
const ended = (extra: { failed?: boolean | null; hitl_paused?: boolean } = {}): ServerFrame => ({
  type: 'turn.ended',
  turn_id: 't1',
  failed: extra.failed ?? null,
  hitl_paused: extra.hitl_paused,
});

function feed(frames: ServerFrame[]) {
  const tracker = createReplyHapticTracker();
  return frames.map(frame => tracker.onFrame(frame)).filter(cue => cue !== null);
}

describe('createReplyHapticTracker', () => {
  it('ticks once at the first output and succeeds once at the end', () => {
    expect(
      feed([started, token('Hel'), token('lo'), token(' there'), ended(), { type: 'done' }]),
    ).toEqual(['start', 'finish']);
  });

  it('ticks on the first reasoning chunk when thinking comes before text', () => {
    expect(
      feed([started, { type: 'reasoning', content: 'Let me see' }, token('Hi'), ended()]),
    ).toEqual(['start', 'finish']);
  });

  it('ignores empty chunks', () => {
    expect(feed([started, token(''), token('x')])).toEqual(['start']);
  });

  it('starts over for each turn', () => {
    expect(feed([started, token('a'), ended(), started, token('b'), { type: 'done' }])).toEqual([
      'start',
      'finish',
      'start',
      'finish',
    ]);
  });

  it('gives no success for a failed turn or an error', () => {
    expect(feed([started, token('a'), ended({ failed: true })])).toEqual(['start']);
    expect(
      feed([started, token('a'), { type: 'error', message: 'boom' }, { type: 'done' }]),
    ).toEqual(['start']);
  });

  it('cues a question or approval, and no success for the paused turn', () => {
    const hitl: ServerFrame = {
      type: 'hitl_required',
      request: { pending_id: 'p1' } as Extract<ServerFrame, { type: 'hitl_required' }>['request'],
    };
    expect(feed([started, token('a'), hitl, ended({ hitl_paused: true })])).toEqual([
      'start',
      'attention',
    ]);
    expect(feed([started, ended({ hitl_paused: true }), hitl])).toEqual(['attention']);
    // The resumed reply is a new stretch with its own start and end.
    expect(feed([hitl, { type: 'turn.resumed' }, token('ok'), ended()])).toEqual([
      'attention',
      'start',
      'finish',
    ]);
  });

  it('gives no success after the user stops the reply', () => {
    const tracker = createReplyHapticTracker();
    expect(tracker.onFrame(started)).toBeNull();
    expect(tracker.onFrame(token('a'))).toBe('start');
    tracker.cancel();
    expect(tracker.onFrame(ended())).toBeNull();
  });

  it('joins a reply already streaming without a start tick', () => {
    expect(
      feed([{ type: 'turn_status', thread_id: 'th', active: true }, token('more'), ended()]),
    ).toEqual(['finish']);
  });

  it('stays silent for a terminal frame with no reply in progress', () => {
    expect(feed([{ type: 'done' }, ended()])).toEqual([]);
  });
});
