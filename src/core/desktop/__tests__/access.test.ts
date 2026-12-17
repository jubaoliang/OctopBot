import { canUseRemoteDesktop } from '../access';

describe('canUseRemoteDesktop', () => {
  it('allows admins and the desktop permission; denies everyone else', () => {
    expect(canUseRemoteDesktop(null)).toBe(false);
    expect(canUseRemoteDesktop({ role: 'user', permissions: [] })).toBe(false);
    expect(canUseRemoteDesktop({ role: 'user', permissions: ['chat'] })).toBe(false);
    expect(canUseRemoteDesktop({ role: 'user', permissions: ['desktop'] })).toBe(true);
    expect(canUseRemoteDesktop({ role: 'admin', permissions: [] })).toBe(true);
  });
});
