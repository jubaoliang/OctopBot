import { messageActions } from '../message-actions';

describe('messageActions', () => {
  it('offers copy and edit on an idle user message', () => {
    expect(messageActions('user', 'hello', { busy: false })).toEqual(['copy', 'edit']);
  });

  it('drops edit while a reply is streaming', () => {
    expect(messageActions('user', 'hello', { busy: true })).toEqual(['copy']);
  });

  it('offers copy and share on a reply, regenerate only when allowed', () => {
    expect(messageActions('assistant', 'answer', { busy: false })).toEqual(['copy', 'share']);
    expect(messageActions('assistant', 'answer', { busy: false, canRegenerate: true })).toEqual([
      'copy',
      'share',
      'regenerate',
    ]);
  });

  it('never regenerates while busy', () => {
    expect(messageActions('assistant', 'answer', { busy: true, canRegenerate: true })).toEqual([
      'copy',
      'share',
    ]);
  });

  it('offers nothing for a message without text', () => {
    expect(messageActions('user', '  \n', { busy: false })).toEqual([]);
    expect(messageActions('assistant', '', { busy: false, canRegenerate: true })).toEqual([]);
  });
});
