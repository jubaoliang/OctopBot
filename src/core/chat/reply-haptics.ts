import type { ServerFrame } from '../api/types';

/** The moments of a reply that earn a haptic. */
export type ReplyHaptic = 'start' | 'finish' | 'attention';

export interface ReplyHapticTracker {
  /** Feeds one frame of this thread; returns the haptic it earns, if any. */
  onFrame: (frame: ServerFrame) => ReplyHaptic | null;
  /** The user stopped the reply: its end is not a success. */
  cancel: () => void;
}

/**
 * Decides which frames of a streamed reply earn a haptic: one tick when the
 * reply starts producing output, one success when it finishes, one cue when
 * it pauses to ask the user. Never one per token. Pure state over the frame
 * sequence; the screen decides whether haptics may play at all.
 */
export function createReplyHapticTracker(): ReplyHapticTracker {
  // A reply is in progress and its end has not been announced yet.
  let active = false;
  // Its first output has already been ticked.
  let started = false;

  return {
    onFrame: frame => {
      switch (frame.type) {
        case 'turn.started':
        case 'turn.resumed':
          active = true;
          started = false;
          return null;
        case 'turn_status':
          // Joining a reply already under way: no start tick for output the
          // reader did not see begin, but its end still counts.
          if ((frame as { active?: unknown }).active === true) {
            if (!active) {
              active = true;
              started = true;
            }
          } else {
            active = false;
          }
          return null;
        case 'token':
        case 'reasoning': {
          const content = (frame as { content?: unknown }).content;
          if (started || typeof content !== 'string' || content.length === 0) {
            return null;
          }
          active = true;
          started = true;
          return 'start';
        }
        case 'hitl_required':
          // The pause ends this stretch of the reply; its terminal frame is
          // not a success.
          active = false;
          return 'attention';
        case 'turn.ended':
        case 'done': {
          const { hitl_paused: paused, failed } = frame as {
            hitl_paused?: unknown;
            failed?: unknown;
          };
          const finished = active && paused !== true && failed !== true;
          active = false;
          return finished ? 'finish' : null;
        }
        case 'error':
          active = false;
          return null;
        default:
          return null;
      }
    },
    cancel: () => {
      active = false;
    },
  };
}
