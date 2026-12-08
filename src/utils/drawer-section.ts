/** The app's main sections, reached from the drawer (there is no tab bar). */
export const DRAWER_SECTIONS = ['chat', 'experts', 'automation', 'me'] as const;

export type DrawerSection = (typeof DRAWER_SECTIONS)[number];

/**
 * The section on screen, from the router's segments: a screen inside the tab
 * group (`(tabs)/experts/…`) belongs to that section; a screen pushed over the
 * group (settings, knowledge, …) belongs to none.
 */
export function drawerSection(segments: readonly string[]): DrawerSection | null {
  if (segments[0] !== '(tabs)') {
    return null;
  }
  const name = segments[1];
  return DRAWER_SECTIONS.find(section => section === name) ?? null;
}
