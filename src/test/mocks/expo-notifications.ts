import { vi } from 'vitest';

export const getPermissionsAsync = vi.fn(async () => ({ status: 'granted', granted: true }));
export const requestPermissionsAsync = vi.fn(async () => ({ status: 'granted', granted: true }));
export const getExpoPushTokenAsync = vi.fn(async (_options?: Record<string, unknown>) => ({
  data: 'ExponentPushToken[test]',
}));
export const setNotificationHandler = vi.fn((_handler: unknown) => undefined);
export const addNotificationReceivedListener = vi.fn((_listener: unknown) => ({
  remove: () => undefined,
}));
export const addNotificationResponseReceivedListener = vi.fn((_listener: unknown) => ({
  remove: () => undefined,
}));
export const AndroidImportance = { MAX: 5, DEFAULT: 3 };
export const setNotificationChannelAsync = vi.fn(async () => undefined);
