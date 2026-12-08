/**
 * A call task is an ordinary turn of the open thread: the call sends what the
 * user asked for as a user message and follows that turn in the thread's own
 * state. This reads where the turn stands, as the call's task events.
 * Pure TypeScript.
 */
import type { ProcessStep } from '../chat/process-steps';
import type { ChatTurn } from '../chat/turn-reducer';
import { voiceReply } from '../chat/voice-turn';
import type { TaskEvent } from './engine';

export interface ThreadTaskView {
  turns: readonly ChatTurn[];
  /** The thread is mid-turn (streaming, stopping, or paused on a card). */
  busy: boolean;
  /** The approval card the turn paused on; null when nothing waits. */
  hitl: { summary: string } | null;
  /** The running turn's steps (tool calls, reasoning). */
  trace: readonly ProcessStep[];
}

/** The latest tool the turn is running, by its display name; '' between tools. */
export function currentStep(trace: readonly ProcessStep[]): string {
  for (let index = trace.length - 1; index >= 0; index -= 1) {
    const step = trace[index];
    if (step.kind === 'tool') {
      return step.status === 'running' || step.status === undefined ? step.name : '';
    }
  }
  return '';
}

/**
 * Where the task sent as `sent` stands. `stopped` says the call cancelled it,
 * so a turn that ends without an answer reads as cancelled, not failed.
 */
export function threadTaskEvent(view: ThreadTaskView, sent: string, stopped: boolean): TaskEvent {
  if (view.hitl) {
    return { kind: 'confirm', text: view.hitl.summary };
  }
  if (view.busy) {
    return { kind: 'step', text: currentStep(view.trace) };
  }
  const reply = voiceReply(view.turns, sent, false);
  switch (reply.status) {
    case 'reply':
      return { kind: 'done', text: reply.text };
    case 'failed':
      return stopped ? { kind: 'cancelled', text: '' } : { kind: 'failed', text: reply.text };
    case 'empty':
      return stopped ? { kind: 'cancelled', text: '' } : { kind: 'failed', text: '' };
    case 'waiting':
      return { kind: 'step', text: '' };
  }
}

/** Whether two task events say the same thing (only changes are reported). */
export function sameTaskEvent(a: TaskEvent | null, b: TaskEvent): boolean {
  return a !== null && a.kind === b.kind && a.text === b.text;
}
