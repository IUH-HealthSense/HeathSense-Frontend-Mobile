import notifee, { AlarmType, AndroidImportance, AndroidNotificationSetting, AndroidVisibility, AuthorizationStatus, TriggerType } from '@notifee/react-native';
import type { Notification, TimestampTrigger } from '@notifee/react-native';
import { Platform } from 'react-native';
import i18n, { currentLanguage } from '@/i18n';
import type { ReminderNotice, MeasurementReminder } from '@/types/reminder';
import { REMINDER_PREFIX, REMINDER_TEST_PREFIX, buildReminderPlan, deviceAlarmTimestamp, parseReminderNotice } from './reminderPlan';
import { reminderStorage } from './reminderStorage';

export const REMINDER_CHANNEL = 'healthsense-measurements-v1';
export async function reminderPermissions(request = false) {
  const settings = request ? await notifee.requestPermission() : await notifee.getNotificationSettings();
  const channel = Platform.OS === 'android' ? await notifee.getChannel(REMINDER_CHANNEL) : null;
  return { allowed: settings.authorizationStatus >= AuthorizationStatus.AUTHORIZED && !channel?.blocked,
    exact: Platform.OS !== 'android' || settings.android?.alarm === AndroidNotificationSetting.ENABLED };
}
async function channel() {
  if (Platform.OS === 'ios') await notifee.setNotificationCategories([{ id: 'hs-reminder', actions: [
    { id: 'reminder-seen', title: i18n.t('reminders:seen') },
    { id: 'reminder-snooze', title: i18n.t('reminders:snooze') },
  ] }]);
  if (Platform.OS === 'android') await notifee.createChannel({
    id: REMINDER_CHANNEL, name: i18n.t('reminders:channel'), importance: AndroidImportance.HIGH,
    sound: 'default', vibration: true, vibrationPattern: [300,200,300,200],
  });
}
export function reminderNotification(notice: ReminderNotice): Notification {
  return { id: notice.id, title: i18n.t('reminders:notificationTitle'), body: i18n.t('reminders:notificationBody'),
    data: { userId: notice.userId, reminderId: notice.reminderId, scheduledAt: notice.scheduledAt,
      fireAt: String(notice.fireAt), round: String(notice.round), language: currentLanguage() },
    android: { channelId: REMINDER_CHANNEL, importance: AndroidImportance.HIGH, sound: 'default',
      visibility: AndroidVisibility.PRIVATE, autoCancel: true, smallIcon: 'ic_launcher',
      pressAction: { id: 'reminder-open', launchActivity: 'default' },
      actions: [
        { title: i18n.t('reminders:seen'), pressAction: { id: 'reminder-seen' } },
        { title: i18n.t('reminders:snooze'), pressAction: { id: 'reminder-snooze' } },
      ],
    },
    ios: { sound: 'default', categoryId: 'hs-reminder', foregroundPresentationOptions: { alert: true, sound: true, badge: false } },
  };
}
export async function cancelReminderNotifications(userId?: string) {
  const [ids, displayed] = await Promise.all([notifee.getTriggerNotificationIds(), notifee.getDisplayedNotifications()]);
  const owned = new Set([...ids, ...displayed.map(item => item.id ?? item.notification.id ?? '')]);
  const prefix = userId ? REMINDER_PREFIX + userId + ':' : REMINDER_PREFIX;
  const testPrefix = userId ? REMINDER_TEST_PREFIX + userId + ':' : REMINDER_TEST_PREFIX;
  await Promise.all([...owned].filter(id => id.startsWith(prefix) || id.startsWith(testPrefix)).map(id => notifee.cancelNotification(id)));
}
/** Invalidates the owner synchronously; delayed async tasks must not recreate this account's alarms. */
export function revokeReminderNotifications() {
  const previous = reminderStorage.owner();
  reminderStorage.bind(null);
  if (previous) void cancelReminderNotifications(previous).catch(() => {});
}
export async function scheduleNotice(notice: ReminderNotice, exact: boolean) {
  if (reminderStorage.owner() !== notice.userId || !reminderStorage.enabled(notice.userId)) return;
  await channel();
  const trigger: TimestampTrigger = { type: TriggerType.TIMESTAMP,
    timestamp: Math.max(Date.now()+1000,deviceAlarmTimestamp(notice.fireAt,reminderStorage.clockOffset())) };
  if (Platform.OS === 'android' && exact) trigger.alarmManager = { type: AlarmType.SET_EXACT_AND_ALLOW_WHILE_IDLE };
  const notification = reminderNotification(notice);
  notification.data = { ...notification.data, exact: String(exact) };
  await notifee.createTriggerNotification(notification,trigger);
  if (reminderStorage.owner() !== notice.userId || !reminderStorage.enabled(notice.userId))
    await notifee.cancelNotification(notice.id);
}
export async function reconcileReminderNotifications(userId: string, schedules: MeasurementReminder[], rearm = false) {
  if (reminderStorage.owner() !== userId) return 0;
  if (!reminderStorage.enabled(userId)) { await cancelReminderNotifications(); return 0; }
  const permission = await reminderPermissions();
  if (!permission.allowed) { await cancelReminderNotifications(); return 0; }
  const pending = await notifee.getTriggerNotifications();
  // Retire already-scheduled diagnostic alarms from older app versions.
  await Promise.all(pending.filter(item => item.notification.id?.startsWith(REMINDER_TEST_PREFIX))
    .map(item => notifee.cancelNotification(item.notification.id!)));
  const other = pending.filter(item => !item.notification.id?.startsWith(REMINDER_PREFIX)
    && !item.notification.id?.startsWith(REMINDER_TEST_PREFIX)).length;
  const plan = buildReminderPlan(userId,schedules,reminderStorage.now(),reminderStorage.snoozes(userId),Math.min(40,48-other));
  const wanted = new Set(plan.map(item => item.id));
  const enabled = new Set(schedules.filter(item => item.enabled).map(item => item.id));
  await Promise.all(pending.map(item => item.notification.id ?? '')
    .filter(id => id.startsWith(REMINDER_PREFIX) && !wanted.has(id)).map(id => notifee.cancelNotification(id)));
  const displayed = await notifee.getDisplayedNotifications();
  await Promise.all(displayed.map(item => parseReminderNotice(item.notification.data))
    .filter((notice): notice is ReminderNotice => Boolean(notice && (notice.userId !== userId || !enabled.has(notice.reminderId))))
    .map(notice => notifee.cancelNotification(notice.id)));
  const byId = new Map(pending.map(item => [item.notification.id,item]));
  // Finish cancellations first to free native trigger capacity, then create independent slots together.
  await Promise.all(plan.map(async notice => {
    if (reminderStorage.owner() !== userId) return;
    const existing = byId.get(notice.id);
    // Notifee's persisted row does not prove Android still has the alarm after a force-stop.
    if (!rearm && existing && existing.notification.data?.language === currentLanguage()
        && existing.notification.data?.exact === String(permission.exact)
        && existing.trigger.type === TriggerType.TIMESTAMP
        && Math.abs(existing.trigger.timestamp-deviceAlarmTimestamp(notice.fireAt,reminderStorage.clockOffset())) < 2000) return;
    await scheduleNotice(notice,permission.exact);
  }));
  return plan.length;
}
export async function displayDueReminder(notice: ReminderNotice) {
  if (reminderStorage.owner() !== notice.userId || !reminderStorage.enabled(notice.userId)
      || reminderStorage.delivered(notice.userId).includes(notice.id)) return;
  if (!(await reminderPermissions()).allowed) return;
  await channel();
  if (reminderStorage.owner() !== notice.userId) return;
  await notifee.displayNotification(reminderNotification(notice));
  reminderStorage.markDelivered(notice.userId,notice.id);
  if (reminderStorage.owner() !== notice.userId) await notifee.cancelNotification(notice.id);
}
export async function testReminderNotification() {
  await channel();
  const userId = reminderStorage.owner();
  const notification: Notification = { id: REMINDER_TEST_PREFIX + (userId ?? 'guest') + ':test', title: i18n.t('reminders:testTitle'),
    body: i18n.t('reminders:testBody'), android: { channelId: REMINDER_CHANNEL, importance: AndroidImportance.HIGH,
      sound: 'default', pressAction: { id: 'reminder-open', launchActivity: 'default' } }, ios: { sound: 'default' } };
  await notifee.displayNotification(notification);
}

