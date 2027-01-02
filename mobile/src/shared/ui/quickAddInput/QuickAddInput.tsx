import { useRef, useState } from "react";
import { Keyboard, StyleSheet, View } from "react-native";
import { useCreateTodo } from "../../../hooks/useCreateTodo";
import { useTodos } from "../../../hooks/useTodos";
import { parseLocalDateOnly } from "../../utils/dateRange";
import { colors } from "../../../theme/colors";
import { Text } from "../text/Text";
import { TextInput } from "../textInput/TextInput";

// 체험 입력칸·웹 quickAddInput과 같은 제목 길이 제한
const MAX_TITLE_LENGTH = 100;
const ERROR_MESSAGE = "할 일을 추가하지 못했어요. 다시 시도해 주세요";

interface QuickAddInputProps {
  dateKey: string;
}

/**
 * 제목만 치고 키보드 완료로 "그날 하기로 한 일"을 바로 등록하는 입력칸(웹 quickAddInput 대응).
 * 시작일만 그날 로컬 00:00으로 두고 마감은 비워, 마감 지난 일(놓친 일)로 잘못 잡히지 않게 한다.
 */
export const QuickAddInput = ({ dateKey }: QuickAddInputProps) => {
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { mutate, isPending } = useCreateTodo();
  const { data: todos } = useTodos();
  // isPending은 다음 렌더에서야 바뀌므로, 같은 틱의 연타를 막으려면 ref가 먼저 필요하다.
  const inFlightRef = useRef(false);

  const handleSubmit = () => {
    const trimmed = title.trim();
    // 제출해도 키보드가 안 닫히는 설정이라, 빈 칸에서 완료를 누르면 직접 닫아 준다.
    // 빈 날은 EmptyState가 목록을 대신해 달리 키보드를 닫을 방법이 없고 탭바·FAB를 가린다.
    if (!trimmed) {
      Keyboard.dismiss();
      return;
    }
    if (inFlightRef.current || isPending) return;

    inFlightRef.current = true;
    setError(null);
    const submitted = title;
    // TodoFormScreen과 같은 계산: 루트(parentId null) 형제 중 최대 order + 1.
    const siblingOrders = (todos ?? []).filter((todo) => todo.parentId === null).map((todo) => todo.order);
    const order = Math.max(-1, ...siblingOrders) + 1;

    mutate(
      {
        title: trimmed,
        description: "",
        priority: "medium",
        startAt: parseLocalDateOnly(dateKey).toISOString(),
        dueAt: null,
        parentId: null,
        order,
      },
      {
        // 입력 흐름을 끊지 않도록 칸만 비우고 포커스를 유지한다(submitBehavior="submit").
        // 저장 중에 다음 제목을 치기 시작했다면 그 입력은 지우지 않는다.
        onSuccess: () => setTitle((current) => (current === submitted ? "" : current)),
        onError: () => setError(ERROR_MESSAGE),
        onSettled: () => {
          inFlightRef.current = false;
        },
      },
    );
  };

  return (
    <View style={styles.wrap}>
      <TextInput
        value={title}
        onChangeText={setTitle}
        onSubmitEditing={handleSubmit}
        placeholder="빠르게 할 일 추가"
        placeholderTextColor={colors.text.tertiary}
        accessibilityLabel="빠른 할 일 추가"
        returnKeyType="done"
        submitBehavior="submit"
        maxLength={MAX_TITLE_LENGTH}
        style={styles.input}
      />
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingBottom: 8 },
  input: {
    minHeight: 44,
    paddingHorizontal: 12,
    fontSize: 14,
    color: colors.text.primary,
    backgroundColor: colors.background.secondary,
    borderRadius: 10,
  },
  error: { marginTop: 4, fontSize: 12, color: colors.danger.text },
});
