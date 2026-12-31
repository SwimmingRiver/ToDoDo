import { useState } from "react";
import { ActivityIndicator, Alert, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react-native";
import { useAuthState } from "../auth/useAuthState";
import { signOut } from "../auth/signOut";
import { AppleRevokeError, deleteAccount, type AccountDeletionStep } from "../account/deleteAccount";
import { APPLE_ACCOUNT_MISMATCH, needsAppleRevoke } from "../auth/appleSignIn";
import { isUserCancelledSignIn } from "@tododo/core/dist/auth/index.js";
import { isAutoRenewingStore } from "@tododo/core/dist/entitlement/index.js";
import { PremiumSection } from "../premium/PremiumSection";
import { useEntitlement } from "../premium/useEntitlement";
import { purchaseClient } from "../premium/iap/purchaseClient";
import { reportError } from "../shared/lib/sentry";
import { FeedbackModal } from "../feedback";
import { useToast } from "../shared/ui/toast/ToastProvider";
import { colors } from "../theme/colors";
import { MIN_TOUCH_TARGET, radius, spacing } from "../theme/spacing";

// 기본 문구는 항상 보인다. 아래 안내들은 해당 구독이 있을 때만 덧붙인다.
const DELETE_MESSAGE = "할 일·설정·구글 캘린더 연동이 모두 삭제되고 복구할 수 없어요.";
// Paddle 구독은 서버가 탈퇴 때 즉시 해지한다. 살아 있는 Paddle 기록이 있을 때만 보인다(웹 accountDeletionDialog와 같은 기준).
// Apple 구독자에게 보이면 "즉시 해지"와 "해지되지 않아요" 경고가 서로 모순된다.
const PADDLE_NOTICE = "구독이 즉시 해지되고 남은 기간은 사라져요. 결제 14일 이내라면 환불을 요청할 수 있어요.";

// Apple은 서버가 해지할 수 없어 경고하고 구독 관리로 보낸다. Google은 서버가 탈퇴 때 함께 해지하므로 안내만 한다(스펙 7절).
const APPLE_WARNING = "App Store 구독은 탈퇴해도 해지되지 않고 Apple을 통해 계속 결제돼요. 먼저 구독을 해지해 주세요.";
const GOOGLE_NOTICE = "Google Play 구독은 탈퇴하면 함께 해지돼요.";
// 구독과 무관하게 Apple로 로그인한 사용자는 토큰 해지를 위해 Apple 확인 창을 한 번 더 거친다.
const APPLE_SIGN_IN_NOTICE = "Apple 계정 확인 창이 한 번 더 열려요.";

// 탈퇴는 여러 단계라 수 초 걸린다. 버튼만 비활성이면 "무반응"으로 보여 이탈하기 쉬워 단계를 보여 준다(웹 accountDeletionDialog와 같은 문구).
// iOS Apple 단계는 네이티브 확인 창이 떠 있어 진행 창을 띄우지 않는다(창 위에 창을 겹치지 않는다).
// 안드로이드는 확인 창(Custom Tab)이 별도 화면이라 진행 창이 뒤에 깔리고, 창이 닫힌 뒤 Worker 해지 요청이 남아 있어 보여 준다.
const STEP_LABEL: Record<AccountDeletionStep, string> = {
  apple: "Apple 연결 해제 중…",
  calendar: "구글 캘린더 연동 해제 중…",
  reminders: "알림 정리 중…",
  account: "계정과 데이터 삭제 중…",
};
const KEEP_OPEN_NOTICE = "완료될 때까지 앱을 닫지 마세요.";

interface AccountRowProps {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
  /** 다른 화면으로 넘어가는 행에만 화살표를 둔다. */
  showChevron?: boolean;
}

const AccountRow = ({ title, onPress, disabled = false, danger = false, showChevron = false }: AccountRowProps) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    accessibilityLabel={title}
    accessibilityState={{ disabled }}
    style={({ pressed }) => [styles.row, pressed && styles.rowPressed, disabled && styles.rowDisabled]}
  >
    <Text style={[styles.rowLabel, danger && styles.rowLabelDanger]}>{title}</Text>
    {showChevron && <ChevronRight size={18} color={colors.text.tertiary} />}
  </Pressable>
);

