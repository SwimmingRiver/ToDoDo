/**
 * 마감 알림 공용 규칙. 웹 클라이언트, reminder-proxy Worker, (후속) 모바일이 함께 쓴다.
 * firebase를 import하지 않는다 — 클라이언트·Worker가 서브패스로 가져가도 번들이 가볍다.
 */
/** 선택지로 보여 주는 프리셋. 도도 시점 문구도 이 값들에만 있다. */
export const REMINDER_OFFSETS = [0, 10, 30, 60, 1440] as const;
export type ReminderPresetOffset = (typeof REMINDER_OFFSETS)[number];
/** 마감 몇 분 전. 프리셋 외에 직접 입력한 0~MAX_REMINDER_OFFSET_MINUTES 정수도 된다. */
export type ReminderOffsetMinutes = number;
export type ReminderSetting = ReminderOffsetMinutes | "off";

/** 직접 입력 상한 7일. reminder-proxy의 예약 창(7일)과 같다. */
export const MAX_REMINDER_OFFSET_MINUTES = 10080;

export const isPresetOffset = (value: number): value is ReminderPresetOffset =>
  (REMINDER_OFFSETS as readonly number[]).includes(value);

export const DEFAULT_REMINDER_SETTING: ReminderSetting = 30;

export const isReminderSetting = (value: unknown): value is ReminderSetting =>
  value === "off" ||
  (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_REMINDER_OFFSET_MINUTES);

/**
 * 실제 적용할 오프셋. 알림을 보내지 않으면 null.
 * - 사용자 기본값이 "off"면 할 일별 재지정과 무관하게 전체를 끈다.
 * - 할 일 값이 없음/null/이상한 값이면 사용자 기본값을 따른다.
 */
export const resolveReminderOffset = (
  todoValue: unknown,
  userDefault: unknown,
): ReminderOffsetMinutes | null => {
  const userSetting = isReminderSetting(userDefault) ? userDefault : DEFAULT_REMINDER_SETTING;
  if (userSetting === "off") return null;
  const setting = isReminderSetting(todoValue) ? todoValue : userSetting;
  return setting === "off" ? null : setting;
};

export const computeFireAt = (dueAtIso: string, offset: ReminderOffsetMinutes): number =>
  Date.parse(dueAtIso) - offset * 60_000;

/** 비프리셋 오프셋의 길이 표현: 1440 배수면 일, 60 배수면 시간, 아니면 분. */
export const formatOffsetAmount = (offset: number): string => {
  if (offset % 1440 === 0) return `${offset / 1440}일`;
  if (offset % 60 === 0) return `${offset / 60}시간`;
  return `${offset}분`;
};

/**
 * 알림 기록(벨 메뉴)의 한 줄. 받은 순간이 아니라 "어떤 시점 알림이었는지"를 말한다.
 * 마감형·루틴형 모두 쓰므로 "마감"이라고 쓰지 않는다(기록에는 종류가 없다).
 */
export const reminderHistoryLabel = (offset: ReminderOffsetMinutes): string =>
  `${reminderSettingLabel(offset)} 알림`;

export const reminderSettingLabel = (setting: ReminderSetting): string => {
  if (setting === "off") return "알림 없음";
  if (setting === 0) return "정각";
  if (setting === 1440) return "하루 전";
  return `${formatOffsetAmount(setting)} 전`;
};

/** 설정 select 옵션(기본값 선택지 없음). 할 일 폼은 앞에 "default"를 따로 붙인다. */
export const REMINDER_SETTING_OPTIONS: { value: string; label: string }[] = [
  { value: "off", label: reminderSettingLabel("off") },
  ...REMINDER_OFFSETS.map((offset) => ({ value: String(offset), label: reminderSettingLabel(offset) })),
];

/** 저장된 값 → select 값. 없음/null/이상한 값은 "default". */
export const toReminderChoice = (value: unknown): string => {
  if (!isReminderSetting(value)) return "default";
  if (value !== "off" && !isPresetOffset(value)) return CUSTOM_REMINDER_CHOICE;
  return String(value);
};

/** select 값 → 저장할 값. "default"와 이상한 값은 null(= 사용자 기본값을 따름). */
export const parseReminderSetting = (value: string | undefined): ReminderSetting | null => {
  if (value === "off") return "off";
  if (value === undefined || value === "" || value === "default") return null;
  const n = Number(value);
  return isReminderSetting(n) ? n : null;
};

