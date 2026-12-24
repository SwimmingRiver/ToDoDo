import {
  CUSTOM_REMINDER_CHOICE,
  DEFAULT_CUSTOM_REMINDER,
  offsetToCustom,
  resolveReminderChoice,
  toReminderChoice,
} from "@/features/reminders";
import type { ReminderUnit } from "@tododo/core/dist/reminders/index.js";

/** 알림 칸이 폼에 두는 값. 화면용 문자열이라 문서에 그대로 저장하면 안 된다. */
export interface ReminderFormFields {
  /** select 값: "default" | "off" | "0" | "10" | ... | "custom" */
  reminder?: string;
  /** reminder가 "custom"일 때의 직접 입력 칸 */
  reminderAmount?: string;
  reminderUnit?: ReminderUnit;
}

/** 저장된 값 → 폼 값. 저장된 값이 비프리셋이면 단위로 풀어 직접 입력 칸을 채운다. */
export const toReminderFormFields = (value: unknown): Required<ReminderFormFields> => {
  const reminder = toReminderChoice(value);
  const custom =
    reminder === CUSTOM_REMINDER_CHOICE && typeof value === "number"
      ? offsetToCustom(value)
      : DEFAULT_CUSTOM_REMINDER;
  return { reminder, reminderAmount: custom.amount, reminderUnit: custom.unit };
};

/** 폼 값 → 저장할 값. 직접 입력이 잘못되면 { ok: false, error }를 돌려준다. */
export const resolveReminderFormFields = ({ reminder, reminderAmount, reminderUnit }: ReminderFormFields) =>
  resolveReminderChoice(reminder ?? "default", {
    amount: reminderAmount ?? "",
    unit: reminderUnit ?? DEFAULT_CUSTOM_REMINDER.unit,
  });
