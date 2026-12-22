import { vi } from 'vitest';

export const requestCalendarPermissionsAsync = vi.fn(async () => ({
  status: 'granted',
  granted: true,
}));
export const getCalendarPermissionsAsync = vi.fn(async () => ({
  status: 'granted',
  granted: true,
}));
export const getCalendarsAsync = vi.fn(async (_entity?: string) => [] as unknown[]);
export const getEventsAsync = vi.fn(async (..._args: unknown[]) => [] as unknown[]);
export const createEventAsync = vi.fn(
  async (_calendarId: string, _details?: Record<string, unknown>) => 'event-id',
);
export const updateEventAsync = vi.fn(
  async (_id: string, _details?: Record<string, unknown>) => 'event-id',
);
export const deleteEventAsync = vi.fn(async (_id: string) => undefined);
export const EntityTypes = { EVENT: 'event' };