export type ReminderUnit = "minute" | "hour" | "day";
const UNIT_MINUTES: Record<ReminderUnit, number> = { minute: 1, hour: 60, day: 1440 };
export const REMINDER_UNIT_OPTIONS: { value: ReminderUnit; label: string }[] = [
  { value: "minute", label: "분" },
  { value: "hour", label: "시간" },
  { value: "day", label: "일" },
];

/** 할 일별 선택에서 "직접 입력"을 뜻하는 값. 실제 분은 CustomReminderInput에 있다. */
export const CUSTOM_REMINDER_CHOICE = "custom";
export const CUSTOM_REMINDER_ERROR = "알림 시점은 1분 전부터 7일 전 사이로 입력해 주세요";

export interface CustomReminderInput {
  amount: string;
  unit: ReminderUnit;
}
export const DEFAULT_CUSTOM_REMINDER: CustomReminderInput = { amount: "", unit: "minute" };

/** 직접 입력 → 분. 양의 정수만, 결과가 1~MAX가 아니면 null. */
export const customToOffset = ({ amount, unit }: CustomReminderInput): number | null => {
  const trimmed = amount.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const minutes = Number(trimmed) * UNIT_MINUTES[unit];
  return minutes >= 1 && minutes <= MAX_REMINDER_OFFSET_MINUTES ? minutes : null;
};

/** 분 → 직접 입력 칸 값. 나눠떨어지는 가장 큰 단위를 쓴다. */
export const offsetToCustom = (minutes: number): CustomReminderInput => {
  if (minutes > 0 && minutes % 1440 === 0) return { amount: String(minutes / 1440), unit: "day" };
  if (minutes > 0 && minutes % 60 === 0) return { amount: String(minutes / 60), unit: "hour" };
  return { amount: String(minutes), unit: "minute" };
};

/** 폼의 선택 + 직접 입력 → 저장할 값(null = 기본값) 또는 오류. 웹·앱이 함께 쓴다. */
export const resolveReminderChoice = (
  choice: string,
  custom: CustomReminderInput,
): { ok: true; value: ReminderSetting | null } | { ok: false; error: string } => {
  if (choice !== CUSTOM_REMINDER_CHOICE) return { ok: true, value: parseReminderSetting(choice) };
  const value = customToOffset(custom);
  return value === null ? { ok: false, error: CUSTOM_REMINDER_ERROR } : { ok: true, value };
};

export const REMINDER_DISABLED_HINT = "마감일시를 정하면 알림을 고를 수 있어요";

export const REMINDER_PASSED_HINT = "마감까지 남은 시간보다 길어서 이 알림은 가지 않아요";

/** 반복은 마감일시 칸이 사라지고 시작일시의 시:분이 매 회차 마감이 된다. 알림 기준을 알려 준다. */
export const REMINDER_RECURRING_HINT = "매 회차 시작 시각을 기준으로 알려요";

/**
 * 마감은 아직인데 고른 시점이 이미 지나 알림이 가지 않는 경우(reminder-proxy가 지난 fireAt을 건너뛴다).
 * 폼이 저장을 막지 않고 안내만 하는 데 쓴다. 기본값(null)·off·마감 없음·이미 지난 마감은 false.
 */
export const isReminderAlreadyPassed = (
  dueAtIso: string | null,
  setting: ReminderSetting | null,
  now: number,
): boolean => {
  if (!dueAtIso || typeof setting !== "number") return false;
  const due = Date.parse(dueAtIso);
  if (Number.isNaN(due) || due <= now) return false;
  return computeFireAt(dueAtIso, setting) <= now;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** 알림 기록용 상대 시각. 기록은 최대 7일이라 주·월 단위는 필요 없다. */
export const formatTimeAgo = (sentAt: number, now: number): string => {
  const ago = now - sentAt;
  if (ago < MINUTE) return "방금";
  if (ago < HOUR) return `${Math.floor(ago / MINUTE)}분 전`;
  if (ago < DAY) return `${Math.floor(ago / HOUR)}시간 전`;
  return `${Math.floor(ago / DAY)}일 전`;
};

export type ReminderFingerprintTodo = {
  id: string;
  dueAt: string | null;
  status: string;
  archived?: boolean;
  reminderOffsetMinutes?: unknown;
};

/** 알림 예약에 영향을 주는 값만 담은 지문. 제목 변경 같은 무관한 수정은 신호를 보내지 않는다. */
export const buildReminderFingerprint = (todos: ReminderFingerprintTodo[]): string =>
  todos
    .filter((t) => !!t.dueAt)
    .map((t) => [t.id, t.dueAt, t.status, t.archived ? 1 : 0, t.reminderOffsetMinutes ?? "default"].join("|"))
    .sort()
    .join(";");
export * from "./message";
