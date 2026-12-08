import { createMMKV } from 'react-native-mmkv';
import type { MeasurementReminder, PendingReminderAction, ReminderNotice } from '@/types/reminder';
import { effectiveClockOffset } from './reminderPlan';
const storage = createMMKV({ id: 'healthsense-measurement-reminders' });
function read<T>(key: string, fallback: T): T {
  try { const raw = storage.getString(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; }
}
const key = (userId: string, name: string) => userId + ':' + name;
export const reminderStorage = {
  clockOffset: () => storage.getNumber('serverClockOffset') ?? 0,
  now: () => Date.now()+effectiveClockOffset(reminderStorage.clockOffset()),
  setClockOffset: (value: number) => { if (Number.isFinite(value)) storage.set('serverClockOffset',value); },
  owner: () => storage.getString('owner') ?? null,
  bind(userId: string | null) { if (userId) storage.set('owner',userId); else storage.remove('owner'); },
  enabled: (userId: string) => storage.getBoolean(key(userId,'enabled')) ?? false,
  setEnabled: (userId: string, value: boolean) => storage.set(key(userId,'enabled'),value),
  schedules: (userId: string) => read<MeasurementReminder[]>(key(userId,'schedules'),[]),
  setSchedules: (userId: string, value: MeasurementReminder[]) => storage.set(key(userId,'schedules'),JSON.stringify(value)),
  snoozes: (userId: string) => read<ReminderNotice[]>(key(userId,'snoozes'),[]),
  setSnoozes: (userId: string, value: ReminderNotice[]) => storage.set(key(userId,'snoozes'),JSON.stringify(value)),
  outbox: (userId: string) => read<PendingReminderAction[]>(key(userId,'outbox'),[]),
  setOutbox: (userId: string, value: PendingReminderAction[]) => storage.set(key(userId,'outbox'),JSON.stringify(value)),
  delivered: (userId: string) => read<string[]>(key(userId,'delivered'),[]),
  markDelivered(userId: string, id: string) {
    const previous = reminderStorage.delivered(userId);
    if (!previous.includes(id)) storage.set(key(userId,'delivered'),JSON.stringify([...previous.slice(-199),id]));
  },
  syncedAt: (userId: string) => storage.getNumber(key(userId,'syncedAt')) ?? 0,
  setSyncedAt: (userId: string, value: number) => storage.set(key(userId,'syncedAt'),value),
};

