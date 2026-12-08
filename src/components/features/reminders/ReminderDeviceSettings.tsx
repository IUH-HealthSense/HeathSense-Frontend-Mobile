import { Pressable, Text, View } from 'react-native';
import notifee from '@notifee/react-native';
import { BellRing, Volume2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { THEME } from '@/constants/theme';
import type { useReminders } from '@/hooks/useReminders';

export function ReminderDeviceSettings({ state }: { state: ReturnType<typeof useReminders> }) {
  const { t } = useTranslation('reminders');
  return <View className="rounded-3xl border border-blue-100 bg-blue-50 p-5" style={{ gap: 12 }}>
    <View className="flex-row items-center" style={{ gap: 8 }}><BellRing size={20} color={THEME.colors.primary} />
      <Text className="flex-1 text-base font-bold text-slate-900">{t('deviceTitle')}</Text></View>
    <Text className="text-sm leading-5 text-slate-600">{t('deviceDescription')}</Text>
    <Pressable accessibilityRole="button" disabled={state.deviceBusy} onPress={() => void state.toggleDevice()}
      className={state.enabled ? 'rounded-xl border border-blue-200 bg-white p-3' : 'rounded-xl bg-primary p-3'}>
      <Text className={state.enabled ? 'text-center font-bold text-primary' : 'text-center font-bold text-white'}>
        {state.enabled ? t('disableDevice') : t('enableDevice')}
      </Text>
    </Pressable>
    {!state.permission.allowed && <Pressable accessibilityRole="button" onPress={() => void notifee.openNotificationSettings().catch(() => {})}>
      <Text className="text-sm text-primary">{t('permissionHint')}</Text>
    </Pressable>}
    {!state.permission.exact && <Pressable accessibilityRole="button" onPress={() => void notifee.openAlarmPermissionSettings().catch(() => {})}>
      <Text className="text-sm text-amber-800">{t('alarmHint')}</Text>
    </Pressable>}
    <Pressable accessibilityRole="button" disabled={state.deviceBusy} onPress={() => void state.testNotification()} className="flex-row items-center py-2" style={{ gap: 7 }}>
      <Volume2 size={18} color={THEME.colors.primary} /><Text className="font-semibold text-primary">{t('test')}</Text>
    </Pressable>
    {state.deviceError && <Text accessibilityRole="alert" className="text-sm text-red-600">{t('syncError')}</Text>}
    <Text className="text-xs leading-5 text-slate-500">{t('syncHint')}</Text>
  </View>;
}

