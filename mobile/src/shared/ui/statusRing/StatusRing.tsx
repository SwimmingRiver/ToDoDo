import { Pressable, StyleSheet, View } from "react-native";
import { Check } from "lucide-react-native";
import type { Todo } from "@tododo/core";
import { colors } from "../../../theme/colors";
import { statusColors } from "../../../theme/statusColors";
import { MIN_TOUCH_TARGET, spacing } from "../../../theme/spacing";
import { STATUS_TEXT } from "../../utils/projectUtils";

const RING_SIZE = 18;
const RING_BORDER = 1.5;

interface StatusRingProps {
  todo: Todo;
  /** 기한이 지났으면 테두리를 빨갛게 한다(웹 checklistRow의 StatusRing과 같음). */
  overdue?: boolean;
  /** 짧게 누르기: 완료 ↔ 시작 전 */
  onToggleDone: (todo: Todo) => void;
  /** 길게 누르기: 상태 선택 시트 */
  onOpenStatusSheet: (todo: Todo) => void;
}

/**
 * 목록 행의 상태 원. 시작 전은 빈 원, 진행 중은 반만 찬 원, 완료는 체크(웹 checklistRow.styles.tsx와 같은 모양).
 *
 * 원은 18px이지만 누르는 영역은 44×44 상자로 잡는다. hitSlop은 카드의 overflow:hidden 경계 밖에서 잘려
 * 실제로는 44pt가 안 되므로, 상자를 카드 왼쪽 끝(부모 padding spacing.md 만큼 음수 여백)부터 놓고 원은
 * 원래 자리(왼쪽에서 spacing.md)에 그린다. 전제: 부모 행의 왼쪽 padding이 spacing.md.
 */
export const StatusRing = ({ todo, overdue = false, onToggleDone, onOpenStatusSheet }: StatusRingProps) => {
  const { status } = todo;
  const color = statusColors[status].main;

  return (
    <Pressable
      testID={`status-ring-${todo.id}`}
      onPress={() => onToggleDone(todo)}
      onLongPress={() => onOpenStatusSheet(todo)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: status === "done" }}
      accessibilityLabel={`${todo.title} 완료 처리`}
      accessibilityValue={{ text: STATUS_TEXT[status] }}
      // 길게 누르기는 VoiceOver로 하기 어려워 동작 메뉴로도 제공한다.
      accessibilityActions={[{ name: "changeStatus", label: "상태 변경" }]}
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === "changeStatus") onOpenStatusSheet(todo);
      }}
      style={({ pressed }) => [styles.touchArea, pressed && styles.pressed]}
    >
      <View
        style={[
          styles.ring,
          { borderColor: overdue ? colors.danger.main : color },
          status === "done" && { backgroundColor: color },
        ]}
      >
        {status === "doing" && <View style={[styles.half, { backgroundColor: color }]} />}
        {status === "done" && <Check size={12} color={colors.background.primary} strokeWidth={3} />}
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  ring: {
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: RING_SIZE / 2,
    borderWidth: RING_BORDER,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  half: { position: "absolute", top: 0, bottom: 0, right: 0, width: "50%" },
  touchArea: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    justifyContent: "center",
    paddingLeft: spacing.md,
    marginLeft: -spacing.md,
    marginRight: -(MIN_TOUCH_TARGET - spacing.md - RING_SIZE),
    marginVertical: -(MIN_TOUCH_TARGET - RING_SIZE) / 2,
  },
  pressed: { opacity: 0.5 },
});
