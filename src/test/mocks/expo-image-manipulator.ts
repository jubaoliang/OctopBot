import { vi } from 'vitest';

export const SaveFormat = { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' } as const;

export const ImageManipulator = {
  manipulate: vi.fn(),
};
