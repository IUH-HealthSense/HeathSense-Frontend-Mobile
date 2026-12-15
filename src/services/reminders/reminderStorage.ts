import { createMMKV } from 'react-native-mmkv';
import type { MeasurementReminder, PendingReminderAction, ReminderNotice } from '@/types/reminder';
import { effectiveClockOffset } from './reminderPlan';
let storageInstance: ReturnType<typeof createMMKV> | null = null;
function getStorage() {
  if (!storageInstance) {
    storageInstance = createMMKV({ id: 'healthsense-measurement-reminders' });
  }
  return storageInstance;
}
function read<T>(key: string, fallback: T): T {
  try { const raw = getStorage().getString(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; }
}
const key = (userId: string, name: string) => userId + ':' + name;
export const reminderStorage = {
  clockOffset: () => getStorage().getNumber('serverClockOffset') ?? 0,
  now: () => Date.now()+effectiveClockOffset(reminderStorage.clockOffset()),
  setClockOffset: (value: number) => { if (Number.isFinite(value)) getStorage().set('serverClockOffset',value); },
  owner: () => getStorage().getString('owner') ?? null,
  bind(userId: string | null) { if (userId) getStorage().set('owner',userId); else getStorage().remove('owner'); },
  enabled: (userId: string) => getStorage().getBoolean(key(userId,'enabled')) ?? false,
  setEnabled: (userId: string, value: boolean) => getStorage().set(key(userId,'enabled'),value),
  schedules: (userId: string) => read<MeasurementReminder[]>(key(userId,'schedules'),[]),
  setSchedules: (userId: string, value: MeasurementReminder[]) => getStorage().set(key(userId,'schedules'),JSON.stringify(value)),
  snoozes: (userId: string) => read<ReminderNotice[]>(key(userId,'snoozes'),[]),
  setSnoozes: (userId: string, value: ReminderNotice[]) => getStorage().set(key(userId,'snoozes'),JSON.stringify(value)),
  outbox: (userId: string) => read<PendingReminderAction[]>(key(userId,'outbox'),[]),
  setOutbox: (userId: string, value: PendingReminderAction[]) => getStorage().set(key(userId,'outbox'),JSON.stringify(value)),
  delivered: (userId: string) => read<string[]>(key(userId,'delivered'),[]),
  markDelivered(userId: string, id: string) {
    const previous = reminderStorage.delivered(userId);
    if (!previous.includes(id)) getStorage().set(key(userId,'delivered'),JSON.stringify([...previous.slice(-199),id]));
  },
  syncedAt: (userId: string) => getStorage().getNumber(key(userId,'syncedAt')) ?? 0,
  setSyncedAt: (userId: string, value: number) => getStorage().set(key(userId,'syncedAt'),value),
};

