import { describe, it, expect } from "vitest";
import type { Todo } from "../../types/todo";
import { toDateKey } from "../../insights/date";
import { applySyncResults, isSyncEligible, planCalendarSync } from "../plan";
import type { SyncSnapshot } from "../types";

const todo = (over: Partial<Todo> = {}): Todo => ({
  id: "t1",
  userId: "u",
  title: "할 일",
  status: "todo",
  priority: "medium",
  startAt: null,
  dueAt: "2026-03-01T15:30:00.000Z",
  doneAt: null,
  parentId: null,
  order: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...over,
});

describe("isSyncEligible", () => {
  it("시작일·마감일이 둘 다 없거나 archived면 대상이 아니다", () => {
    expect(isSyncEligible(todo())).toBe(true);
    expect(isSyncEligible(todo({ dueAt: null }))).toBe(false);
    expect(isSyncEligible(todo({ dueAt: null, startAt: "2026-03-01T15:00:00.000Z" }))).toBe(true);
    expect(isSyncEligible(todo({ archived: true }))).toBe(false);
  });
});

describe("planCalendarSync", () => {
  it("googleEventId 없음 → upsert(null)", () => {
    const { upserts } = planCalendarSync([todo()], new Map());
    expect(upserts).toHaveLength(1);
    expect(upserts[0]).toMatchObject({ id: "t1", googleEventId: null, action: "upsert", title: "할 일" });
  });

  it("스냅샷 updatedAt 같고 id 있음 → 제외", () => {
    const t = todo({ googleEventId: "g1" });
    const snap: SyncSnapshot = new Map([["t1", { updatedAt: t.updatedAt, googleEventId: "g1" }]]);
    const plan = planCalendarSync([t], snap);
    expect(plan.upserts).toEqual([]);
    expect(plan.deletes).toEqual([]);
  });

  it("updatedAt 다름 → Firestore id로 upsert (스냅샷 id 아님)", () => {
    const t = todo({ googleEventId: "fs-id", updatedAt: "2026-02-01T00:00:00.000Z" });
    const snap: SyncSnapshot = new Map([["t1", { updatedAt: "2026-01-01T00:00:00.000Z", googleEventId: "old" }]]);
    expect(planCalendarSync([t], snap).upserts[0].googleEventId).toBe("fs-id");
  });

  it("Firestore id 없고 스냅샷에만 id가 있어도 null로 보낸다", () => {
    const snap: SyncSnapshot = new Map([["t1", { updatedAt: "x", googleEventId: "stale" }]]);
    expect(planCalendarSync([todo()], snap).upserts[0].googleEventId).toBeNull();
  });

  it("archived·날짜 없음은 upsert 대상이 아니고 eligibleById에도 없다", () => {
    const plan = planCalendarSync([todo({ archived: true }), todo({ id: "t2", dueAt: null })], new Map());
    expect(plan.upserts).toEqual([]);
    expect(plan.eligibleById.size).toBe(0);
  });

  it("스냅샷에만 있고 id 있음 → delete", () => {
    const snap: SyncSnapshot = new Map([["gone", { updatedAt: "x", googleEventId: "g9" }]]);
    expect(planCalendarSync([], snap).deletes).toEqual([
      { id: "gone", title: "", dueAt: "", googleEventId: "g9", action: "delete" },
    ]);
  });

  it("스냅샷 항목에 id가 없으면 delete 안 함", () => {
    const snap: SyncSnapshot = new Map([["gone", { updatedAt: "x", googleEventId: null }]]);
    expect(planCalendarSync([], snap).deletes).toEqual([]);
  });

  it("dueAt은 실행 TZ의 로컬 날짜 키로 변환된다", () => {
    const iso = "2026-03-01T15:30:00.000Z";
    const { upserts } = planCalendarSync([todo({ dueAt: iso })], new Map());
    expect(upserts[0].dueAt).toBe(toDateKey(new Date(iso)));
    expect(upserts[0].dueAt).toMatch(/^2026-03-0[12]$/);
  });

  it("마감이 없으면 시작일의 로컬 날짜로, 둘 다 있으면 마감일로 보낸다", () => {
    const startAt = "2026-02-10T15:00:00.000Z";
    const startOnly = planCalendarSync([todo({ dueAt: null, startAt })], new Map());
    expect(startOnly.upserts[0].dueAt).toBe(toDateKey(new Date(startAt)));
    const dueAt = "2026-03-01T15:30:00.000Z";
    const both = planCalendarSync([todo({ dueAt, startAt })], new Map());
    expect(both.upserts[0].dueAt).toBe(toDateKey(new Date(dueAt)));
  });

  it("마감을 지워도 시작일이 남아 있으면 삭제하지 않고 시작일로 옮긴다", () => {
    const t = todo({ dueAt: null, startAt: "2026-02-10T15:00:00.000Z", googleEventId: "g1", updatedAt: "2026-02-01T00:00:00.000Z" });
    const snap: SyncSnapshot = new Map([["t1", { updatedAt: "2026-01-01T00:00:00.000Z", googleEventId: "g1" }]]);
    const plan = planCalendarSync([t], snap);
    expect(plan.deletes).toEqual([]);
    expect(plan.upserts[0]).toMatchObject({ googleEventId: "g1", action: "upsert" });
  });
});

