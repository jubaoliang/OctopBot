import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

const FULL_SCREEN = { headerShown: false } as const;

/**
 * A full-screen viewer in a pushed route. Keep the existing window (and
 * its keyboard insets); ScreenHeader restores the bar on return to the lobby.
 */
export function MediaChrome() {
  return (
    <>
      <Stack.Screen options={FULL_SCREEN} />
      <StatusBar style="light" />
    </>
  );
}