export const AccountScreen = () => {
  const navigation = useNavigation<{ navigate: (name: "Notifications") => void }>();
  const { user } = useAuthState();
  const { data: entitlement } = useEntitlement();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deletionStep, setDeletionStep] = useState<AccountDeletionStep | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const showProgress = deletionStep !== null && (deletionStep !== "apple" || Platform.OS !== "ios");

  // 성공하면 RootNavigator가 user=null을 받아 로그인 화면으로 바꾸므로 여기서 이동하지 않는다.
  const runSignOut = async () => {
    setIsSigningOut(true);
    try {
      await signOut(queryClient);
    } catch {
      setIsSigningOut(false);
      toast.show("로그아웃 실패", "잠시 후 다시 시도해주세요.");
    }
  };

  const handleSignOutPress = () => {
    Alert.alert("로그아웃", "로그아웃할까요?", [
      { text: "취소", style: "cancel" },
      { text: "로그아웃", style: "destructive", onPress: runSignOut },
    ]);
  };

  // 성공하면 signOut이 user=null을 만들어 RootNavigator가 로그인 화면으로 바꾼다.
  const runDeleteAccount = async () => {
    setIsDeleting(true);
    try {
      await deleteAccount(setDeletionStep);
    } catch (error) {
      setIsDeleting(false);
      setDeletionStep(null);
      // Apple 확인 창을 닫았으면 아무것도 지워지지 않았다 — 실패 안내 없이 원래 상태로.
      const code = (error as { code?: unknown } | null)?.code;
      if (isUserCancelledSignIn(code)) return;
      // 다른 Apple ID로 확인했다 — 사용자 실수라 보고하지 않고 다시 하도록 안내한다.
      if (code === APPLE_ACCOUNT_MISMATCH) {
        Alert.alert("탈퇴 실패", "가입할 때 쓴 Apple 계정으로 확인해 주세요. 아무것도 삭제되지 않았어요.");
        return;
      }
      // 실기 재현 없이 원인을 알 수 있게 보고한다(에러 메시지에 서버 오류 내용이 담겨 있다).
      reportError(error, "auth");
      // Apple 해지는 첫 단계라 여기서 실패했으면 아무것도 지우지 않았다.
      if (error instanceof AppleRevokeError) {
        Alert.alert("탈퇴 실패", "Apple 확인에 실패해 아무것도 삭제되지 않았어요. 다시 시도해 주세요.");
        return;
      }
      Alert.alert("탈퇴 실패", "일부만 처리됐어요. 다시 시도해 주세요.");
      return;
    }
    try {
      // 탈퇴가 이미 기기 토큰을 지웠으니 푸시 해제는 건너뛴다(삭제된 uid로 다시 요청하지 않는다).
      await signOut(queryClient, { skipPushRelease: true });
    } catch {
      setDeletionStep(null);
      // 계정은 이미 삭제됐다. 세션만 남은 상태라 재실행하면 토큰 갱신에서 끊긴다.
      Alert.alert("탈퇴 완료", "앱을 다시 실행해 주세요.");
    }
  };

  const handleDeletePress = () => {
    // 스토어별로 따로 본다 — 둘 다 자동 갱신 중이면 경고와 안내가 함께 나온다.
    const appleRenewing = !!entitlement && isAutoRenewingStore(entitlement, "apple");
    const googleRenewing = !!entitlement && isAutoRenewingStore(entitlement, "google");
    const paddleRecord = entitlement?.sources.paddle;
    const hasPaddleSubscription = !!paddleRecord && paddleRecord.status !== "canceled";
    // 구독 관리 화면은 플랫폼 스토어로 열린다 — Android에서 누르면 Play가 열려 Apple 구독을 해지할 수 없다.
    const showManageButton = appleRenewing && Platform.OS === "ios";
    const message = [
      DELETE_MESSAGE,
      hasPaddleSubscription && PADDLE_NOTICE,
      appleRenewing && APPLE_WARNING,
      googleRenewing && GOOGLE_NOTICE,
      !!user && needsAppleRevoke(user) && APPLE_SIGN_IN_NOTICE,
    ]
      .filter(Boolean)
      .join("\n\n");
    Alert.alert("회원 탈퇴", message, [
      { text: "취소", style: "cancel" },
      ...(showManageButton ? [{ text: "구독 관리", onPress: () => void purchaseClient.openManageSubscriptions() }] : []),
      { text: "탈퇴하기", style: "destructive", onPress: runDeleteAccount },
    ]);
  };

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      {/* 구독 안내가 길거나 글자가 커도 맨 아래 회원 탈퇴까지 닿아야 한다. */}
      <ScrollView testID="account-scroll" contentContainerStyle={styles.content}>
        <View style={styles.section}>
          <Text style={styles.label}>로그인 계정</Text>
          <Text style={styles.email}>{user?.email ?? ""}</Text>
        </View>
        <PremiumSection />
        <View style={styles.group}>
          <AccountRow title="알림 설정" onPress={() => navigation.navigate("Notifications")} showChevron />
          <View style={styles.divider} />
          <AccountRow title="의견 보내기" onPress={() => setFeedbackOpen(true)} />
        </View>
        <View style={styles.group}>
          <AccountRow title="로그아웃" onPress={handleSignOutPress} disabled={isSigningOut || isDeleting} />
        </View>
        <View style={styles.group}>
          <AccountRow title="회원 탈퇴" onPress={handleDeletePress} disabled={isSigningOut || isDeleting} danger />
        </View>
      </ScrollView>
      <FeedbackModal visible={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
      {/* 진행 중에는 닫을 수 없다(Android 뒤로 가기도 무시). 끝나면 로그인 화면으로 바뀌거나 실패 안내가 뜬다. */}
      <Modal
        transparent
        animationType="fade"
        visible={showProgress}
        onRequestClose={() => {}}
      >
        <View style={styles.progressOverlay}>
          <View style={styles.progressCard} accessibilityViewIsModal>
            <ActivityIndicator color={colors.brand.strong} />
            <Text style={styles.progressStep} accessibilityLiveRegion="polite">
              {deletionStep ? STEP_LABEL[deletionStep] : ""}
            </Text>
            <Text style={styles.progressNotice}>{KEEP_OPEN_NOTICE}</Text>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.secondary,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  section: {
    backgroundColor: colors.background.primary,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  group: {
    backgroundColor: colors.background.primary,
    borderRadius: radius.lg,
    overflow: "hidden",
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: spacing.lg,
    backgroundColor: colors.border.secondary,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: MIN_TOUCH_TARGET,
    padding: spacing.lg,
  },
  rowPressed: {
    backgroundColor: colors.background.secondary,
  },
  rowDisabled: {
    opacity: 0.6,
  },
  rowLabel: {
    flexShrink: 1,
    fontSize: 16,
    color: colors.text.primary,
  },
  rowLabelDanger: {
    color: colors.danger.text,
  },
  label: {
    fontSize: 13,
    color: colors.text.tertiary,
  },
  email: {
    fontSize: 16,
    color: colors.text.primary,
  },
  progressOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  progressCard: {
    width: "100%",
    maxWidth: 320,
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.background.primary,
    borderRadius: radius.lg,
    padding: spacing.xl,
  },
  progressStep: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.text.primary,
    textAlign: "center",
  },
  progressNotice: {
    fontSize: 14,
    color: colors.text.secondary,
    textAlign: "center",
  },
});
