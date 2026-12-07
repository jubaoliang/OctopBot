import type { HistoryMessage } from '../../api/types';
import {
  historyRowKey,
  joinHistoryRows,
  nextHistoryOffset,
  prependHistoryTurns,
  replayTurnsFromHistory,
} from '../history-paging';
import { initialChatTurnState, reduceChatTurn, type ChatTurn } from '../turn-reducer';

function user(id: string | undefined, text: string): HistoryMessage {
  return { id, role: 'user', content: [{ type: 'text', text }] };
}

function assistant(id: string | undefined, text: string): HistoryMessage {
  return { id, role: 'assistant', content: [{ type: 'text', text }] };
}

function toolCall(id: string, name: string): HistoryMessage {
  return {
    id,
    role: 'assistant',
    content: [{ type: 'tool_use', name, id: `call-${id}`, input: {} }],
  };
}

function toolResult(id: string, name: string): HistoryMessage {
  return {
    id,
    role: 'tool',
    content: [{ type: 'tool_result', id: `call-${id}`, name, output: 'ok' }],
  };
}

describe('nextHistoryOffset', () => {
  it('advances by the page size, not by the rows that could be shown', () => {
    expect(nextHistoryOffset(0, 50, true)).toBe(50);
    expect(nextHistoryOffset(50, 50, true)).toBe(100);
  });

  it('stops when the server has nothing older', () => {
    expect(nextHistoryOffset(50, 50, false)).toBeNull();
  });
});

describe('historyRowKey', () => {
  it('prefers the server id', () => {
    expect(historyRowKey(user('m-1', 'hi'))).toBe('id:m-1');
  });

  it('falls back to role, time and content', () => {
    const a = { ...user(undefined, 'hi'), created_at: '2026-01-01T00:00:00Z' };
    const b = { ...user(undefined, 'hi'), created_at: '2026-01-01T00:01:00Z' };
    expect(historyRowKey(a)).not.toBe(historyRowKey(b));
    expect(historyRowKey(a)).toBe(historyRowKey({ ...a }));
  });
});

describe('joinHistoryRows', () => {
  it('puts an older page in front', () => {
    const newer = [user('m-3', 'c'), assistant('m-4', 'd')];
    const older = [user('m-1', 'a'), assistant('m-2', 'b')];
    expect(joinHistoryRows(older, newer).map(r => r.id)).toEqual(['m-1', 'm-2', 'm-3', 'm-4']);
  });

  it('drops rows already held when offsets shifted', () => {
    const newer = [user('m-3', 'c'), assistant('m-4', 'd')];
    const older = [assistant('m-2', 'b'), user('m-3', 'c'), assistant('m-4', 'd')];
    expect(joinHistoryRows(older, newer).map(r => r.id)).toEqual(['m-2', 'm-3', 'm-4']);
  });

  it('returns the held rows untouched when the page is all overlap', () => {
    const newer = [user('m-3', 'c')];
    expect(joinHistoryRows([user('m-3', 'c')], newer)).toBe(newer);
  });
});

describe('replayTurnsFromHistory', () => {
  it('derives turn ids from server ids', () => {
    const turns = replayTurnsFromHistory('main', [user('m-1', 'q'), assistant('m-2', 'a')]);
    expect(turns.map(t => t.id)).toEqual(['hist:m-1', 'hist:m-2']);
  });

  it('keeps id-less turn ids stable when older rows join in front', () => {
    const newest = [user(undefined, 'q2'), assistant(undefined, 'a2')];
    const first = replayTurnsFromHistory('main', newest);
    const joined = joinHistoryRows([user(undefined, 'q1'), assistant(undefined, 'a1')], newest);
    const second = replayTurnsFromHistory('main', joined);
    expect(second.slice(2).map(t => t.id)).toEqual(first.map(t => t.id));
    expect(new Set(second.map(t => t.id)).size).toBe(4);
  });

  it('skips tool rows and empty assistant rows', () => {
    const turns = replayTurnsFromHistory('main', [
      user('m-1', 'list files'),
      toolCall('m-2', 'ls'),
      toolResult('m-3', 'ls'),
      assistant('m-4', 'done'),
    ]);
    expect(turns.map(t => t.kind)).toEqual(['user', 'assistant']);
    const answer = turns[1];
    expect(answer.kind === 'assistant' ? answer.process?.tools : null).toBe(1);
  });

  it('marks error rows', () => {
    const turns = replayTurnsFromHistory('main', [
      { ...assistant('m-1', 'model failed'), status: 'error' },
    ]);
    expect(turns[0]).toMatchObject({ kind: 'error', text: 'model failed' });
  });
});

describe('prependHistoryTurns', () => {
  it('puts older turns in front and keeps live turns after', () => {
    const current: ChatTurn[] = [
      { kind: 'user', id: 'hist:m-3', text: 'c' },
      { kind: 'assistant', id: 'hist:m-4', text: 'd' },
      { kind: 'user', id: 'u-1', text: 'live' },
    ];
    const rebuilt = replayTurnsFromHistory('main', [
      user('m-1', 'a'),
      assistant('m-2', 'b'),
      user('m-3', 'c'),
      assistant('m-4', 'd'),
    ]);
    const merged = prependHistoryTurns(current, rebuilt);
    expect(merged.map(t => t.id)).toEqual(['hist:m-1', 'hist:m-2', 'hist:m-3', 'hist:m-4', 'u-1']);
    // Unchanged turns keep their identity.
    expect(merged[2]).toBe(current[0]);
    expect(merged[4]).toBe(current[2]);
  });

  it('completes the process of an exchange cut by the page edge', () => {
    // The first page started after the user prompt and its first tool call.
    const firstPage = [toolResult('m-3', 'ls'), toolCall('m-4', 'cat'), assistant('m-5', 'done')];
    const current = replayTurnsFromHistory('main', firstPage);
    const all = joinHistoryRows([user('m-1', 'go'), toolCall('m-2', 'ls')], firstPage);
    const merged = prependHistoryTurns(current, replayTurnsFromHistory('main', all));
    expect(merged.map(t => t.id)).toEqual(['hist:m-1', 'hist:m-5']);
    const answer = merged[1];
    expect(answer.kind === 'assistant' ? answer.process?.tools : null).toBe(2);
  });

  it('returns the same array when nothing changed', () => {
    const current = replayTurnsFromHistory('main', [user('m-1', 'a')]);
    expect(prependHistoryTurns(current, replayTurnsFromHistory('main', [user('m-1', 'a')]))).toBe(
      current,
    );
  });
});

describe('olderHistoryLoaded', () => {
  it('prepends for the thread on screen and ignores another thread', () => {
    let state = reduceChatTurn(initialChatTurnState(), { type: 'threadReady', threadId: 't' });
    state = reduceChatTurn(state, {
      type: 'historyLoaded',
      threadId: 't',
      turns: replayTurnsFromHistory('main', [user('m-3', 'c')]),
    });
    const rebuilt = replayTurnsFromHistory('main', [user('m-1', 'a'), user('m-3', 'c')]);
    const other = reduceChatTurn(state, {
      type: 'olderHistoryLoaded',
      threadId: 'x',
      turns: rebuilt,
    });
    expect(other).toBe(state);
    state = reduceChatTurn(state, { type: 'olderHistoryLoaded', threadId: 't', turns: rebuilt });
    expect(state.turns.map(t => t.id)).toEqual(['hist:m-1', 'hist:m-3']);
  });
});
