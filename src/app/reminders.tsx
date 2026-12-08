import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronLeft, Plus } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { isAxiosError } from 'axios';
import { ScreenWrapper } from '@/components/layout/ScreenWrapper';
import { useAuthStore } from '@/services/authentication/authStore';
import { useReminders } from '@/hooks/useReminders';
import { ReminderCard } from '@/components/features/reminders/ReminderCard';
import { ReminderEditor } from '@/components/features/reminders/ReminderEditor';
import { ReminderDeviceSettings } from '@/components/features/reminders/ReminderDeviceSettings';
import type { MeasurementReminder } from '@/types/reminder';

function mutationError(error: unknown, fallback: string) {
  if (isAxiosError(error) && typeof error.response?.data?.message === 'string') return error.response.data.message as string;
  return fallback;
}
function Schedules({ state }: { state: ReturnType<typeof useReminders> }) {
  const { t } = useTranslation('reminders');
  function remove(item: MeasurementReminder) {
    Alert.alert(t('deleteTitle'),t('deleteDescription',{ title: item.title }),[
      { text: t('cancel'),style: 'cancel' },{ text: t('delete'),style: 'destructive',onPress: () => state.remove(item.id) },
    ]);
  }
  if (state.schedules.isPending) return <ActivityIndicator />;
  if (state.schedules.isError) return <Pressable accessibilityRole="button" onPress={() => void state.schedules.refetch()}><Text className="text-center text-red-600">{t('loadError')}</Text></Pressable>;
  if (!state.schedules.data.length) return <View className="rounded-3xl border border-dashed border-slate-300 p-7">
    <Text className="text-center text-lg font-bold text-slate-900">{t('emptyTitle')}</Text>
    <Text className="mt-2 text-center text-sm leading-6 text-slate-500">{t('emptyDescription')}</Text>
  </View>;
  return <View style={{ gap: 12 }}>{state.schedules.data.map(item => <ReminderCard key={item.id} item={item} busy={state.mutation.isPending}
    onEdit={() => { state.mutation.reset(); state.setEditor(item); }} onToggle={() => state.toggle(item)} onRemove={() => remove(item)} />)}</View>;
}
function MemberReminders({ userId }: { userId: string }) {
  const { t } = useTranslation('reminders');
  const router = useRouter();
  const state = useReminders(userId);
  const error = state.mutation.isError ? mutationError(state.mutation.error,t('saveError')) : undefined;
  return <ScreenWrapper title={t('title')} description={t('vietnamTime')}
    headerLeft={<Pressable accessibilityRole="button" accessibilityLabel={t('back')} onPress={() => router.back()} className="p-2"><ChevronLeft size={24} color="#132A42" /></Pressable>}>
    <View className="px-5 pb-8 pt-4" style={{ gap: 18 }}>
      <ReminderDeviceSettings state={state} />
      <Pressable accessibilityRole="button" disabled={state.mutation.isPending} onPress={() => { state.mutation.reset(); state.setEditor('create'); }}
        className="flex-row items-center justify-center rounded-2xl bg-primary p-4" style={{ gap: 8 }}>
        <Plus size={20} color="white" /><Text className="font-bold text-white">{t('create')}</Text>
      </Pressable>
      {error && !state.editor && <Text accessibilityRole="alert" className="text-red-600">{error}</Text>}
      <Schedules state={state} />
    </View>
    {state.editor && <ReminderEditor key={typeof state.editor === 'string' ? 'create' : state.editor.id}
      initial={typeof state.editor === 'object' ? state.editor : undefined} busy={state.mutation.isPending} error={error}
      onSave={state.save} onClose={() => state.setEditor(null)} />}
  </ScreenWrapper>;
}
export default function RemindersScreen() {
  const { t } = useTranslation('reminders');
  const user = useAuthStore(state => state.user);
  if (user?.role !== 'MEMBER') return <ScreenWrapper title={t('title')}><Text className="p-5">{t('membersOnly')}</Text></ScreenWrapper>;
  return <MemberReminders key={String(user.userId)} userId={String(user.userId)} />;
}

