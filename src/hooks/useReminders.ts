import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppState } from 'react-native';
import { reminderApi } from '@/services/reminders/reminderApi';
import { reminderPermissions, testReminderNotification } from '@/services/reminders/reminderNative';
import { syncMobileReminders, updateDeviceReminders } from '@/services/reminders/reminderRuntime';
import { reminderStorage } from '@/services/reminders/reminderStorage';
import type { MeasurementReminder, ReminderInput } from '@/types/reminder';

export function useReminders(userId: string) {
  const client = useQueryClient();
  const key = ['mobile-reminders',userId];
  const [editor,setEditor] = useState<MeasurementReminder | 'create' | null>(null);
  const [enabled,setEnabled] = useState(() => reminderStorage.enabled(userId));
  const [permission,setPermission] = useState({ allowed: false, exact: true });
  const [deviceBusy,setDeviceBusy] = useState(false);
  const [deviceError,setDeviceError] = useState(false);
  const schedules = useQuery({ queryKey: [...key,'schedules'],queryFn: reminderApi.list,refetchInterval: 30000 });
  const refreshPermission = useCallback(() => {
    void reminderPermissions().then(setPermission).catch(() => {});
    setEnabled(reminderStorage.enabled(userId));
  },[userId]);
  useFocusEffect(useCallback(() => {
    refreshPermission();
    void syncMobileReminders(userId,true).then(() => client.invalidateQueries({ queryKey: ['mobile-reminders',userId] })).catch(() => {});
    const subscription = AppState.addEventListener('change',value => { if (value === 'active') refreshPermission(); });
    return () => subscription.remove();
  },[userId,client,refreshPermission]));
  const mutation = useMutation({
    mutationFn: (operation: () => Promise<unknown>) => operation(),
    onSuccess: async () => {
      setEditor(null);
      await syncMobileReminders(userId).catch(() => { setDeviceError(true); });
      await client.invalidateQueries({ queryKey: key });
    },
  });
  async function toggleDevice() {
    setDeviceBusy(true); setDeviceError(false);
    try {
      const next = !reminderStorage.enabled(userId);
      const allowed = await reminderPermissions(next);
      setPermission(allowed);
      if (next && !allowed.allowed) return;
      await updateDeviceReminders(userId,next);
      setEnabled(next);
      if (next) await syncMobileReminders(userId);
    } catch { setDeviceError(true); }
    finally { setEnabled(reminderStorage.enabled(userId)); setDeviceBusy(false); }
  }
  async function testNotification() {
    setDeviceBusy(true); setDeviceError(false);
    try {
      const allowed = await reminderPermissions(true); setPermission(allowed);
      if (allowed.allowed) await testReminderNotification();
    } catch { setDeviceError(true); }
    finally { setDeviceBusy(false); }
  }
  const save = (input: ReminderInput) => mutation.mutate(() => reminderApi.save(input,typeof editor === 'object' ? editor?.id : undefined));
  const toggle = (item: MeasurementReminder) => mutation.mutate(() => reminderApi.save({ ...item,enabled: !item.enabled },item.id));
  const remove = (id: string) => mutation.mutate(() => reminderApi.remove(id));
  return { userId,editor,setEditor,enabled,permission,deviceBusy,deviceError,toggleDevice,testNotification,
    schedules,mutation,save,toggle,remove };
}

