import { Pressable, StyleSheet, View } from "react-native";
import { MIN_TOUCH_TARGET, spacing } from "../../../theme/spacing";

const DOT_SIZE = 8;

interface ColorDotProps {
  /** 상태 색: statusColors[todo.status].main (루트·하위 카드 모두 같은 의미, 웹 #287) */
  color: string;
  /** 없으면 순수 표시(터치 불가). ProjectCard/ChildTodoCard에서는 항상 상태변경 트리거로 쓰인다. */
  onPress?: () => void;
  /** 지금 상태를 함께 읽어 준다: "상태 변경, 지금: 진행 중" (웹 aria-label과 같은 문구) */
  accessibilityLabel: string;
  testID?: string;
}

/**
 * 웹 ProjectCard/ChildTodoCard의 원형 상태 점에 대응. 점은 8px이지만 누르는 영역은
 * 44×44 상자로 잡는다. hitSlop은 카드의 overflow:hidden 경계 밖에서 잘려 실제로는
 * 44pt가 안 되므로, 상자를 카드 왼쪽 끝(부모 padding spacing.md 만큼 음수 여백)부터
 * 놓고 점은 원래 자리(왼쪽에서 spacing.md)에 그린다. 음수 여백이라 카드 레이아웃은 그대로다.
 * 전제: 부모 행의 왼쪽 padding이 spacing.md (ProjectCard header·ChildTodoCard row).
 */
export const ColorDot = ({ color, onPress, accessibilityLabel, testID }: ColorDotProps) => {
  const dot = <View style={[styles.dot, { backgroundColor: color }]} />;

  if (!onPress) {
    return dot;
  }

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={styles.touchArea}
    >
      {dot}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    flexShrink: 0,
  },
  touchArea: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    justifyContent: "center",
    paddingLeft: spacing.md,
    marginLeft: -spacing.md,
    marginRight: -(MIN_TOUCH_TARGET - spacing.md - DOT_SIZE),
    marginVertical: -(MIN_TOUCH_TARGET - DOT_SIZE) / 2,
  },
});
