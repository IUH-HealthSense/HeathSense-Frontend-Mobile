import notifee from '@notifee/react-native';
import { handleReminderEvent } from './reminderRuntime';
// Register before Expo Router mounts so Android quick actions also work with the UI process closed.
notifee.onBackgroundEvent(async event => { await handleReminderEvent(event).catch(() => {}); });

