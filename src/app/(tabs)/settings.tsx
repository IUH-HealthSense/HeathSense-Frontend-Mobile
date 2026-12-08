import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { ScreenWrapper } from '@/components/layout/ScreenWrapper';
import { BackgroundGradient } from '@/components/ui/BackgroundGradient';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { useAuthStore } from '@/services/authentication/authStore';
import { useLogoutMutation } from '@/hooks/mutations/useAuthMutations';
import { useBLE } from '@/context/BLEContext';
import { LogoutButton } from '@/components/features/auth/LogoutButton';
import {
  AlertTriangle,
  Battery,
  BellRing,
  ChevronRight,
  Globe,
  Info,
  Radio,
  ShieldCheck,
  Trash2,
  User as UserIcon,
  Watch,
} from 'lucide-react-native';
import { THEME } from '@/constants/theme';
import { LanguageSegment } from '@/components/ui/LanguageSwitch';
import { useTranslation } from 'react-i18next';

export default function SettingsScreen() {
  const { t } = useTranslation('settings');
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const logoutMutation = useLogoutMutation();
  const { knownDevice, connectedDevice, forgetDevice, batteryLevel, sendTestSos } = useBLE();
  const role = user?.role || 'MEMBER';

  const handleLogout = async () => {
    await logoutMutation.mutateAsync();
    router.replace('/(public)/login' as any);
  };

  return (
    <ScreenWrapper
      title={t('common:tabs.settings')}
      withBottomNav
      statusBarStyle="dark"
      backgroundComponent={<BackgroundGradient />}
    >
      <View className="px-5 mt-3 mb-6">
        <View
          className="bg-white rounded-3xl border border-[#D8ECE3] overflow-hidden"
          style={{ boxShadow: '0 6px 18px rgba(19, 42, 66, 0.05)' }}
        >
          {/* Tài khoản & Hồ sơ cá nhân */}
          <TouchableOpacity
            onPress={() => router.push('/profile' as any)}
            activeOpacity={0.75}
            className="px-4 py-4 flex-row items-center bg-[#F4FBF8]"
          >
            <View className="w-12 h-12 bg-primary/10 rounded-2xl items-center justify-center mr-3.5">
              <UserIcon size={24} color={THEME.colors.primary} />
            </View>
            <View className="flex-1 min-w-0">
              <Text className="text-base font-extrabold text-[#132A42]" numberOfLines={1}>
                {user?.fullName || t('account.profile')}
              </Text>
              <Text className="text-xs text-[#52697D] mt-0.5" numberOfLines={1}>
                {user?.email || t('profile:page.subtitle')}
              </Text>
              <View className="flex-row items-center mt-1.5 bg-[#E6F3FE] self-start px-2 py-0.5 rounded-full">
                <ShieldCheck size={11} color="#145EA8" style={{ marginRight: 4 }} />
                <Text className="text-[10px] font-bold text-[#145EA8] uppercase">
                  {t(`profile:role.${role}`, { defaultValue: role })}
                </Text>
              </View>
            </View>
            <ChevronRight size={18} color="#94A3B8" />
          </TouchableOpacity>

          {/* Thiết bị đeo Bluetooth */}
          <View className="px-4 py-3.5 border-t border-slate-100">
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center flex-1 mr-2">
                <View className="w-9 h-9 bg-[#E6F3FE] rounded-xl items-center justify-center mr-3">
                  <Watch size={18} color={THEME.colors.primary} />
                </View>
                <View className="flex-1 min-w-0">
                  <Text className="text-sm font-bold text-[#132A42]" numberOfLines={1}>
                    {knownDevice ? knownDevice.name || t('device.wearable') : t('device.notPaired')}
                  </Text>
                  <Text className="text-xs text-[#52697D] mt-0.5" numberOfLines={1}>
                    {connectedDevice
                      ? t('device.statusConnected')
                      : knownDevice
                        ? t('device.statusDisconnected')
                        : t('device.tapToScan')}
                  </Text>
                </View>
              </View>
              {connectedDevice && batteryLevel !== null ? (
                <View className="flex-row items-center bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                  <Battery color="#10B981" size={13} style={{ marginRight: 4 }} />
                  <Text className="text-xs font-bold text-emerald-700">{batteryLevel}%</Text>
                </View>
              ) : null}
            </View>

            <View className="flex-row mt-3" style={{ gap: 8 }}>
              <TouchableOpacity
                onPress={() => router.push('/(public)/scan' as any)}
                activeOpacity={0.8}
                className="flex-1 bg-primary py-2.5 px-3.5 rounded-xl flex-row items-center justify-center"
                style={{ gap: 6 }}
              >
                <Radio color="#FFFFFF" size={15} />
                <Text className="text-xs font-bold text-white">
                  {knownDevice ? t('device.rescan') : t('device.findAndConnect')}
                </Text>
              </TouchableOpacity>

              {knownDevice ? (
                <TouchableOpacity
                  onPress={() => void forgetDevice()}
                  activeOpacity={0.8}
                  className="bg-red-50 border border-red-200 py-2.5 px-3.5 rounded-xl flex-row items-center justify-center"
                  style={{ gap: 5 }}
                >
                  <Trash2 color={THEME.colors.error} size={15} />
                  <Text className="text-xs font-bold text-destructive">{t('device.unpair')}</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {connectedDevice ? (
              <TouchableOpacity
                onPress={() => void sendTestSos()}
                activeOpacity={0.8}
                className="mt-2 bg-red-50 border border-red-200 py-2.5 px-3.5 rounded-xl flex-row items-center justify-center"
                style={{ gap: 6 }}
              >
                <AlertTriangle color="#DC2626" size={15} />
                <Text className="text-xs font-bold text-red-600">
                  {t('device.testSos', { defaultValue: 'Kiểm tra SOS (Giả lập té ngã)' })}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {role === 'MEMBER' && (
            <TouchableOpacity onPress={() => router.push('/reminders')} activeOpacity={0.75}
              className="flex-row items-center border-t border-slate-100 px-4 py-4">
              <View className="mr-3 rounded-xl bg-blue-50 p-2.5"><BellRing size={20} color={THEME.colors.primary} /></View>
              <View className="flex-1"><Text className="text-sm font-bold text-[#132A42]">{t('reminders:title')}</Text>
                <Text className="mt-1 text-xs text-[#52697D]">{t('reminders:settingsSubtitle')}</Text></View>
              <ChevronRight size={18} color="#94A3B8" />
            </TouchableOpacity>
          )}

          {/* Ngôn ngữ */}
          <View className="px-4 py-3.5 border-t border-slate-100">
            <View className="flex-row items-center mb-2.5">
              <View className="w-9 h-9 bg-[#EEFBF5] rounded-xl items-center justify-center mr-3">
                <Globe size={18} color="#16A37A" />
              </View>
              <Text className="text-sm font-bold text-[#132A42] flex-1">
                {t('common:language.label')}
              </Text>
            </View>
            <LanguageSegment />
          </View>

          {/* Thông tin ứng dụng */}
          <View className="px-4 py-3.5 border-t border-slate-100 flex-row items-center">
            <View className="w-9 h-9 bg-[#F4F1FF] rounded-xl items-center justify-center mr-3">
              <Info size={18} color="#7A61DF" />
            </View>
            <View className="flex-1">
              <Text className="text-sm font-bold text-[#132A42]">{t('about.appName')}</Text>
              <Text className="text-xs text-[#52697D] mt-0.5">
                {t('about.version', { version: Constants.expoConfig?.version ?? '--' })}
              </Text>
            </View>
          </View>

          {/* Đăng xuất */}
          <View className="border-t border-slate-100">
            <LogoutButton
              user={user}
              onLogout={handleLogout}
              isLoading={logoutMutation.isPending}
              showProfileCard={false}
              variant="row"
            />
          </View>
        </View>
      </View>
    </ScreenWrapper>
  );
}
