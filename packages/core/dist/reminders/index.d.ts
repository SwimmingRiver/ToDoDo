/**
 * 마감 알림 공용 규칙. 웹 클라이언트, reminder-proxy Worker, (후속) 모바일이 함께 쓴다.
 * firebase를 import하지 않는다 — 클라이언트·Worker가 서브패스로 가져가도 번들이 가볍다.
 */
/** 선택지로 보여 주는 프리셋. 도도 시점 문구도 이 값들에만 있다. */
export declare const REMINDER_OFFSETS: readonly [0, 10, 30, 60, 1440];
export type ReminderPresetOffset = (typeof REMINDER_OFFSETS)[number];
/** 마감 몇 분 전. 프리셋 외에 직접 입력한 0~MAX_REMINDER_OFFSET_MINUTES 정수도 된다. */
export type ReminderOffsetMinutes = number;
export type ReminderSetting = ReminderOffsetMinutes | "off";
/** 직접 입력 상한 7일. reminder-proxy의 예약 창(7일)과 같다. */
export declare const MAX_REMINDER_OFFSET_MINUTES = 10080;
export declare const isPresetOffset: (value: number) => value is ReminderPresetOffset;
export declare const DEFAULT_REMINDER_SETTING: ReminderSetting;
export declare const isReminderSetting: (value: unknown) => value is ReminderSetting;
/**
 * 실제 적용할 오프셋. 알림을 보내지 않으면 null.
 * - 사용자 기본값이 "off"면 할 일별 재지정과 무관하게 전체를 끈다.
 * - 할 일 값이 없음/null/이상한 값이면 사용자 기본값을 따른다.
 */
export declare const resolveReminderOffset: (todoValue: unknown, userDefault: unknown) => ReminderOffsetMinutes | null;
export declare const computeFireAt: (dueAtIso: string, offset: ReminderOffsetMinutes) => number;
/** 비프리셋 오프셋의 길이 표현: 1440 배수면 일, 60 배수면 시간, 아니면 분. */
export declare const formatOffsetAmount: (offset: number) => string;
/**
 * 알림 기록(벨 메뉴)의 한 줄. 받은 순간이 아니라 "어떤 시점 알림이었는지"를 말한다.
 * 마감형·루틴형 모두 쓰므로 "마감"이라고 쓰지 않는다(기록에는 종류가 없다).
 */
export declare const reminderHistoryLabel: (offset: ReminderOffsetMinutes) => string;
export declare const reminderSettingLabel: (setting: ReminderSetting) => string;
/** 설정 select 옵션(기본값 선택지 없음). 할 일 폼은 앞에 "default"를 따로 붙인다. */
export declare const REMINDER_SETTING_OPTIONS: {
    value: string;
    label: string;
}[];
/** 저장된 값 → select 값. 없음/null/이상한 값은 "default". */
export declare const toReminderChoice: (value: unknown) => string;
/** select 값 → 저장할 값. "default"와 이상한 값은 null(= 사용자 기본값을 따름). */
export declare const parseReminderSetting: (value: string | undefined) => ReminderSetting | null;
export type ReminderUnit = "minute" | "hour" | "day";
export declare const REMINDER_UNIT_OPTIONS: {
    value: ReminderUnit;
    label: string;
}[];
/** 할 일별 선택에서 "직접 입력"을 뜻하는 값. 실제 분은 CustomReminderInput에 있다. */
export declare const CUSTOM_REMINDER_CHOICE = "custom";
export declare const CUSTOM_REMINDER_ERROR = "\uC54C\uB9BC \uC2DC\uC810\uC740 1\uBD84 \uC804\uBD80\uD130 7\uC77C \uC804 \uC0AC\uC774\uB85C \uC785\uB825\uD574 \uC8FC\uC138\uC694";
export interface CustomReminderInput {
    amount: string;
    unit: ReminderUnit;
}
export declare const DEFAULT_CUSTOM_REMINDER: CustomReminderInput;
/** 직접 입력 → 분. 양의 정수만, 결과가 1~MAX가 아니면 null. */
export declare const customToOffset: ({ amount, unit }: CustomReminderInput) => number | null;
/** 분 → 직접 입력 칸 값. 나눠떨어지는 가장 큰 단위를 쓴다. */
export declare const offsetToCustom: (minutes: number) => CustomReminderInput;
/** 폼의 선택 + 직접 입력 → 저장할 값(null = 기본값) 또는 오류. 웹·앱이 함께 쓴다. */
export declare const resolveReminderChoice: (choice: string, custom: CustomReminderInput) => {
    ok: true;
    value: ReminderSetting | null;
} | {
    ok: false;
    error: string;
};
export declare const REMINDER_DISABLED_HINT = "\uB9C8\uAC10\uC77C\uC2DC\uB97C \uC815\uD558\uBA74 \uC54C\uB9BC\uC744 \uACE0\uB97C \uC218 \uC788\uC5B4\uC694";
export declare const REMINDER_PASSED_HINT = "\uB9C8\uAC10\uAE4C\uC9C0 \uB0A8\uC740 \uC2DC\uAC04\uBCF4\uB2E4 \uAE38\uC5B4\uC11C \uC774 \uC54C\uB9BC\uC740 \uAC00\uC9C0 \uC54A\uC544\uC694";
/** 반복은 마감일시 칸이 사라지고 시작일시의 시:분이 매 회차 마감이 된다. 알림 기준을 알려 준다. */
export declare const REMINDER_RECURRING_HINT = "\uB9E4 \uD68C\uCC28 \uC2DC\uC791 \uC2DC\uAC01\uC744 \uAE30\uC900\uC73C\uB85C \uC54C\uB824\uC694";
/**
 * 마감은 아직인데 고른 시점이 이미 지나 알림이 가지 않는 경우(reminder-proxy가 지난 fireAt을 건너뛴다).
 * 폼이 저장을 막지 않고 안내만 하는 데 쓴다. 기본값(null)·off·마감 없음·이미 지난 마감은 false.
 */
export declare const isReminderAlreadyPassed: (dueAtIso: string | null, setting: ReminderSetting | null, now: number) => boolean;
/** 알림 기록용 상대 시각. 기록은 최대 7일이라 주·월 단위는 필요 없다. */
export declare const formatTimeAgo: (sentAt: number, now: number) => string;
export type ReminderFingerprintTodo = {
    id: string;
    dueAt: string | null;
    status: string;
    archived?: boolean;
    reminderOffsetMinutes?: unknown;
};
/** 알림 예약에 영향을 주는 값만 담은 지문. 제목 변경 같은 무관한 수정은 신호를 보내지 않는다. */
export declare const buildReminderFingerprint: (todos: ReminderFingerprintTodo[]) => string;
export * from "./message";
