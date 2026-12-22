import { drawerSection } from '../drawer-section';

describe('drawerSection', () => {
  it('names the section of a screen inside the tab group', () => {
    expect(drawerSection(['(tabs)', 'experts'])).toBe('experts');
    expect(drawerSection(['(tabs)', 'chat', '[threadId]'])).toBe('chat');
    expect(drawerSection(['(tabs)', 'me'])).toBe('me');
  });

  it('has no section for screens pushed over the group', () => {
    expect(drawerSection(['settings'])).toBeNull();
    expect(drawerSection(['knowledge', '[id]'])).toBeNull();
    expect(drawerSection([])).toBeNull();
  });

  it('ignores unknown routes inside the group', () => {
    expect(drawerSection(['(tabs)', 'elsewhere'])).toBeNull();
  });
});
