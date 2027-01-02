import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FullWindowOverlay } from "react-native-screens";
import { useScreenReaderEnabled } from "../../shared/lib/accessibilitySettings";
import { colors } from "../../theme/colors";
import { radius, spacing } from "../../theme/spacing";
import { openTodoDetail } from "../../navigation/navigationRef";
import { Text } from "../../shared/ui/text/Text";

export const BANNER_DURATION_MS = 4000;

type BannerContextValue = { show: (title: string, body: string, todoId?: string) => void };

const ReminderBannerContext = createContext<BannerContextValue>({ show: () => {} });

export const useReminderBanner = (): BannerContextValue => useContext(ReminderBannerContext);

export const ReminderBannerProvider = ({ children }: { children: ReactNode }) => {
  const insets = useSafeAreaInsets();
  const screenReaderEnabled = useScreenReaderEnabled();
  const [banner, setBanner] = useState<{ title: string; body: string; todoId?: string } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  };
  const dismiss = useCallback(() => {
    clearTimer();
    setBanner(null);
  }, []);
  const show = useCallback((title: string, body: string, todoId?: string) => {
    clearTimer();
    setBanner({ title, body, todoId });
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setBanner(null);
    }, BANNER_DURATION_MS);
  }, []);
  useEffect(() => clearTimer, []);
  // 시스템 알림을 눌렀을 때와 같게, 할 일이 있으면 상세로 이동한다.
  const handlePress = () => {
    const todoId = banner?.todoId;
    dismiss();
    if (todoId) openTodoDetail(todoId);
  };

  const value = useMemo(() => ({ show }), [show]);

  const renderBanner = () => {
    if (!banner) return null;
    const content = (
      <View pointerEvents="box-none" style={[styles.overlay, { top: insets.top + spacing.sm }]}>
        <Pressable
          accessibilityRole="alert"
          accessibilityLabel={`${banner.title}. ${banner.body}`}
          onPress={handlePress}
          style={styles.banner}
        >
          <Text style={styles.title} numberOfLines={1}>
            {banner.title}
          </Text>
          <Text style={styles.body} numberOfLines={2}>
            {banner.body}
          </Text>
        </Pressable>
      </View>
    );
    // 할 일 추가 시트·RN Modal은 일반 뷰보다 위에 뜬다. iOS에서는 창 맨 위에 직접 붙인다(ToastProvider와 같은 방식).
    // 붙는 순간 VoiceOver 초점을 가져가므로 VoiceOver 사용 중에는 일반 뷰로 둔다.
    if (Platform.OS !== "ios" || screenReaderEnabled) return content;
    return <FullWindowOverlay unstable_accessibilityContainerViewIsModal={false}>{content}</FullWindowOverlay>;
  };

  return (
    <ReminderBannerContext.Provider value={value}>
      {children}
      {renderBanner()}
    </ReminderBannerContext.Provider>
  );
};

const styles = StyleSheet.create({
  overlay: { position: "absolute", left: spacing.lg, right: spacing.lg },
  banner: {
    backgroundColor: colors.background.primary,
    borderColor: colors.border.tertiary,
    borderWidth: 1,
    borderRadius: radius.xl,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  title: { color: colors.text.primary, fontSize: 15, fontWeight: "600" },
  body: { color: colors.text.secondary, fontSize: 14, marginTop: spacing.xs },
});
