import { Pressable, StyleSheet, View } from "react-native";
import {
  CUSTOM_REMINDER_CHOICE,
  REMINDER_DISABLED_HINT,
  REMINDER_PASSED_HINT,
  REMINDER_RECURRING_HINT,
  REMINDER_SETTING_OPTIONS,
  REMINDER_UNIT_OPTIONS,
  customToOffset,
  isReminderAlreadyPassed,
  parseReminderSetting,
  reminderSettingLabel,
  type CustomReminderInput,
  type ReminderSetting,
  type ReminderUnit,
} from "@tododo/core/dist/reminders/index.js";
import { colors } from "../../../theme/colors";
import { MIN_TOUCH_TARGET, radius, spacing } from "../../../theme/spacing";
import { Text } from "../text/Text";
import { TextInput } from "../textInput/TextInput";

type ChipOption = { value: string; label: string };

interface ReminderChipsProps {
  options: ChipOption[];
  /** 선택된 option.value. 아직 모르면 null(아무것도 선택 표시하지 않음). */
  value: string | null;
  onChange: (value: string) => void;
  /** 접근성 라벨 앞에 붙는 말. 예: "알림" → "알림 10분 전". */
  accessibilityPrefix: string;
  /** true면 칩을 누를 수 없고 흐리게 보인다. */
  disabled?: boolean;
}

/**
 * 알림 시점 칩 줄. 알림 화면(기본값 설정)과 할 일 폼·상세(할 일별 재지정)가 함께 쓴다.
 * 선택지가 6~7개라 PriorityChips처럼 한 줄 세그먼트가 아니라 줄바꿈되는 칩으로 둔다.
 */
export const ReminderChips = ({ options, value, onChange, accessibilityPrefix, disabled = false }: ReminderChipsProps) => (
  <View style={styles.chips} accessibilityRole="radiogroup">
    {options.map((option) => {
      const selected = option.value === value;
      return (
        <Pressable
          key={option.value}
          onPress={() => onChange(option.value)}
          disabled={disabled}
          accessibilityRole="radio"
          accessibilityState={{ selected, disabled }}
          accessibilityLabel={`${accessibilityPrefix} ${option.label}`}
          style={({ pressed }) => [
            styles.chip,
            selected && styles.chipSelected,
            pressed && !selected && styles.chipPressed,
            disabled && styles.chipDisabled,
          ]}
        >
          <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>{option.label}</Text>
        </Pressable>
      );
    })}
  </View>
);

interface ReminderFieldProps {
  /** "default" | "off" | "0" | "10" | ... | "custom" — 저장 전 resolveReminderChoice로 바꾼다(웹 todoForm과 동일). */
  value: string;
  onChange: (choice: string) => void;
  /** value가 "custom"일 때 보여 주는 직접 입력 칸 값. */
  custom: CustomReminderInput;
  onCustomChange: (next: CustomReminderInput) => void;
  /** 사용자 기본값. 첫 선택지 라벨에 보여 준다. */
  defaultSetting: ReminderSetting;
  /** 고른 시점이 이미 지났는지 판단할 마감(ISO). 반복처럼 판단하지 않을 땐 null. */
  dueAt?: string | null;
  /** 마감이 없어(반복도 아니어서) 알림을 걸 수 없을 때 true. 칸은 보이되 비활성으로 두고 이유를 알린다(웹과 동일). */
  disabled?: boolean;
  /** 반복일 때 true. 알림이 매 회차 시작 시각 기준이라는 안내를 보여 준다(웹과 동일). */
  recurring?: boolean;
}


/**
 * 할 일별 알림 선택. 첫 선택지는 사용자 기본값을 따르는 "default"다.
 * 마지막 "직접 입력"을 고르면 [숫자] [분/시간/일] 전 줄이 나타난다.
 */
export const ReminderField = ({
  value,
  onChange,
  custom,
  onCustomChange,
  defaultSetting,
  dueAt = null,
  disabled = false,
  recurring = false,
}: ReminderFieldProps) => {
  const passed =
    !disabled &&
    isReminderAlreadyPassed(
      dueAt,
      value === CUSTOM_REMINDER_CHOICE ? customToOffset(custom) : parseReminderSetting(value),
      Date.now(),
    );
  return (
    <View style={styles.field}>
      <ReminderChips
        options={[
          { value: "default", label: `기본값(${reminderSettingLabel(defaultSetting)})` },
          ...REMINDER_SETTING_OPTIONS,
          { value: CUSTOM_REMINDER_CHOICE, label: "직접 입력" },
        ]}
        value={value}
        onChange={onChange}
        accessibilityPrefix="알림"
        disabled={disabled}
      />
      {!disabled && value === CUSTOM_REMINDER_CHOICE && (
        <View style={styles.customRow}>
          <TextInput
            style={styles.customInput}
            value={custom.amount}
            // 숫자 외 글자(붙여넣기·외부 키보드 포함)는 칸에 남기지 않는다.
            onChangeText={(amount) => onCustomChange({ ...custom, amount: amount.replace(/\D/g, "") })}
            keyboardType="number-pad"
            accessibilityLabel="알림 시점 숫자"
          />
          <ReminderChips
            options={REMINDER_UNIT_OPTIONS}
            value={custom.unit}
            onChange={(unit) => onCustomChange({ ...custom, unit: unit as ReminderUnit })}
            accessibilityPrefix="알림 시점 단위"
          />
          <Text style={styles.customSuffix}>전</Text>
        </View>
      )}
      {disabled && <Text style={styles.hint}>{REMINDER_DISABLED_HINT}</Text>}
      {!disabled && recurring && <Text style={styles.hint}>{REMINDER_RECURRING_HINT}</Text>}
      {passed && (
        <Text style={styles.hint} accessibilityLiveRegion="polite">
          {REMINDER_PASSED_HINT}
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border.secondary,
    backgroundColor: colors.background.primary,
  },
  chipSelected: { backgroundColor: colors.brand.tint, borderColor: colors.brand.strong },
  chipPressed: { backgroundColor: colors.background.secondary },
  chipDisabled: { opacity: 0.5 },
  field: { gap: spacing.sm },
  hint: { fontSize: 13, color: colors.text.secondary },
  customRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.sm },
  customInput: {
    minWidth: 72,
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: colors.border.secondary,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    fontSize: 14,
    color: colors.text.primary,
  },
  customSuffix: { fontSize: 14, color: colors.text.secondary },
  chipLabel: { fontSize: 14, color: colors.text.secondary },
  chipLabelSelected: { color: colors.brand.strong, fontWeight: "600" },
});
