import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Room screens in the section group leave at the bottom. There is no tab bar
 * (the sections live in the drawer), so this is the home-indicator inset plus
 * a little air, the same on both platforms.
 */
const BOTTOM_CLEARANCE = 8;

/** Vertical space a section screen keeps clear at the bottom. */
export function useTabBarFootprint(): number {
  const insets = useSafeAreaInsets();
  return Math.max(insets.bottom, 0) + BOTTOM_CLEARANCE;
}
