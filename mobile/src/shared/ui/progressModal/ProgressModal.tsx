import { ActivityIndicator, Modal, StyleSheet, View } from "react-native";
import { useKeepAwake } from "expo-keep-awake";
import { colors } from "../../../theme/colors";
import { radius, spacing } from "../../../theme/spacing";
import { Text } from "../text/Text";

interface ProgressContent {
  title: string;
  /** 진행 상황 한 줄(예: "일정 53개 중 20개 정리"). 보여 줄 것이 없으면 생략한다. */
  detail?: string;
  /** 기다려야 하는 이유나 주의할 점. */
  notice: string;
}

interface ProgressModalProps extends ProgressContent {
  visible: boolean;
}

const ProgressCard = ({ title, detail, notice }: ProgressContent) => {
  // 기다리는 동안 화면이 저절로 꺼지면 iOS가 앱을 멈춰 진행 중이던 요청이 끊긴다.
  useKeepAwake();
  return (
    <View style={styles.card} accessibilityViewIsModal>
      <ActivityIndicator color={colors.brand.strong} />
      <Text style={styles.title} accessibilityLiveRegion="polite">
        {title}
      </Text>
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      <Text style={styles.notice}>{notice}</Text>
    </View>
  );
};

/**
 * 몇 초 넘게 걸리고 중간에 멈추면 안 되는 작업의 진행 창. 사용자가 닫을 수 없다(Android 뒤로 가기도 무시).
 * 금방 끝나는 저장에는 쓰지 않는다. 끝난 결과는 토스트나 확인 창으로 알린다.
 */
export const ProgressModal = ({ visible, ...content }: ProgressModalProps) => (
  <Modal transparent animationType="fade" visible={visible} onRequestClose={() => {}}>
    <View style={styles.overlay}>
      <ProgressCard {...content} />
    </View>
  </Modal>
);

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  card: {
    width: "100%",
    maxWidth: 320,
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.background.primary,
    borderRadius: radius.lg,
    padding: spacing.xl,
  },
  title: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.text.primary,
    textAlign: "center",
  },
  detail: {
    fontSize: 14,
    color: colors.text.primary,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  notice: {
    fontSize: 14,
    color: colors.text.secondary,
    textAlign: "center",
  },
});
