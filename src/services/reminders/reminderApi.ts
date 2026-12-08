import axiosClient from '@/utils/axiosClient';
import type { ApiResponse } from '@/types/base';
import type { MeasurementReminder, ReminderInput, MobileReminderState, ReminderOccurrence, ReminderAction } from '@/types/reminder';
import { reminderStorage } from './reminderStorage';

const base = '/api/member/reminders';
async function get<T>(path: string): Promise<T> {
  const started = Date.now();
  const response = await axiosClient.get<ApiResponse<T>>(base + path);
  const finished = Date.now();
  const serverDate = response.headers.date;
  if (typeof serverDate === 'string' && finished-started < 5000)
    reminderStorage.setClockOffset(Date.parse(serverDate)+500-(started+finished)/2);
  return response.data.data;
}
export const reminderApi = {
  list: () => get<MeasurementReminder[]>(''),
  mobileState: () => get<MobileReminderState>('/mobile-state'),
  async save(input: ReminderInput, id?: string) {
    const payload = { title: input.title.trim(), time: input.time, weekdays: input.weekdays, enabled: input.enabled };
    return id ? axiosClient.put(base + '/' + id, payload) : axiosClient.post(base, payload);
  },
  remove: (id: string) => axiosClient.delete(base + '/' + id),
  async mobileAction(input: ReminderAction) {
    return (await axiosClient.post<ApiResponse<ReminderOccurrence>>(base + '/mobile-actions', input)).data.data;
  },

};

