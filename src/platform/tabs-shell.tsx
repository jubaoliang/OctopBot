import { Tabs } from 'expo-router';

/**
 * Android section shell: each section keeps its own stack, and no bar is
 * drawn: the sections are reached from the drawer (top left). iOS takes
 * `tabs-shell.ios.tsx` instead.
 */
export function TabsShell() {
  return (
    <Tabs
      // The group is anchored on chat (`(tabs)/_layout.tsx`); back from
      // another section returns there, and expo-router warns without this.
      backBehavior="initialRoute"
      tabBar={() => null}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: 'transparent' },
      }}
    >
      {/* chat is its own stack (home → thread); see (tabs)/chat/_layout.tsx */}
      <Tabs.Screen name="chat" options={{ title: 'chat' }} />
      <Tabs.Screen name="experts" options={{ title: 'experts' }} />
      <Tabs.Screen name="automation" options={{ title: 'automation' }} />
      <Tabs.Screen name="me" options={{ title: 'me' }} />
    </Tabs>
  );
}
