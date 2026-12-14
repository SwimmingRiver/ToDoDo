/**
 * 마감 알림 본문의 "도도 문구". 할 일의 진행도·상태·기간으로 상황을 고르고, 상황 문구(상태 인정)
 * 뒤에 시점 문구(남은 시간 + 도도 말투)를 붙인다. 문구는 2026-12-14 사용자 확정
 * (docs/superpowers/specs/2026-12-14-dodo-reminder-voice-design.md, 도도 성격 설정안 v2).
 * reminder-proxy가 발송 직전에 쓰고, 웹·앱이 같은 규칙을 볼 수 있게 core에 둔다.
 * firebase를 import하지 않는다.
 */
import { isPresetOffset, reminderBody, type ReminderOffsetMinutes, type ReminderPresetOffset } from "./index";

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
  almostDone: ["거의 다 했어요!", "마지막 한 걸음만 남았어요!", "체크 직전이에요!"],
  inProgressLong: ["{days}일 동안 함께한 일이에요.", "{days}일째 같이 붙잡고 있는 일이에요."],
  inProgress: ["하는 중인 거 알지만 알려 드려요.", "잘하고 있어요. 혹시 몰라서요."],
  notStarted: ["아직 시작 전이라 알려 드려요.", "도도가 살짝 알려 드려요."],
};

/** 시점 문구: 모든 후보에 남은 시간이 숫자로 들어간다. 알림 기록(벨 메뉴)은 담백한 reminderBody를 쓴다. */
export const REMINDER_TIMING_LINES: Record<ReminderPresetOffset, readonly string[]> = {
  1440: ["마감은 내일 이 시간이에요. 아직 여유 있어요.", "내일 이 시간이 마감이에요. 오늘 조금만 해 둘까요?"],
  60: ["1시간 남았어요. 지금 시작하면 넉넉해요.", "마감까지 1시간이에요. 딱 좋은 때예요."],
  30: ["30분 남았어요! 저도 떨려요. 같이 끝내요.", "마감까지 30분이에요. 같이 끝내요."],
  10: ["10분 남았어요! 도도 날개가 떨려요.", "마감 10분 전이에요! 마지막 체크 가요."],
  0: ["지금 마감이에요! 저도 떨려요.", "마감 시간이에요. 못 끝냈으면 옮기는 것도 결정이에요."],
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
  notStarted: ["마감 10분 전이에요! 마지막 체크 가요."],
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
}): string => {
  const excluded = EXCLUDED_TIMING_LINES[args.situation] ?? [];
  // 직접 입력한 비프리셋 값은 도도 시점 문구가 없어 아래 reminderBody로 대체된다.
  const timingLines = (isPresetOffset(args.offset) ? REMINDER_TIMING_LINES[args.offset] : []).filter((line) => !excluded.includes(line));
  const timing = pickReminderLine(timingLines, `${args.seed}:timing`) ?? reminderBody(args.offset);
  if (args.situation === "none") return timing;
  const line = pickReminderLine(REMINDER_SITUATION_LINES[args.situation], args.seed);
  if (line === null) return timing;
  return `${line.replace("{days}", String(args.days ?? ""))} ${timing}`;
};
