/**
 * 마감 알림 본문의 "도도 상황 문구". 할 일의 진행도·상태·기간으로 상황을 고르고,
 * 상황마다 미리 정한 문구 중 하나를 붙인다(2026-12-06 사용자 확정 문구).
 * reminder-proxy가 발송 직전에 쓰고, 웹·앱이 같은 규칙을 볼 수 있게 core에 둔다.
 * firebase를 import하지 않는다.
 */
import { reminderBody, type ReminderOffsetMinutes } from "./index";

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

export const REMINDER_SITUATION_LINES: Record<Exclude<ReminderSituation, "none">, readonly string[]> = {
  almostDone: ["거의 다 했어요!", "조금만 더 하면 끝이에요!", "마지막 한 걸음만 남았어요!"],
  inProgressLong: [
    "{days}일 동안 시간이 있었는데, 지금쯤은 다 했겠죠?",
    "{days}일 동안 함께한 일이에요. 오늘 끝내 봐요!",
  ],
  inProgress: ["하고 있는 거 알아요. 마무리만 남았어요!", "잘하고 있어요. 이제 끝내러 가 봐요!"],
  notStarted: ["이거 잊으신 건 아니죠?", "슬슬 시작해 볼까요?", "도도가 살짝 알려 드려요. 시작해 볼까요?"],
};

/**
 * 시점 문구와 붙으면 앞뒤가 안 맞는 후보(12-06 사용자 확정). 정각에 "시작해 볼까요?",
 * 하루 전에 "오늘 끝내 봐요!"는 어색하므로 그 시점에서만 뺀다.
 */
const EXCLUDED_LINES_BY_OFFSET: Partial<Record<ReminderOffsetMinutes, readonly string[]>> = {
  0: ["슬슬 시작해 볼까요?", "도도가 살짝 알려 드려요. 시작해 볼까요?"],
  1440: ["{days}일 동안 함께한 일이에요. 오늘 끝내 봐요!"],
};

const DAY_MS = 24 * 60 * 60_000;

/**
 * 시작(없거나 빈 값이면 생성)부터 알림 시각까지 지난 일수. 문구가 "N일 동안 시간이 있었는데"라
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

/** FNV-1a 32비트. 같은 알림(todoId:fireAt)은 재시도해도 같은 문구가 되게 하는 결정론적 선택용. */
const hash = (seed: string): number => {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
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
}): string => {
  const timing = reminderBody(args.offset);
  if (args.situation === "none") return timing;
  const excluded = EXCLUDED_LINES_BY_OFFSET[args.offset] ?? [];
  const lines = REMINDER_SITUATION_LINES[args.situation].filter((line) => !excluded.includes(line));
  const line = pickReminderLine(lines, args.seed);
  if (line === null) return timing;
  return `${line.replace("{days}", String(args.days ?? ""))} ${timing}`;
};
