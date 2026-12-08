import notifee, { EventType } from '@notifee/react-native';
import type { Event } from '@notifee/react-native';
import { isAxiosError } from 'axios';
import type { ReminderNotice, ReminderOccurrence } from '@/types/reminder';
import { reminderApi } from './reminderApi';
import { reminderStorage } from './reminderStorage';
import { noticeFromOccurrence, noticeId, parseReminderNotice } from './reminderPlan';
import { cancelReminderNotifications, displayDueReminder, reconcileReminderNotifications } from './reminderNative';

let queue: Promise<unknown> = Promise.resolve();
function serial<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work,work);
  queue = result.catch(() => {});
  return result;
}
const owns = (userId: string) => reminderStorage.owner() === userId;
async function flush(userId: string) {
  // Must remain sequential: snooze round N has to reach the server before acknowledging round N+1.
  for (const pending of reminderStorage.outbox(userId)) {
    if (!owns(userId)) return;
    try {
      const result = await reminderApi.mobileAction(pending.input);
      if (!owns(userId)) return;
      const remaining = reminderStorage.snoozes(userId).filter(item =>
        item.reminderId !== result.reminderId || item.scheduledAt !== result.scheduledAt);
      if (result.status === 'SNOOZED' && result.snoozeUntil) remaining.push({ ...noticeFromOccurrence(userId,result),
        id: noticeId(userId,result.reminderId,result.scheduledAt,result.round+1), round: result.round+1 });
      reminderStorage.setSnoozes(userId,remaining);
    } catch (error) {
      const status = isAxiosError(error) ? error.response?.status : undefined;
      const code = isAxiosError(error) ? error.response?.data?.code : undefined;
      // A missing endpoint during a backend rollout is retryable; only a confirmed missing entity is terminal.
      if (status !== 400 && status !== 403 && !(status === 404 && code === 3000)) break;
      reminderStorage.setSnoozes(userId,reminderStorage.snoozes(userId).filter(item =>
        item.reminderId !== pending.notice.reminderId || item.scheduledAt !== pending.notice.scheduledAt));
    }
    if (!owns(userId)) return;
    reminderStorage.setOutbox(userId,reminderStorage.outbox(userId).filter(item => item.id !== pending.id));
  }
}
function mergeSnoozes(userId: string, states: ReminderOccurrence[]) {
  const server = states.filter(item => item.status === 'SNOOZED' && item.snoozeUntil).map(item => ({
    ...noticeFromOccurrence(userId,item), id: noticeId(userId,item.reminderId,item.scheduledAt,item.round+1), round: item.round+1,
  }));
  const local = reminderStorage.snoozes(userId).filter(item => {
    if (item.fireAt < reminderStorage.now()-900000) return false;
    const remote = states.find(row => row.reminderId === item.reminderId && row.scheduledAt === item.scheduledAt);
    return !remote || (remote.status !== 'SEEN' && remote.status !== 'CANCELLED');
  });
  reminderStorage.setSnoozes(userId,[...new Map([...local,...server].map(item => [item.id,item])).values()]);
}
export function bindReminderUser(userId: string | null) {
  const previous = reminderStorage.owner();
  reminderStorage.bind(userId);
  if (previous === userId) return Promise.resolve();
  return serial(async () => { await cancelReminderNotifications(); });
}
export function syncMobileReminders(userId: string, rearm = false) {
  return serial(async () => {
    if (!owns(userId)) return;
    // Re-arm the last downloaded slots before any network call, including an offline relaunch.
    if (rearm) await reconcileReminderNotifications(userId,reminderStorage.schedules(userId),true);
    await flush(userId);
    if (!owns(userId)) return;
    const { schedules,states,due } = await reminderApi.mobileState();
    if (!owns(userId)) return;
    reminderStorage.setSchedules(userId,schedules); reminderStorage.setSyncedAt(userId,Date.now());
    mergeSnoozes(userId,states);
    await Promise.all(states.filter(row => row.status !== 'UNREAD')
      .map(item => notifee.cancelNotification(noticeFromOccurrence(userId,item).id)));
    await reconcileReminderNotifications(userId,schedules);
    await Promise.all(due.map(async item => {
      const notice = noticeFromOccurrence(userId,item);
      const pending = reminderStorage.outbox(userId).some(row => row.notice.id === notice.id);
      if (!pending) await displayDueReminder(notice);
    }));
  });
}
async function handleAction(notice: ReminderNotice, action: 'SEEN' | 'SNOOZE') {
  if (!owns(notice.userId)) { await notifee.cancelNotification(notice.id); return; }
  const userId = notice.userId;
  if (reminderStorage.outbox(userId).some(item => item.id === notice.id)) return;
  const clickedAt = Math.max(notice.fireAt,reminderStorage.now());
  const actionAt = new Date(clickedAt).toISOString();
  reminderStorage.setOutbox(userId,[...reminderStorage.outbox(userId),{
    id: notice.id, userId, notice, input: { reminderId: notice.reminderId, scheduledAt: notice.scheduledAt,
      round: notice.round, action, actionAt },
  }]);
  reminderStorage.markDelivered(userId,notice.id);
  await notifee.cancelNotification(notice.id);
  const snoozes = reminderStorage.snoozes(userId).filter(item => item.reminderId !== notice.reminderId || item.scheduledAt !== notice.scheduledAt);
  if (action === 'SNOOZE') snoozes.push({ ...notice, round: notice.round+1,
    id: noticeId(userId,notice.reminderId,notice.scheduledAt,notice.round+1), fireAt: clickedAt+600000 });
  reminderStorage.setSnoozes(userId,snoozes);
  await reconcileReminderNotifications(userId,reminderStorage.schedules(userId));
  await flush(userId);
  await reconcileReminderNotifications(userId,reminderStorage.schedules(userId));
}
export function handleReminderEvent(event: Event) {
  return serial(async () => {
    const notice = parseReminderNotice(event.detail.notification?.data);
    if (!notice) return;
    if (!owns(notice.userId)) { await notifee.cancelNotification(notice.id); return; }
    if (event.type === EventType.DELIVERED) {
      reminderStorage.markDelivered(notice.userId,notice.id);
      await reconcileReminderNotifications(notice.userId,reminderStorage.schedules(notice.userId));
    } else if (event.type === EventType.ACTION_PRESS) {
      const id = event.detail.pressAction?.id;
      if (id === 'reminder-seen' || id === 'reminder-snooze') await handleAction(notice,id === 'reminder-seen' ? 'SEEN' : 'SNOOZE');
    }
  });
}
export function updateDeviceReminders(userId: string, enabled: boolean) {
  reminderStorage.setEnabled(userId,enabled);
  return serial(() => reconcileReminderNotifications(userId,reminderStorage.schedules(userId)));
}

