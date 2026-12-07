/**
 * What the long-press menu of a chat message offers. A message with no text
 * (an attachment-only turn) has nothing to copy, edit or share.
 */
export type MessageAction = 'copy' | 'edit' | 'share' | 'regenerate';

export interface MessageActionContext {
  /** A turn is streaming or waiting for its stop: the composer is locked. */
  busy: boolean;
  /** The reply is the newest answer and its prompt can be asked again. */
  canRegenerate?: boolean;
}

export function messageActions(
  kind: 'user' | 'assistant',
  text: string,
  context: MessageActionContext,
): MessageAction[] {
  if (text.trim().length === 0) {
    return [];
  }
  if (kind === 'user') {
    // Edit puts the text back in the composer, which cannot take input while
    // a reply is still arriving.
    return context.busy ? ['copy'] : ['copy', 'edit'];
  }
  const actions: MessageAction[] = ['copy', 'share'];
  if (context.canRegenerate === true && !context.busy) {
    actions.push('regenerate');
  }
  return actions;
}
