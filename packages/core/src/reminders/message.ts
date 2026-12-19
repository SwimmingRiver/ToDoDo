/**
 * 알림 본문의 "도도 문구". 마감형(일반 할 일)과 루틴형(살아 있는 반복 회차)으로 나뉜다.
 * - 마감형: 상황 문구(상태 인정) 뒤에 시점 문구(남은 시간 + 도도 말투)를 붙인다. 정각에는 상황 문구를 붙이지 않는다.
 * - 루틴형: 약 챙겨 먹기처럼 마감이 아니라 "시간"이라, 마감·떨림·진행도 말 없이 시점 문구만 쓴다.
 * 문구는 2026-12-19 사용자 확정(docs/superpowers/specs/2026-12-19-reminder-copy-cleanup-design.md,
 * 도도 성격 설정안 v2). 한 알림에 느낌표는 최대 1개다.
 * reminder-proxy가 발송 직전에 쓰고, 웹·앱이 같은 규칙을 볼 수 있게 core에 둔다.
 * firebase를 import하지 않는다.
 */
import { formatOffsetAmount, isPresetOffset, reminderHistoryLabel, type ReminderOffsetMinutes, type ReminderPresetOffset } from "./index";

/** deadline = 마감이 있는 일반 할 일, routine = 살아 있는 반복 회차(recurrence != null). */
export type ReminderKind = "deadline" | "routine";

export type ReminderSituation = "almostDone" | "inProgressLong" | "inProgress" | "notStarted" | "none";

export interface ChildProgress {
  total: number;
  done: number;
}

export interface SituationInput {
  status: string;
  dueAt: string;
  /** 알림이 울리는 시각(ms). "N일 동안"은 시작부터 이 시각까지 지난 기간이다. */
  fireAt: number;
  startAt: string | null;
  createdAt: string | null;
  /** null = 조회 실패 등으로 모름. */
  children: ChildProgress | null;
}

export const ALMOST_DONE_MIN_CHILDREN = 2;
export const ALMOST_DONE_RATIO = 0.7;
export const LONG_TASK_DAYS = 7;

/** 상황 문구: 상태만 인정하고 제안은 넣지 않는다(제안은 시점 문구에만 — 한 알림에 제안이 두 번 들어가지 않게). */
export const REMINDER_SITUATION_LINES: Record<Exclude<ReminderSituation, "none">, readonly string[]> = {
  almostDone: ["거의 다 했어요.", "마지막 한 걸음만 남았어요.", "체크 직전이에요."],
  inProgressLong: ["{days}일 동안 함께한 일이에요.", "{days}일째 같이 붙잡고 있는 일이에요."],
  inProgress: ["잘하고 있어요. 혹시 몰라서요.", "하고 있는 일이에요. 시간만 알려 드려요."],
  notStarted: ["아직 시작 전이에요. 살짝 알려 드려요.", "시작 전인 일이에요. 살짝 알려 드려요."],
};

/** 마감형 시점 문구: 모든 후보에 남은 시간이 숫자로 들어간다. 알림 기록(벨 메뉴)은 reminderHistoryLabel을 쓴다. */
export const REMINDER_TIMING_LINES: Record<ReminderPresetOffset, readonly string[]> = {
  1440: ["마감은 내일 이 시간이에요. 아직 여유 있어요.", "내일 이 시간이 마감이에요. 오늘 조금만 해 둘까요?"],
  60: ["1시간 남았어요. 지금 시작하면 넉넉해요.", "마감까지 1시간이에요. 딱 좋은 때예요."],
  30: ["30분 남았어요. 저도 떨려요. 같이 끝내요.", "마감까지 30분이에요. 같이 끝내요."],
  10: ["10분 남았어요! 제 날개가 떨려요.", "마감 10분 전이에요. 마지막 체크해요."],
  0: ["지금 마감이에요! 저도 떨려요.", "마감 시간이에요. 같이 확인해요."],
};

/** 루틴형 시점 문구. 기준은 마감이 아니라 반복 회차의 시작 시각이다. */
export const REMINDER_ROUTINE_TIMING_LINES: Record<ReminderPresetOffset, readonly string[]> = {
  1440: ["내일 이 시간이에요.", "내일도 같은 시간이에요."],
  60: ["1시간 뒤예요. 미리 챙겨 두면 편해요.", "1시간 남았어요. 천천히 준비해요."],
  30: ["30분 뒤예요. 슬슬 준비해요.", "30분 남았어요. 천천히 준비해요."],
  10: ["10분 뒤예요. 준비해 볼까요?", "10분 남았어요. 곧 시간이에요."],
  0: ["지금이에요. 저도 옆에 있을게요.", "시간이 됐어요. 하나씩 해요."],
};

