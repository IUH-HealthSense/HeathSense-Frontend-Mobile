import type { MeasurementReminder, ReminderNotice, ReminderOccurrence } from '@/types/reminder';
export const REMINDER_PREFIX = 'hs-reminder:';
export const REMINDER_TEST_PREFIX = 'hs-reminder-test:';
/** HTTP Date has one-second precision; ignore sampling jitter smaller than five seconds. */
export function effectiveClockOffset(offset: number) {
  return Number.isFinite(offset) && Math.abs(offset) >= 5000 ? Math.round(offset/1000)*1000 : 0;
}
export function deviceAlarmTimestamp(serverTimestamp: number, offset: number) {
  return serverTimestamp-effectiveClockOffset(offset);
}
const DAY = 86400000;
const VN_OFFSET = 7 * 60 * 60 * 1000;
export function noticeId(userId: string, reminderId: string, scheduledAt: string, round = 0) {
  return REMINDER_PREFIX + userId + ':' + reminderId + ':' + Date.parse(scheduledAt) + ':' + round;
}
export function noticeFromOccurrence(userId: string, item: ReminderOccurrence): ReminderNotice {
  return { id: noticeId(userId, item.reminderId, item.scheduledAt, item.round), userId, reminderId: item.reminderId,
    scheduledAt: item.scheduledAt, fireAt: Date.parse(item.snoozeUntil ?? item.scheduledAt), round: item.round };
}
/** Vietnam calendar arithmetic uses UTC getters with a fixed +07 offset, independent of device time zone. */
export function buildReminderPlan(userId: string, schedules: MeasurementReminder[], now: number,
  snoozes: ReminderNotice[] = [], capacity = 40): ReminderNotice[] {
  const local = new Date(now + VN_OFFSET);
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - VN_OFFSET;
  const plan: ReminderNotice[] = [];
  for (const schedule of schedules.filter(item => item.enabled)) {
    const parts = schedule.time.split(':').map(Number);
    const [hour, minute] = parts;
    if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) continue;
    for (let day = 0; day < 35; day++) {
      const date = midnight + day * DAY;
      const weekday = new Date(date + VN_OFFSET).getUTCDay() || 7;
      const fireAt = date + hour * 3600000 + minute * 60000;
      if (fireAt <= now || !schedule.weekdays.includes(weekday)) continue;
      const scheduledAt = new Date(fireAt).toISOString();
      plan.push({ id: noticeId(userId,schedule.id,scheduledAt), userId, reminderId: schedule.id, scheduledAt, fireAt, round: 0 });
    }
  }
  const enabled = new Set(schedules.filter(item => item.enabled).map(item => item.id));
  for (const item of snoozes) if (item.userId === userId && item.fireAt > now && enabled.has(item.reminderId)) plan.push(item);
  return [...new Map(plan.map(item => [item.id, item])).values()].sort((a,b) => a.fireAt-b.fireAt).slice(0, Math.max(0,capacity));
}
export function parseReminderNotice(data: Record<string, unknown> | undefined): ReminderNotice | null {
  if (!data || typeof data.userId !== 'string' || typeof data.reminderId !== 'string' || typeof data.scheduledAt !== 'string') return null;
  const fireAt = Number(data.fireAt), round = Number(data.round);
  if (!Number.isFinite(fireAt) || !Number.isFinite(Date.parse(data.scheduledAt)) || !Number.isInteger(round) || round < 0) return null;
  return { id: noticeId(data.userId,data.reminderId,data.scheduledAt,round), userId: data.userId,
    reminderId: data.reminderId, scheduledAt: data.scheduledAt, fireAt, round };
}

