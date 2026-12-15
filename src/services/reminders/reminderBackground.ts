import { NativeModules, Platform } from 'react-native';

// Register at top-level after expo-router/entry so Metro runtime initializes first,
// while Android quick actions still work when the UI process is closed.
// Lazy-load reminderRuntime inside the callback to avoid eager MMKV/i18n/axios startup side effects.
if (Platform.OS !== 'web' && NativeModules.NotifeeApiModule != null) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const notifee = require('@notifee/react-native').default as typeof import('@notifee/react-native').default;
    notifee.onBackgroundEvent(async (event) => {
      const { handleReminderEvent } = await import('./reminderRuntime');
      await handleReminderEvent(event).catch(() => {});
    });
  } catch (error) {
    if (__DEV__) {
      console.warn('[reminders] Failed to register background event handler:', error);
    }
  }
}

