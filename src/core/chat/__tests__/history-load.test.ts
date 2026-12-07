import {
  HISTORY_RETRY_MAX_ATTEMPTS,
  historyRetryDelay,
  hitlFromHistory,
  normalizeHistoryPage,
} from '../history-load';
import { initialChatTurnState, reduceChatTurn } from '../turn-reducer';

const titles = { hitlTitle: 'Needs approval', hitlQuestionTitle: 'Needs an answer' };

describe('normalizeHistoryPage', () => {
  it('resolves a ready page', () => {
    const snapshot = normalizeHistoryPage({
      thread_id: 't-1',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
      has_more: true,
      next_cursor: null,
      history_loading: false,
      history_retry_after_ms: 0,
      turn_active: true,
      hitl_pending: null,
    });
    expect(snapshot).toEqual({
      messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
      hasMore: true,
      loading: false,
      retryAfterMs: 1500,
      turnActive: true,
      hitlPending: null,
    });
  });

  it('reads a still-projecting page and its retry hint', () => {
    const snapshot = normalizeHistoryPage({
      thread_id: 't-1',
      messages: [],
      history_loading: true,
      history_retry_after_ms: 2000,
    });
    expect(snapshot.loading).toBe(true);
    expect(snapshot.retryAfterMs).toBe(2000);
    expect(snapshot.messages).toEqual([]);
    expect(snapshot.turnActive).toBe(false);
  });

  it('keeps an answerable pause and drops a legacy boolean flag', () => {
    const withPause = normalizeHistoryPage({
      hitl_pending: {
        pending_id: 'p-1',
        action_requests: [{ name: 'bash', args: { command: 'ls' } }],
        review_configs: [{ action_name: 'bash', allowed_decisions: ['approve', 'reject'] }],
      },
    });
    expect(withPause.hitlPending?.pending_id).toBe('p-1');
    expect(withPause.hitlPending?.action_requests).toHaveLength(1);

    const legacy = normalizeHistoryPage({ hitl_pending: true } as unknown as Parameters<
      typeof normalizeHistoryPage
    >[0]);
    expect(legacy.hitlPending).toBeNull();

    const noId = normalizeHistoryPage({
      hitl_pending: { pending_id: '' },
    });
    expect(noId.hitlPending).toBeNull();
  });
});

describe('historyRetryDelay', () => {
  const loading = normalizeHistoryPage({ history_loading: true, history_retry_after_ms: 1500 });

  it('stops once the page is ready', () => {
    expect(historyRetryDelay(normalizeHistoryPage({ history_loading: false }), 0)).toBeNull();
  });

  it('waits for the server hint while loading', () => {
    expect(historyRetryDelay(loading, 0)).toBe(1500);
  });

  it('clamps the hint', () => {
    expect(
      historyRetryDelay(
        normalizeHistoryPage({ history_loading: true, history_retry_after_ms: 10 }),
        0,
      ),
    ).toBe(500);
    expect(
      historyRetryDelay(
        normalizeHistoryPage({ history_loading: true, history_retry_after_ms: 60_000 }),
        0,
      ),
    ).toBe(5000);
  });

  it('gives up after the attempt budget', () => {
    expect(historyRetryDelay(loading, HISTORY_RETRY_MAX_ATTEMPTS - 1)).toBe(1500);
    expect(historyRetryDelay(loading, HISTORY_RETRY_MAX_ATTEMPTS)).toBeNull();
  });
});

describe('hitlFromHistory', () => {
  it('returns null without a pause', () => {
    expect(hitlFromHistory(null, titles)).toBeNull();
  });

  it('builds a question card from ask_user_question', () => {
    const hitl = hitlFromHistory(
      {
        pending_id: 'p-q',
        action_requests: [
          {
            name: 'ask_user_question',
            args: {
              questions: [{ question: 'Which city?', options: [{ label: 'Paris' }] }],
            },
          },
        ],
        review_configs: [{ action_name: 'ask_user_question', allowed_decisions: ['respond'] }],
      },
      titles,
    );
    expect(hitl).toMatchObject({
      pendingId: 'p-q',
      summary: 'Which city?',
      actionType: 'question',
      allowedDecisions: ['respond'],
      actions: [{ name: 'ask_user_question', allowedDecisions: ['respond'] }],
    });
    expect(hitl?.questions?.[0].options).toEqual([{ label: 'Paris' }]);
  });

  it('builds an approval card with one action per request', () => {
    const hitl = hitlFromHistory(
      {
        pending_id: 'p-a',
        action_requests: [{ name: 'bash' }, { name: 'write_file' }],
        review_configs: [],
      },
      titles,
    );
    expect(hitl).toMatchObject({
      pendingId: 'p-a',
      summary: 'Needs approval',
      actionType: 'approval',
    });
    expect(hitl?.actions?.map(a => a.name)).toEqual(['bash', 'write_file']);
  });
});

describe('historyLoaded with server state', () => {
  const ready = () =>
    reduceChatTurn(initialChatTurnState(), { type: 'threadReady', threadId: 't' });

  it('restores the pending card and keeps the composer locked', () => {
    const hitl = hitlFromHistory(
      { pending_id: 'p-1', action_requests: [{ name: 'bash' }], review_configs: [] },
      titles,
    );
    const state = reduceChatTurn(ready(), {
      type: 'historyLoaded',
      threadId: 't',
      turns: [{ kind: 'user', id: 'hist-0', text: 'run it' }],
      hitl,
    });
    expect(state.hitl?.pendingId).toBe('p-1');
    expect(state.busy).toBe(true);
    expect(state.streaming).toBe(false);
    const last = state.turns[state.turns.length - 1];
    expect(last).toMatchObject({ kind: 'hitl', pendingId: 'p-1', actionType: 'approval' });
    // The restored card answers through the normal path.
    const decided = reduceChatTurn(state, { type: 'hitlDecide' });
    expect(decided.hitl).toBeNull();
    expect(decided.turns.some(t => t.kind === 'hitl')).toBe(false);
  });

  it('does not duplicate a card already drawn for the same pause', () => {
    const hitl = hitlFromHistory({ pending_id: 'p-1' }, titles);
    let state = reduceChatTurn(ready(), {
      type: 'historyLoaded',
      threadId: 't',
      turns: [],
      hitl,
    });
    state = reduceChatTurn(state, { type: 'historyLoaded', threadId: 't', turns: [], hitl });
    expect(state.turns.filter(t => t.kind === 'hitl')).toHaveLength(1);
  });

  it('shows a turn still running server-side as replying', () => {
    let state = reduceChatTurn(ready(), {
      type: 'historyLoaded',
      threadId: 't',
      turns: [{ kind: 'user', id: 'hist-0', text: 'long job' }],
      turnActive: true,
    });
    expect(state.streaming).toBe(true);
    expect(state.busy).toBe(true);
    // The subscribe reply says it already finished.
    state = reduceChatTurn(state, {
      type: 'frame',
      frame: { type: 'turn_status', thread_id: 't', active: false },
      defaults: { hitlTitle: 'HITL', sendFailed: 'failed' },
    });
    expect(state.streaming).toBe(false);
    expect(state.busy).toBe(false);
  });

  it('leaves an idle thread unlocked', () => {
    const state = reduceChatTurn(ready(), {
      type: 'historyLoaded',
      threadId: 't',
      turns: [{ kind: 'user', id: 'hist-0', text: 'done' }],
      turnActive: false,
      hitl: null,
    });
    expect(state.streaming).toBe(false);
    expect(state.busy).toBe(false);
  });
});
