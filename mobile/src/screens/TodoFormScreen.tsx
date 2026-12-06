import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { TodoListStackParamList } from "../navigation/types";
import { getRecurrenceValidationError, toRecurrenceRule, type RecurrenceFormValue } from "@tododo/core";
import { DEFAULT_REMINDER_SETTING, parseReminderSetting } from "@tododo/core/dist/reminders/index.js";
import { useCreateTodo } from "../hooks/useCreateTodo";
import { useCreateRecurringTodo } from "../hooks/useCreateRecurringTodo";
import { useTodos } from "../hooks/useTodos";
import { Button } from "../shared/ui/button/Button";
import { PriorityChips, type Priority } from "../shared/ui/priorityChips/PriorityChips";
import { DateTimeField } from "../shared/ui/dateTimeField/DateTimeField";
import { RecurrenceSection } from "../shared/ui/recurrenceSection/RecurrenceSection";
import { ReminderField } from "../shared/ui/reminderField/ReminderField";
import { useReminderDefault, useReminderPrompt } from "../reminders";
import { getTodoDateValidationError } from "../shared/utils/todoDateValidation";
import { reportError } from "../shared/lib/sentry";
import { colors } from "../theme/colors";
import { radius, spacing } from "../theme/spacing";

export const TodoFormScreen = () => {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Priority>("medium");
  const navigation = useNavigation();
  const route = useRoute<RouteProp<TodoListStackParamList, "TodoForm">>();
  // 오늘 화면이 시작일을 00:00으로 미리 채워 넘긴 값. 반복 저장 시 "사용자가 시각을 골랐는가" 판단에 쓴다.
  const prefilledStartAt = route.params?.startAt ?? null;
  const [startAt, setStartAt] = useState<string | null>(prefilledStartAt);
  const [error, setError] = useState<string | null>(null);
  const parentId = route.params?.parentId ?? null;
  const [dueAt, setDueAt] = useState<string | null>(route.params?.dueAt ?? null);
  // 날짜 필드는 "더보기" 밖에 항상 보이므로 펼침 상태는 설명·우선순위·알림·반복만 가른다.
  const [showMore, setShowMore] = useState(false);
  const [recurrenceValue, setRecurrenceValue] = useState<RecurrenceFormValue | null>(null);
  const { mutateAsync, isPending: isCreatePending } = useCreateTodo();
  const { mutateAsync: createRecurringTodo, isPending: isRecurringPending } = useCreateRecurringTodo();
  const isPending = isCreatePending || isRecurringPending;
  // isPending은 다음 렌더에서야 반영되므로, 같은 틱 안의 연속 탭은 ref로 막는다.
  const submitInFlightRef = useRef(false);
  const { data: todos } = useTodos();
  // "default" | "off" | "0" | "10" | ... — 저장 직전 parseReminderSetting으로 바꾼다(웹 todoForm과 동일).
  const [reminderChoice, setReminderChoice] = useState("default");
  const { data: reminderDefault = DEFAULT_REMINDER_SETTING } = useReminderDefault();
  const { maybePrompt } = useReminderPrompt();

  // 반복을 켜 두는 동안 마감일시는 회차에 쓰이지 않으므로 숨기고 검증에서도 뺀다.
  // 값은 지우지 않아 반복을 끄면 그대로 다시 보인다(웹 todoForm과 동일).
  const hideDueAt = recurrenceValue !== null;
  const dateValidationError = getTodoDateValidationError(startAt, hideDueAt ? null : dueAt);
  // 알림은 마감이 있을 때만 의미가 있다. 반복이면 각 회차에 마감(=시작 시각)이 생기므로 보인다.
  const isRecurring = recurrenceValue !== null;
  const showReminder = isRecurring || !!dueAt;

  // 시작일시가 지워지면 반복은 의미가 없으므로 끈다 (웹 todoForm과 동일)
  useEffect(() => {
    if (!startAt) setRecurrenceValue(null);
  }, [startAt]);

  const handleSubmit = async () => {
    if (submitInFlightRef.current || isPending) return;
    if (!title.trim()) return;
    if (dateValidationError) {
      setError(dateValidationError);
      return;
    }

    // 오늘 화면이 시작일을 00:00으로 미리 채워 준다. 반복은 시각이 매 회차 마감이 되므로
    // 시각을 직접 고르지 않은 채 반복을 켜면 00:00 마감 회차가 쌓인다 (웹 todoForm과 동일).
    if (prefilledStartAt && recurrenceValue !== null && startAt === prefilledStartAt) {
      setError("반복할 시각을 정해 주세요");
      return;
    }

    const recurrenceError = getRecurrenceValidationError(recurrenceValue, startAt);
    if (recurrenceError) {
      setError(recurrenceError);
      setShowMore(true);
      return;
    }

    // 선택 칩이 숨은 상태(마감 없음)로 저장하면 이전 선택과 무관하게 기본값(null)으로 저장한다.
    const reminderOffsetMinutes = showReminder ? parseReminderSetting(reminderChoice) : null;

    submitInFlightRef.current = true;
    try {
      setError(null);
      if (recurrenceValue) {
        // order는 core createRecurringTodo가 루트 할 일 기준으로 직접 계산한다.
        await createRecurringTodo({
          title,
          description,
          priority,
          startAt,
          dueAt,
          parentId: null,
          recurrence: toRecurrenceRule(recurrenceValue),
          reminderOffsetMinutes,
        });
        // 반복이면 회차마다 마감이 생긴다. startAt이 없으면 반복 검증에서 이미 막혔다.
        if (startAt) maybePrompt();
        navigation.goBack();
        return;
      }
      const siblingOrders = (todos ?? [])
        .filter((todo) => todo.parentId === parentId)
        .map((todo) => todo.order);
      const nextOrder = Math.max(-1, ...siblingOrders) + 1;
      await mutateAsync({
        title,
        description,
        priority,
        // dueAt/startAt은 네이티브 피커가 반환한 Date를 DateTimeField에서 이미
        // toISOString()(UTC "Z")으로 변환해 전달한다. 로컬 문자열을 자르거나
        // 조합하지 않는다 — 과거 이 프로젝트에서 반복된 버그 패턴(split("T")[0])이다.
        startAt,
        dueAt,
        parentId,
        order: nextOrder,
        reminderOffsetMinutes,
      });
      if (dueAt) maybePrompt();
      navigation.goBack();
    } catch (e) {
      // 오류 원문(Firestore 영문 메시지 등)은 보이지 않고 reportError로만 보낸다.
      reportError(e);
      setError("할 일을 추가하지 못했어요. 다시 시도해주세요");
    } finally {
      submitInFlightRef.current = false;
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={[]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.label}>할 일</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="할 일 제목"
            placeholderTextColor={colors.text.tertiary}
            style={styles.input}
            autoFocus
          />

          <DateTimeField label="시작일시" value={startAt} onChange={setStartAt} />
          {!hideDueAt && <DateTimeField label="마감일시" value={dueAt} onChange={setDueAt} />}
          {dateValidationError && <Text style={styles.fieldError}>{dateValidationError}</Text>}

          {showMore && (
            <View style={styles.detail}>
              <Text style={styles.label}>설명</Text>
              <TextInput
                value={description}
                onChangeText={setDescription}
                placeholder="상세 설명을 입력하세요"
                placeholderTextColor={colors.text.tertiary}
                style={[styles.input, styles.textArea]}
                multiline
                numberOfLines={2}
              />

              <Text style={styles.label}>우선순위</Text>
              <PriorityChips value={priority} onChange={setPriority} />

              <Text style={styles.label}>마감 알림</Text>
              <ReminderField
                value={reminderChoice}
                onChange={setReminderChoice}
                defaultSetting={reminderDefault}
                disabled={!showReminder}
              />
              {!parentId && (
                <RecurrenceSection
                  disabled={!startAt}
                  disabledReason="noStartAt"
                  startAt={startAt}
                  value={recurrenceValue}
                  onChange={setRecurrenceValue}
                />
              )}
            </View>
          )}

          <Button
            title={showMore ? "간단히" : "더보기"}
            onPress={() => setShowMore(!showMore)}
            variant="text"
            style={styles.moreButton}
          />

          <Button
            title={isPending ? "추가 중..." : "추가"}
            onPress={handleSubmit}
            disabled={isPending}
            loading={isPending}
          />
          {error && <Text style={styles.formError}>{error}</Text>}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background.primary,
  },
  flex: {
    flex: 1,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.text.primary,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border.secondary,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.text.primary,
  },
  textArea: {
    minHeight: 64,
    textAlignVertical: "top",
  },
  detail: {
    gap: spacing.md,
  },
  moreButton: {
    alignSelf: "flex-end",
  },
  fieldError: {
    fontSize: 12,
    color: colors.danger.text,
  },
  formError: {
    fontSize: 12,
    color: colors.danger.text,
    textAlign: "center",
  },
});
