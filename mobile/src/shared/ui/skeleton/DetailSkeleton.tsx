import { useEffect, useRef } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { colors } from "../../../theme/colors";
import { radius, spacing } from "../../../theme/spacing";

// 상세 폼의 실제 순서(할 일 · 설명 · 우선순위 · 시작일시 · 마감일시)를 따라 그린다.
// 데이터가 도착하면 같은 자리에 폼이 들어서므로 화면이 덜 흔들린다.
const FIELDS: { labelWidth: `${number}%`; height: number }[] = [
  { labelWidth: "12%", height: 42 },
  { labelWidth: "10%", height: 80 },
  { labelWidth: "16%", height: 46 },
  { labelWidth: "16%", height: 46 },
  { labelWidth: "16%", height: 46 },
];

/**
 * 상세 화면이 할 일 목록을 불러오는 동안 보여 주는 골격. 이게 없으면 캐시가 비어 있는
 * 순간(오늘 탭은 다른 쿼리를 써서 흔하다) "할 일을 찾을 수 없어요"가 먼저 번쩍 보였다.
 * 깜빡임 방식은 ListSkeleton과 같다.
 */
export const DetailSkeleton = () => {
  const opacity = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={[styles.container, { opacity }]}
      testID="detail-skeleton"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="할 일을 불러오는 중"
    >
      {FIELDS.map((field, index) => (
        <View key={index} style={styles.field}>
          <View style={[styles.label, { width: field.labelWidth }]} />
          <View style={[styles.box, { height: field.height }]} />
        </View>
      ))}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  field: {
    gap: spacing.sm,
  },
  label: {
    height: 14,
    borderRadius: 4,
    backgroundColor: colors.border.tertiary,
  },
  box: {
    borderRadius: radius.sm,
    backgroundColor: colors.background.secondary,
  },
});
