export interface ReminderInput { title: string; time: string; weekdays: number[]; enabled: boolean }
export interface MeasurementReminder extends ReminderInput { id: string; nextRunAt: string | null }
export interface ReminderOccurrence {
  id: string; reminderId: string; title: string; scheduledAt: string;
  status: 'UNREAD' | 'SEEN' | 'SNOOZED' | 'CANCELLED'; round: number; snoozeUntil: string | null;
}
/** Internal synchronization state for native notification actions; not a user-facing history. */
export interface MobileReminderState { schedules: MeasurementReminder[]; states: ReminderOccurrence[]; due: ReminderOccurrence[] }
export interface ReminderNotice {
  id: string; userId: string; reminderId: string; scheduledAt: string; fireAt: number; round: number;
}
export interface ReminderAction {
  reminderId: string; scheduledAt: string; round: number; action: 'SEEN' | 'SNOOZE'; actionAt: string;
}
export interface PendingReminderAction { id: string; userId: string; notice: ReminderNotice; input: ReminderAction }

