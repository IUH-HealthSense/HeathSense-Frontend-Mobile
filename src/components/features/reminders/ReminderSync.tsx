import { useEffect } from 'react';
import { AppState } from 'react-native';
import notifee, { EventType } from '@notifee/react-native';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { useAuthStore } from '@/services/authentication/authStore';
import { bindReminderUser, handleReminderEvent, syncMobileReminders } from '@/services/reminders/reminderRuntime';
import { reminderStorage } from '@/services/reminders/reminderStorage';
import { REMINDER_PREFIX } from '@/services/reminders/reminderPlan';
import { queryClient } from '@/utils/queryClient';
import i18n from '@/i18n';

export function ReminderSync() {
  const router = useRouter();
  const initialized = useAuthStore(state => state.isInitialized);
  const userId = useAuthStore(state => state.isAuthenticated && state.user?.role === 'MEMBER' ? String(state.user.userId) : null);
  useEffect(() => {
    if (!initialized) return;
    let disposed = false;
    const sync = (rearm = false) => {
      if (disposed || !userId || AppState.currentState !== 'active') return;
      void syncMobileReminders(userId,rearm).catch(() => {}); // Keep the last downloaded alarms when temporarily offline.
    };
    const resume = () => sync(true);
    void bindReminderUser(userId).then(resume).catch(() => {});
    const state = AppState.addEventListener('change',value => { if (value === 'active') resume(); });
    const timer = setInterval(() => sync(),30000);
    i18n.on('languageChanged',resume);
    const unsubscribe = notifee.onForegroundEvent(event => {
      void handleReminderEvent(event).then(() => {
        if (event.type === EventType.ACTION_PRESS) void queryClient.invalidateQueries({ queryKey: ['mobile-reminders',userId] });
      }).catch(() => {});
      if (event.type === EventType.PRESS && event.detail.notification?.id?.startsWith(REMINDER_PREFIX)
          && userId && reminderStorage.owner() === userId) router.push('/reminders' as Href);
    });
    void notifee.getInitialNotification().then(initial => {
      if (!disposed && userId && initial?.notification.id?.startsWith(REMINDER_PREFIX)
          && reminderStorage.owner() === userId) router.push('/reminders' as Href);
    }).catch(() => {});
    return () => { disposed = true; state.remove(); clearInterval(timer); i18n.off('languageChanged',resume); unsubscribe(); };
  }, [initialized,userId,router]);
  return null;
}

