import type { ProcessStep } from '../../chat/process-steps';
import type { ChatTurn } from '../../chat/turn-reducer';
import { currentStep, sameTaskEvent, threadTaskEvent, type ThreadTaskView } from '../thread-task';

const sent = 'Book a table for two';
const asked: ChatTurn = { kind: 'user', id: 'u1', text: sent };

function view(patch: Partial<ThreadTaskView>): ThreadTaskView {
  return { turns: [asked], busy: false, hitl: null, trace: [], ...patch };
}

describe('thread task', () => {
  it('names the running tool, and nothing between tools', () => {
    const trace: ProcessStep[] = [
      { kind: 'tool', name: 'Search', index: 0, status: 'done' },
      { kind: 'thinking', text: 'hm' },
      { kind: 'tool', name: 'Open page', index: 1, status: 'running' },
    ];
    expect(currentStep(trace)).toBe('Open page');
    expect(currentStep(trace.slice(0, 2))).toBe('');
    expect(currentStep([])).toBe('');
  });

  it('reports a running turn as a step and a pause as a confirmation', () => {
    expect(threadTaskEvent(view({ busy: true }), sent, false)).toEqual({ kind: 'step', text: '' });
    expect(
      threadTaskEvent(view({ busy: true, hitl: { summary: 'Send the email' } }), sent, false),
    ).toEqual({ kind: 'confirm', text: 'Send the email' });
  });

  it('reads the answer, a failure or a stop once the turn ends', () => {
    const answered = view({ turns: [asked, { kind: 'assistant', id: 'a1', text: 'Booked.' }] });
    expect(threadTaskEvent(answered, sent, false)).toEqual({ kind: 'done', text: 'Booked.' });
    const failed = view({ turns: [asked, { kind: 'error', id: 'e1', text: 'Model down' }] });
    expect(threadTaskEvent(failed, sent, false)).toEqual({ kind: 'failed', text: 'Model down' });
    expect(threadTaskEvent(view({}), sent, true)).toEqual({ kind: 'cancelled', text: '' });
    expect(threadTaskEvent(view({}), sent, false)).toEqual({ kind: 'failed', text: '' });
    expect(threadTaskEvent(view({ turns: [] }), sent, false)).toEqual({ kind: 'step', text: '' });
  });

  it('compares events', () => {
    expect(sameTaskEvent(null, { kind: 'step', text: '' })).toBe(false);
    expect(sameTaskEvent({ kind: 'step', text: 'a' }, { kind: 'step', text: 'a' })).toBe(true);
    expect(sameTaskEvent({ kind: 'step', text: 'a' }, { kind: 'step', text: 'b' })).toBe(false);
  });
});
