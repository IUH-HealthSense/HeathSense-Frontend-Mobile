import { useEffect, useRef } from 'react';
import { AppState, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BLEProvider } from '@/context/BLEContext';
import { GluestackUIProvider } from '@/components/ui/gluestack-ui-provider';
import { useAuthStore } from '@/services/authentication/authStore';
import { useWorkoutEngineStore } from '@/services/workout/workoutEngineStore';
import { usePendingPpgStore } from '@/services/ppg-management/pendingPpgStore';
import { ppgRecorder } from '@/services/ppg-management/ppgRecorder';
import { useBleStore } from '@/services/ble-management/bleStore';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '@/utils/queryClient';
import { THEME } from '@/constants/theme';
import { EmergencyAlertOverlay } from '@/components/features/emergency/EmergencyAlertOverlay';
import { ActiveWorkoutBanner } from '@/components/features/workout/ActiveWorkoutBanner';
import { AppErrorBoundary } from '@/components/ui/AppErrorBoundary';
import { ReminderSync } from '@/components/features/reminders/ReminderSync';
import '@/services/notifee-management/notifeeForegroundService';
import '@/services/reminders/reminderBackground';
import '@/global.css';
import '@/i18n';

export default function RootLayout() {
  const router = useRouter();
  const segments = useSegments();
  const initializeAuth = useAuthStore((state) => state.initializeAuth);
  const isInitialized = useAuthStore((state) => state.isInitialized);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const currentUserId = useAuthStore((state) => state.user?.userId ?? null);
  const previousUserIdRef = useRef<number | null>(null);
  const rehydrateWorkoutState = useWorkoutEngineStore((state) => state.rehydrateWorkoutState);
  const persistRuntimeSnapshot = useWorkoutEngineStore((state) => state.persistRuntimeSnapshot);

  useEffect(() => {
    initializeAuth();
    rehydrateWorkoutState();
    usePendingPpgStore.getState().hydrate();
  }, [initializeAuth, rehydrateWorkoutState]);

  // Đăng xuất hoặc đổi tài khoản: bỏ kết quả đo vừa rồi của người trước khỏi bộ nhớ, để màn hình
  // của người sau không hiển thị nhầm (AFibScreeningCard dùng kết quả này khi chưa tải được lịch sử)
  useEffect(() => {
    const previousUserId = previousUserIdRef.current;
    previousUserIdRef.current = currentUserId;
    if (previousUserId != null && previousUserId !== currentUserId) {
      useBleStore.getState().setRecordingState({ aiAnalysisResult: null, recordingError: null });
    }
  }, [currentUserId]);

  // Tự động thử đồng bộ lại các bản đo AFib 72s đang lưu tạm khi đã đăng nhập
  useEffect(() => {
    if (!isInitialized || !isAuthenticated) return;
    if (usePendingPpgStore.getState().items.length > 0) {
      void ppgRecorder.retryAllPendingUploads({ silent: true });
    }
  }, [isInitialized, isAuthenticated]);

  // Lưu ngay trạng thái luyện tập vào MMKV khi app chuyển xuống nền, và tự thử gửi bản đo PPG chờ khi mở lại app
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        persistRuntimeSnapshot();
      } else if (
        nextState === 'active' &&
        useAuthStore.getState().isAuthenticated &&
        usePendingPpgStore.getState().items.length > 0
      ) {
        void ppgRecorder.retryAllPendingUploads({ silent: true });
      }
    });
    return () => sub.remove();
  }, [persistRuntimeSnapshot]);

  // Khi phiên hết hạn / bị xóa trên Redis -> onAuthFailed set isAuthenticated=false -> đẩy ngay về màn đăng nhập
  useEffect(() => {
    if (!isInitialized) return;
    const firstSegment = segments[0];
    const inPublicGroup = firstSegment === '(public)';
    if (!isAuthenticated && firstSegment && !inPublicGroup) {
      router.replace('/(public)/login' as any);
    }
  }, [isInitialized, isAuthenticated, segments, router]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <GluestackUIProvider mode="light">
            <BLEProvider>
              <AppErrorBoundary>
                <View style={{ flex: 1, backgroundColor: THEME.colors.canvas }}>
                  <Stack
                    screenOptions={{
                      headerShown: false,
                      contentStyle: { backgroundColor: THEME.colors.canvas },
                      animation: 'slide_from_right',
                    }}
                  >
                    <Stack.Screen name="(tabs)" />
                    <Stack.Screen name="(public)" />
                    <Stack.Screen name="history-dates" dangerouslySingular={true} />
                    <Stack.Screen name="history-records" dangerouslySingular={true} />
                    <Stack.Screen name="afib-analysis-details" dangerouslySingular={true} />
                    <Stack.Screen name="afib-measure" dangerouslySingular={true} />
                    <Stack.Screen name="nutrition/index" dangerouslySingular={true} />
                    <Stack.Screen name="reports" dangerouslySingular={true} />
                    <Stack.Screen name="consultation/create-request" dangerouslySingular={true} />
                    <Stack.Screen name="consultation/chat/[sessionId]" dangerouslySingular={true} />
                    <Stack.Screen name="workout/index" dangerouslySingular={true} />
                    <Stack.Screen name="workout/steps" dangerouslySingular={true} />
                    <Stack.Screen name="workout/catalog" dangerouslySingular={true} />
                    <Stack.Screen name="workout/history" dangerouslySingular={true} />
                    <Stack.Screen name="workout/select" dangerouslySingular={true} />
                    <Stack.Screen name="workout/create-routine" dangerouslySingular={true} />
                    <Stack.Screen name="workout/pre-workout" dangerouslySingular={true} />
                    <Stack.Screen name="workout/active" dangerouslySingular={true} />
                    <Stack.Screen name="workout/summary" dangerouslySingular={true} />
                  </Stack>
                  <ActiveWorkoutBanner />
                  <EmergencyAlertOverlay />
                  <ReminderSync />
                </View>
              </AppErrorBoundary>
            </BLEProvider>
          </GluestackUIProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
