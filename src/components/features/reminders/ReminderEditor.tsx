import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MeasurementReminder, ReminderInput } from '@/types/reminder';
import { THEME } from '@/constants/theme';

interface Props { initial?: MeasurementReminder; busy: boolean; error?: string; onSave: (input: ReminderInput) => void; onClose: () => void }
function useEditor(initial: MeasurementReminder | undefined, onSave: Props['onSave']) {
  const [title,setTitle] = useState(initial?.title ?? '');
  const [hour,setHour] = useState(() => initial?.time.slice(0,2) ?? '08');
  const [minute,setMinute] = useState(() => initial?.time.slice(3,5) ?? '00');
  const [days,setDays] = useState(initial?.weekdays ?? [1,2,3,4,5,6,7]);
  const validTime = /^\d{1,2}$/.test(hour) && /^\d{1,2}$/.test(minute) && +hour <= 23 && +minute <= 59;
  const save = () => { if (validTime && days.length && title.trim()) onSave({
    title: title.trim(), time: hour.padStart(2,'0') + ':' + minute.padStart(2,'0'), weekdays: days, enabled: initial?.enabled ?? true,
  }); };
  const toggle = (day: number) => setDays(previous => previous.includes(day) ? previous.filter(value => value !== day) : [...previous,day].sort());
  return { title,setTitle,hour,setHour,minute,setMinute,days,validTime,save,toggle,canSave: validTime && days.length > 0 && Boolean(title.trim()) };
}
export function ReminderEditor({ initial,busy,error,onSave,onClose }: Props) {
  const { t } = useTranslation('reminders');
  const insets = useSafeAreaInsets();
  const { title,setTitle,hour,setHour,minute,setMinute,days,validTime,save,toggle,canSave } = useEditor(initial,onSave);
  const disabled = busy || !canSave;
  return <Modal visible transparent animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1,justifyContent: 'flex-end',backgroundColor: 'rgba(15,23,42,0.5)' }}>
      <View accessibilityViewIsModal style={{ maxHeight: '92%',backgroundColor: 'white',borderTopLeftRadius: 28,borderTopRightRadius: 28,paddingBottom: Math.max(insets.bottom,20) }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 24,gap: 18 }}>
          <Text style={{ color: THEME.colors.textPrimary,fontSize: 22,fontWeight: '800' }}>{initial ? t('edit') : t('create')}</Text>
          <Text style={{ color: THEME.colors.textSecondary,fontSize: 13 }}>{t('vietnamTime')}</Text>
          <View style={{ gap: 8 }}>
            <Text style={{ fontWeight: '600',color: THEME.colors.textPrimary }}>{t('name')}</Text>
            <TextInput accessibilityLabel={t('name')} value={title} onChangeText={setTitle} maxLength={100}
              placeholder={t('placeholder')} style={{ borderWidth: 1,borderColor: '#D8E4EE',borderRadius: 12,padding: 14,color: THEME.colors.textPrimary }} />
          </View>
          <View style={{ flexDirection: 'row',gap: 12 }}>
            <View style={{ flex: 1,gap: 8 }}><Text>{t('hour')}</Text>
              <TextInput accessibilityLabel={t('hour')} keyboardType="number-pad" maxLength={2} value={hour} onChangeText={setHour}
                style={{ borderWidth: 1,borderColor: '#D8E4EE',borderRadius: 12,padding: 14,fontSize: 26,textAlign: 'center' }} /></View>
            <View style={{ flex: 1,gap: 8 }}><Text>{t('minute')}</Text>
              <TextInput accessibilityLabel={t('minute')} keyboardType="number-pad" maxLength={2} value={minute} onChangeText={setMinute}
                style={{ borderWidth: 1,borderColor: '#D8E4EE',borderRadius: 12,padding: 14,fontSize: 26,textAlign: 'center' }} /></View>
          </View>
          {!validTime && <Text style={{ color: THEME.colors.error }}>{t('invalidTime')}</Text>}
          <Text style={{ fontWeight: '600' }}>{t('repeat')}</Text>
          <View style={{ flexDirection: 'row',flexWrap: 'wrap',gap: 8 }}>
            {[1,2,3,4,5,6,7].map(day => <Pressable key={day} accessibilityRole="button" accessibilityState={{ selected: days.includes(day) }}
              onPress={() => toggle(day)} style={{ padding: 12,borderRadius: 12,backgroundColor: days.includes(day) ? THEME.colors.primary : '#EEF3F8' }}>
              <Text style={{ color: days.includes(day) ? 'white' : THEME.colors.textPrimary,fontWeight: '600' }}>{t('days.'+day)}</Text>
            </Pressable>)}
          </View>
          {error && <Text accessibilityRole="alert" style={{ color: THEME.colors.error }}>{error}</Text>}
          <View style={{ flexDirection: 'row',gap: 10 }}>
            <Pressable accessibilityRole="button" disabled={busy} onPress={onClose}
              style={{ flex: 1,padding: 16,borderRadius: 14,backgroundColor: '#EEF3F8',alignItems: 'center' }}><Text>{t('cancel')}</Text></Pressable>
            <Pressable accessibilityRole="button" disabled={disabled} onPress={save}
              style={{ flex: 1,padding: 16,borderRadius: 14,backgroundColor: THEME.colors.primary,alignItems: 'center',opacity: disabled ? 0.5 : 1 }}>
              <Text style={{ color: 'white',fontWeight: '700' }}>{busy ? t('saving') : t('save')}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

