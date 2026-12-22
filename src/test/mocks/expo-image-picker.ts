import { vi } from 'vitest';

export const MediaTypeOptions = {
  Images: 'Images',
  Videos: 'Videos',
  All: 'All',
} as const;

export const requestCameraPermissionsAsync = vi.fn(async () => ({
  status: 'granted',
  granted: true,
}));

export const requestMediaLibraryPermissionsAsync = vi.fn(async () => ({
  status: 'granted',
  granted: true,
}));

export const launchCameraAsync = vi.fn(async (_options?: Record<string, unknown>) => ({
  canceled: true as boolean,
  assets: null as unknown[] | null,
}));

export const launchImageLibraryAsync = vi.fn(async (_options?: Record<string, unknown>) => ({
  canceled: true as boolean,
  assets: null as unknown[] | null,
}));
