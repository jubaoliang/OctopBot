import {
  DEFAULT_CHAT_PREFERENCES,
  chatTextScale,
  parseChatPreferences,
  serializeChatPreferences,
} from '../chat-preferences';

describe('parseChatPreferences', () => {
  it('defaults to haptics on, thinking folded, standard text', () => {
    expect(DEFAULT_CHAT_PREFERENCES).toEqual({
      replyHaptics: true,
      expandThinking: false,
      textSize: 'standard',
    });
    expect(parseChatPreferences(null)).toEqual(DEFAULT_CHAT_PREFERENCES);
    expect(parseChatPreferences('')).toEqual(DEFAULT_CHAT_PREFERENCES);
  });

  it('round-trips what it serializes', () => {
    const prefs = { replyHaptics: false, expandThinking: true, textSize: 'larger' as const };
    expect(parseChatPreferences(serializeChatPreferences(prefs))).toEqual(prefs);
  });

  it('falls back to the defaults for malformed data', () => {
    expect(parseChatPreferences('{not json')).toEqual(DEFAULT_CHAT_PREFERENCES);
    expect(parseChatPreferences('null')).toEqual(DEFAULT_CHAT_PREFERENCES);
    expect(parseChatPreferences('42')).toEqual(DEFAULT_CHAT_PREFERENCES);
  });

  it('keeps the fields it understands and defaults the rest', () => {
    expect(
      parseChatPreferences(
        JSON.stringify({ replyHaptics: 'no', expandThinking: true, textSize: 'huge', extra: 1 }),
      ),
    ).toEqual({ replyHaptics: true, expandThinking: true, textSize: 'standard' });
    expect(parseChatPreferences(JSON.stringify({ textSize: 'large' }))).toEqual({
      ...DEFAULT_CHAT_PREFERENCES,
      textSize: 'large',
    });
  });
});

describe('chatTextScale', () => {
  it('grows with each size and leaves standard untouched', () => {
    expect(chatTextScale('standard')).toBe(1);
    expect(chatTextScale('large')).toBeGreaterThan(1);
    expect(chatTextScale('larger')).toBeGreaterThan(chatTextScale('large'));
  });
});
