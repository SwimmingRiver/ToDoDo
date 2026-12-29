import { useId } from "react";
import { useFormContext } from "react-hook-form";
import {
  REMINDER_SETTING_OPTIONS,
  REMINDER_UNIT_OPTIONS,
  CUSTOM_REMINDER_CHOICE,
  REMINDER_DISABLED_HINT,
  REMINDER_PASSED_HINT,
  REMINDER_RECURRING_HINT,
  isReminderAlreadyPassed,
  useReminderDefault,
} from "@/features/reminders";
import { DEFAULT_REMINDER_SETTING, reminderSettingLabel } from "@tododo/core/dist/reminders/index.js";
import { Input, Select } from "@/shared/ui/field";
import { resolveReminderFormFields, type ReminderFormFields } from "./reminderFormFields";
import { CustomReminderRow, CustomReminderSuffix, ReminderHint, ReminderLabel } from "./reminderFields.styles";

/**
 * 알림 칸. 추가·수정 창과 상세가 함께 쓴다. 두 폼의 값 타입이 달라 register를 props로
 * 넘기면 타입이 맞지 않으므로, 감싸는 FormProvider에서 읽는다.
 */
const ReminderFields = ({ isRecurring }: { isRecurring: boolean }) => {
  // 상세 위에 하위 할 일 창이 겹쳐 열리면 알림 칸이 둘이 된다. id를 고정하면 라벨이 엉킨다.
  const id = useId();
  const { register, watch } = useFormContext<ReminderFormFields & { startAt?: string; dueAt?: string }>();
  const { data: reminderDefault = DEFAULT_REMINDER_SETTING } = useReminderDefault();
  const [reminder, reminderAmount, reminderUnit, startAt, dueAt] = watch([
    "reminder",
    "reminderAmount",
    "reminderUnit",
    "startAt",
    "dueAt",
  ]);
  const amountField = register("reminderAmount");

  // 마감이 없고 반복도 아니면 알림을 걸 수 없다. 숨기지 않고 비활성+이유 안내(앱과 같게).
  const disabled = !(dueAt || (isRecurring && startAt));
  // 반복은 회차마다 마감이 달라 판단하지 않는다. 직접 입력이 잘못된 값이면 오류는 저장 때 알린다.
  const resolved = resolveReminderFormFields({ reminder, reminderAmount, reminderUnit });
  const passed =
    !isRecurring &&
    !!dueAt &&
    resolved.ok &&
    isReminderAlreadyPassed(new Date(dueAt).toISOString(), resolved.value, Date.now());

  const hint = disabled ? REMINDER_DISABLED_HINT : isRecurring ? REMINDER_RECURRING_HINT : null;

  return (
    <>
      <ReminderLabel htmlFor={id}>알림</ReminderLabel>
      <Select id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...register("reminder")} disabled={disabled}>
        <option value="default">기본값 ({reminderSettingLabel(reminderDefault)})</option>
        {REMINDER_SETTING_OPTIONS.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
        <option value={CUSTOM_REMINDER_CHOICE}>직접 입력</option>
      </Select>
      {!disabled && reminder === CUSTOM_REMINDER_CHOICE && (
        <CustomReminderRow>
          <Input
            type="text"
            inputMode="numeric"
            aria-label="알림 시점 숫자"
            {...amountField}
            onChange={(e) => {
              // 숫자 외 글자(붙여넣기 포함)는 칸에 남기지 않는다.
              e.target.value = e.target.value.replace(/\D/g, "");
              amountField.onChange(e);
            }}
          />
          <Select aria-label="알림 시점 단위" {...register("reminderUnit")}>
            {REMINDER_UNIT_OPTIONS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <CustomReminderSuffix>전</CustomReminderSuffix>
        </CustomReminderRow>
      )}
      {hint && <ReminderHint id={`${id}-hint`}>{hint}</ReminderHint>}
      {passed && <ReminderHint role="status">{REMINDER_PASSED_HINT}</ReminderHint>}
    </>
  );
};

export default ReminderFields;
