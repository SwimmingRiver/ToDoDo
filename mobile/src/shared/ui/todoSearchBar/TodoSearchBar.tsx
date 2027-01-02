import { Pressable, StyleSheet, View } from "react-native";
import { Search, X } from "lucide-react-native";
import { colors } from "../../../theme/colors";
import { MIN_TOUCH_TARGET, radius, spacing } from "../../../theme/spacing";
import { Text } from "../text/Text";
import { TextInput } from "../textInput/TextInput";

interface TodoSearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  /** 검색어 또는 우선순위 칩이 하나라도 켜져 있는지. 켜져 있으면 결과 줄을 보여준다. */
  isFiltering: boolean;
  /** 우선순위 칩이 켜져 있는지. 켜져 있으면 결과 줄 버튼이 칩까지 지우므로 "필터 해제"라 부른다. */
  hasPriorityFilter: boolean;
  /** 카드 수 기준 결과 수 */
  resultCount: number;
  /** 결과 줄 버튼: 검색어와 칩을 함께 지운다 */
  onReset: () => void;
}

/**
 * 목록 검색칸(제목+설명, 이미 받아온 할 일을 거른다 — Firestore를 다시 읽지 않는다).
 * 웹 todoSearch.tsx 대응. 로컬 필터라 디바운스·로딩 표시는 두지 않는다.
 */
export const TodoSearchBar = ({
  value,
  onChangeText,
  isFiltering,
  hasPriorityFilter,
  resultCount,
  onReset,
}: TodoSearchBarProps) => (
  <View style={styles.container}>
    <View style={styles.inputWrapper}>
      <Search size={16} color={colors.text.tertiary} />
      <TextInput
        testID="todo-search-input"
        value={value}
        onChangeText={onChangeText}
        placeholder="할 일 검색"
        placeholderTextColor={colors.text.tertiary}
        accessibilityLabel="할 일 검색"
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="never"
        style={styles.input}
      />
      {value.length > 0 && (
        <Pressable
          testID="todo-search-clear"
          onPress={() => onChangeText("")}
          accessibilityRole="button"
          accessibilityLabel="검색어 지우기"
          hitSlop={8}
          style={styles.clearButton}
        >
          <X size={14} color={colors.text.secondary} />
        </Pressable>
      )}
    </View>
    {isFiltering && (
      <View style={styles.resultRow}>
        <Text style={styles.resultText}>
          검색 결과 <Text style={styles.resultCount}>{resultCount}</Text>건
        </Text>
        <Pressable
          testID="todo-search-reset"
          onPress={onReset}
          accessibilityRole="button"
          hitSlop={8}
        >
          <Text style={styles.resetText}>
            {hasPriorityFilter || value.trim() === "" ? "필터 해제" : "검색 취소"}
          </Text>
        </Pressable>
      </View>
    )}
  </View>
);

const styles = StyleSheet.create({
  container: {
    gap: spacing.xs,
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border.tertiary,
    backgroundColor: colors.background.primary,
  },
  input: {
    flex: 1,
    paddingVertical: spacing.sm,
    fontSize: 14,
    color: colors.text.primary,
  },
  clearButton: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.border.tertiary,
  },
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.xs,
  },
  resultText: {
    fontSize: 12,
    color: colors.text.secondary,
  },
  resultCount: {
    fontWeight: "700",
    color: colors.text.primary,
  },
  resetText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.brand.strong,
  },
});
