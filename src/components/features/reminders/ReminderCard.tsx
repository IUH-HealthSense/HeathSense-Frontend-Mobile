import { Pressable, Switch, Text, View } from 'react-native';
import { BellRing, Pencil, Trash2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import type { MeasurementReminder } from '@/types/reminder';
import { THEME } from '@/constants/theme';
interface Props { item: MeasurementReminder; busy: boolean; onEdit: () => void; onToggle: () => void; onRemove: () => void }
export function ReminderCard({ item,busy,onEdit,onToggle,onRemove }: Props) {
  const { t,i18n } = useTranslation('reminders');
  const next = item.nextRunAt ? new Date(item.nextRunAt).toLocaleString(i18n.language,{ timeZone: 'Asia/Ho_Chi_Minh',day: '2-digit',month: '2-digit',hour: '2-digit',minute: '2-digit' }) : t('paused');
  return <View className="rounded-3xl border border-slate-200 bg-white p-5" style={{ gap: 12 }}>
    <View className="flex-row items-center" style={{ gap: 10 }}>
      <View className="rounded-xl bg-blue-50 p-2.5"><BellRing size={22} color={THEME.colors.primary} /></View>
      <Text className="flex-1 text-base font-bold text-slate-900">{item.title}</Text>
      <Switch accessibilityLabel={t('toggle',{ title: item.title })} disabled={busy} value={item.enabled} onValueChange={onToggle}
        trackColor={{ false: '#CBD5E1',true: '#90C4F0' }} thumbColor={item.enabled ? THEME.colors.primary : '#F1F5F9'} />
    </View>
    <Text className="text-4xl font-extrabold text-slate-900">{item.time.slice(0,5)}</Text>
    <Text className="text-sm text-slate-600">{[...item.weekdays].sort().map(day => t('days.'+day)).join(' · ')}</Text>
    <Text className="text-xs text-slate-500">{t('next',{ time: next })}</Text>
    <View className="flex-row justify-end border-t border-slate-100 pt-3" style={{ gap: 18 }}>
      <Pressable accessibilityRole="button" disabled={busy} onPress={onEdit} className="flex-row items-center py-2" style={{ gap: 5 }}>
        <Pencil size={16} color={THEME.colors.primary} /><Text className="font-semibold text-primary">{t('edit')}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" disabled={busy} onPress={onRemove} className="flex-row items-center py-2" style={{ gap: 5 }}>
        <Trash2 size={16} color={THEME.colors.error} /><Text style={{ color: THEME.colors.error,fontWeight: '600' }}>{t('delete')}</Text>
      </Pressable>
    </View>
  </View>;
}