/** 직접 입력(프리셋 외) 시점 문구. {n}은 "2시간"·"3일"·"90분"처럼 단위가 붙은 값이다. */
export const REMINDER_CUSTOM_TIMING_LINES: Record<ReminderKind, readonly string[]> = {
  deadline: ["{n} 남았어요. 같이 끝내요.", "마감까지 {n}이에요. 같이 끝내요."],
  routine: ["{n} 뒤예요. 천천히 준비해요.", "{n} 남았어요. 곧 시간이에요."],
};

/**
 * 상황과 어긋나는 시점 문구(2026-12-14 /code-review 지적, 사용자 확정 A안). 문구는 그대로 두고 그 상황에서만 뺀다.
 * "지금 시작하면"은 이미 하고 있는 일에, "마지막 체크"는 시작도 안 한 일에 맞지 않는다.
 * 빼도 시점마다 후보가 하나 이상 남는다(테스트로 고정).
 */
const EXCLUDED_TIMING_LINES: Partial<Record<ReminderSituation, readonly string[]>> = {
  almostDone: ["1시간 남았어요. 지금 시작하면 넉넉해요."],
  inProgress: ["1시간 남았어요. 지금 시작하면 넉넉해요."],
  inProgressLong: ["1시간 남았어요. 지금 시작하면 넉넉해요."],
  notStarted: ["마감 10분 전이에요. 마지막 체크해요."],
};

const DAY_MS = 24 * 60 * 60_000;

/**
 * 시작(없거나 빈 값이면 생성)부터 알림 시각까지 지난 일수. 문구가 "N일 동안 함께한 일"이라
 * 마감이 아니라 알림 시각까지 잰다. 날짜를 모르거나 시작이 알림·마감보다 뒤면 null.
 * ms 차이라 타임존과 무관하다.
 */
const taskDays = (input: SituationInput): number | null => {
  const from = Date.parse(input.startAt || input.createdAt || "");
  const due = Date.parse(input.dueAt);
  if (Number.isNaN(from) || Number.isNaN(due) || due < from || input.fireAt < from) return null;
  return Math.floor((Math.min(input.fireAt, due) - from) / DAY_MS);
};

export const classifyReminderSituation = (
  input: SituationInput,
): { situation: ReminderSituation; days: number | null } => {
  const days = taskDays(input);
  const { children } = input;
  if (children && children.total >= ALMOST_DONE_MIN_CHILDREN && children.done / children.total >= ALMOST_DONE_RATIO) {
    return { situation: "almostDone", days };
  }
  if (input.status === "doing") {
    return { situation: days !== null && days >= LONG_TASK_DAYS ? "inProgressLong" : "inProgress", days };
  }
  if (input.status === "todo") return { situation: "notStarted", days };
  return { situation: "none", days };
};

/**
 * FNV-1a 32비트 + murmur3 fmix32 마무리. 같은 알림(todoId:fireAt)은 재시도해도 같은 문구가 되게 하는
 * 결정론적 선택용. 마무리 섞기가 없으면 최하위 비트가 "글자 최하위 비트들의 XOR"로만 정해져
 * seed와 `${seed}:timing`의 % 2가 늘 같이 움직이고, 상황·시점 조합 절반이 영영 안 나온다.
 */
const hash = (seed: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
};

/** 후보 중 하나를 seed로 고른다. 후보가 없으면 null — 문구 한 줄 때문에 알림이 실패하면 안 된다. */
export const pickReminderLine = (lines: readonly string[], seed: string): string | null =>
  lines.length === 0 ? null : lines[hash(seed) % lines.length];

export const buildReminderMessage = (args: {
  situation: ReminderSituation;
  days: number | null;
  offset: ReminderOffsetMinutes;
  seed: string;
  /** 기본 deadline. routine이면 상황 문구 없이 루틴 시점 문구만 쓴다. */
  kind?: ReminderKind;
}): string => {
  const kind = args.kind ?? "deadline";
  const excluded = kind === "deadline" ? (EXCLUDED_TIMING_LINES[args.situation] ?? []) : [];
  const presetLines = kind === "routine" ? REMINDER_ROUTINE_TIMING_LINES : REMINDER_TIMING_LINES;
  const lines = isPresetOffset(args.offset)
    ? presetLines[args.offset]
    : REMINDER_CUSTOM_TIMING_LINES[kind].map((line) => line.replace("{n}", formatOffsetAmount(args.offset)));
  const timing = pickReminderLine(
    lines.filter((line) => !excluded.includes(line)),
    `${args.seed}:timing`,
  );
  // 후보가 모두 비는 일은 없지만, 문구 한 줄 때문에 알림이 실패하면 안 된다.
  const body = timing ?? reminderHistoryLabel(args.offset);
  // 루틴은 상황 문구가 없다. 마감형도 정각에는 "알려 드려요"류 상황 문구가 어긋나 붙이지 않는다.
  if (kind === "routine" || args.situation === "none" || args.offset === 0) return body;
  const line = pickReminderLine(REMINDER_SITUATION_LINES[args.situation], args.seed);
  if (line === null) return body;
  return `${line.replace("{days}", String(args.days ?? ""))} ${body}`;
};