// 알림은 ToDoDo가 보낸다. ToDoDo가 이 할 일 알림을 보내지 않을 때(사용자가 끔)만 구글 기본
// 알림을 남겨, 일정마다 알림이 정확히 하나가 되게 한다.
describe("planCalendarSync keepGoogleReminders", () => {
  it("ToDoDo가 알림을 보내면(기본값) false", () => {
    const { upserts } = planCalendarSync([todo()], new Map());
    expect(upserts[0].keepGoogleReminders).toBe(false);
  });

  it("할 일 알림이 off면 true", () => {
    const { upserts } = planCalendarSync([todo({ reminderOffsetMinutes: "off" })], new Map());
    expect(upserts[0].keepGoogleReminders).toBe(true);
  });

  it("사용자 기본값이 off면 할 일 값과 무관하게 true", () => {
    const { upserts } = planCalendarSync([todo({ reminderOffsetMinutes: 30 })], new Map(), "off");
    expect(upserts[0].keepGoogleReminders).toBe(true);
  });

  it("마감이 없으면 ToDoDo가 알림을 보내지 않으므로 true, 완료했으면 false", () => {
    const startOnly = { dueAt: null, startAt: "2026-02-10T15:00:00.000Z" };
    expect(planCalendarSync([todo(startOnly)], new Map()).upserts[0].keepGoogleReminders).toBe(true);
    expect(planCalendarSync([todo({ ...startOnly, status: "done" })], new Map()).upserts[0].keepGoogleReminders).toBe(false);
  });

  it("완료한 할 일은 알림 설정이 off여도 false — 완료한 일로 어디서도 울리지 않게", () => {
    const { upserts } = planCalendarSync([todo({ status: "done", reminderOffsetMinutes: "off" })], new Map());
    expect(upserts[0].keepGoogleReminders).toBe(false);
  });

  it("updatedAt이 같아도 스냅샷의 keepGoogleReminders와 다르면 다시 upsert", () => {
    const t = todo({ googleEventId: "g1" });
    const snap: SyncSnapshot = new Map([
      ["t1", { updatedAt: t.updatedAt, googleEventId: "g1", keepGoogleReminders: false }],
    ]);
    expect(planCalendarSync([t], snap, "off").upserts).toHaveLength(1);
    expect(planCalendarSync([t], snap, 30).upserts).toHaveLength(0);
  });

  it("스냅샷에 keepGoogleReminders가 없는 옛 항목은 비교하지 않는다(일괄 재동기화 안 함)", () => {
    const t = todo({ googleEventId: "g1" });
    const snap: SyncSnapshot = new Map([["t1", { updatedAt: t.updatedAt, googleEventId: "g1" }]]);
    expect(planCalendarSync([t], snap, "off").upserts).toHaveLength(0);
  });
});

describe("applySyncResults", () => {
  it("upsert 성공 → 스냅샷 set, id 바뀌면 firestoreUpdates", () => {
    const t = todo();
    const snap: SyncSnapshot = new Map();
    const { firestoreUpdates } = applySyncResults(
      [{ id: "t1", googleEventId: "g1" }],
      new Map([["t1", t]]),
      new Set(["t1"]),
      snap,
    );
    expect(snap.get("t1")).toEqual({ updatedAt: t.updatedAt, googleEventId: "g1" });
    expect(firestoreUpdates).toEqual([{ todoId: "t1", googleEventId: "g1" }]);
  });

  it("id가 그대로면 Firestore 업데이트 없음", () => {
    const t = todo({ googleEventId: "g1" });
    const snap: SyncSnapshot = new Map();
    const { firestoreUpdates } = applySyncResults(
      [{ id: "t1", googleEventId: "g1" }],
      new Map([["t1", t]]),
      new Set(["t1"]),
      snap,
    );
    expect(firestoreUpdates).toEqual([]);
    expect(snap.has("t1")).toBe(true);
  });

  it("보낸 payload의 keepGoogleReminders를 스냅샷에 기록한다", () => {
    const t = todo({ googleEventId: "g1" });
    const snap: SyncSnapshot = new Map();
    applySyncResults(
      [{ id: "t1", googleEventId: "g1" }],
      new Map([["t1", t]]),
      new Set(["t1"]),
      snap,
      [{ id: "t1", title: "할 일", dueAt: "2026-03-02", googleEventId: "g1", action: "upsert", keepGoogleReminders: true }],
    );
    expect(snap.get("t1")).toEqual({ updatedAt: t.updatedAt, googleEventId: "g1", keepGoogleReminders: true });
  });

  it("오류 항목 → 스냅샷·업데이트 없음", () => {
    const snap: SyncSnapshot = new Map([["t1", { updatedAt: "old", googleEventId: "g0" }]]);
    const { firestoreUpdates } = applySyncResults(
      [{ id: "t1", googleEventId: null, error: "boom" }],
      new Map([["t1", todo()]]),
      new Set(["t1"]),
      snap,
    );
    expect(firestoreUpdates).toEqual([]);
    expect(snap.get("t1")).toEqual({ updatedAt: "old", googleEventId: "g0" });
  });

  it("delete 성공 + 문서 존재 → googleEventId null 업데이트, 스냅샷 삭제", () => {
    const snap: SyncSnapshot = new Map([["t1", { updatedAt: "x", googleEventId: "g1" }]]);
    const { firestoreUpdates } = applySyncResults(
      [{ id: "t1", googleEventId: null }],
      new Map(),
      new Set(["t1"]),
      snap,
    );
    expect(firestoreUpdates).toEqual([{ todoId: "t1", googleEventId: null }]);
    expect(snap.has("t1")).toBe(false);
  });

  it("delete 성공 + 문서 없음 → 스냅샷만 삭제", () => {
    const snap: SyncSnapshot = new Map([["t1", { updatedAt: "x", googleEventId: "g1" }]]);
    const { firestoreUpdates } = applySyncResults([{ id: "t1", googleEventId: null }], new Map(), new Set(), snap);
    expect(firestoreUpdates).toEqual([]);
    expect(snap.has("t1")).toBe(false);
  });
});
