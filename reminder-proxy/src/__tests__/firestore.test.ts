import { describe, it, expect, vi } from "vitest";
import { FirestoreClient, FirestoreError, decodeValue, toReminderTodo } from "../firestore";

const BASE = "https://firestore.googleapis.com/v1/projects/p1/databases/(default)/documents";
const fields = {
  userId: { stringValue: "u1" },
  title: { stringValue: "보고서" },
  status: { stringValue: "todo" },
  archived: { booleanValue: false },
  dueAt: { stringValue: "2026-10-01T09:00:00.000Z" },
  reminderOffsetMinutes: { integerValue: "60" },
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const client = (fetchFn: ReturnType<typeof vi.fn>) =>
  new FirestoreClient("p1", async () => "tok", fetchFn as unknown as typeof fetch);

describe("decodeValue", () => {
  it("REST 값 타입을 JS 값으로 바꾼다", () => {
    expect(decodeValue({ stringValue: "a" })).toBe("a");
    expect(decodeValue({ integerValue: "30" })).toBe(30);
    expect(decodeValue({ doubleValue: 1.5 })).toBe(1.5);
    expect(decodeValue({ booleanValue: true })).toBe(true);
    expect(decodeValue({ nullValue: null })).toBeNull();
    expect(decodeValue({ mapValue: { fields: { a: { stringValue: "b" } } } })).toEqual({ a: "b" });
    expect(decodeValue({ arrayValue: { values: [{ integerValue: "1" }] } })).toEqual([1]);
    expect(decodeValue({ arrayValue: {} })).toEqual([]);
  });
});

describe("toReminderTodo", () => {
  it("필드를 ReminderTodo로 매핑하고 archived 누락은 false", () => {
    const { archived: _a, ...noArchived } = fields;
    expect(toReminderTodo("t1", noArchived)).toEqual({
      id: "t1",
      userId: "u1",
      title: "보고서",
      status: "todo",
      archived: false,
      dueAt: "2026-10-01T09:00:00.000Z",
      reminderOffsetMinutes: 60,
      startAt: null,
      createdAt: null,
      parentId: null,
      recurring: false,
    });
  });

  it("startAt·createdAt은 문자열(타임스탬프 포함)만 보존하고 없으면 null", () => {
    const todo = toReminderTodo("t", {
      ...fields,
      startAt: { stringValue: "2026-09-21T09:00:00.000Z" },
      createdAt: { timestampValue: "2026-09-20T00:00:00Z" },
    });
    expect(todo.startAt).toBe("2026-09-21T09:00:00.000Z");
    expect(todo.createdAt).toBe("2026-09-20T00:00:00Z");
    expect(toReminderTodo("t", { ...fields, startAt: { nullValue: null } }).startAt).toBeNull();
  });

  it("reminderOffsetMinutes 문자열 off와 누락을 보존한다", () => {
    expect(toReminderTodo("t", { ...fields, reminderOffsetMinutes: { stringValue: "off" } }).reminderOffsetMinutes).toBe("off");
    const { reminderOffsetMinutes: _r, ...rest } = fields;
    expect(toReminderTodo("t", rest).reminderOffsetMinutes).toBeUndefined();
  });
});

describe("FirestoreClient", () => {
  it("queryUpcomingTodos는 userId + dueAt 범위로 runQuery한다", async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      json([
        { document: { name: `projects/p1/databases/(default)/documents/todos/t1`, fields } },
        { readTime: "2026-10-01T00:00:00Z" },
      ]),
    );
    const todos = await client(fetchFn).queryUpcomingTodos("u1", "2026-10-01T00:00:00.000Z", "2026-10-09T00:00:00.000Z");

    expect(todos.map((t) => t.id)).toEqual(["t1"]);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe(`${BASE}:runQuery`);
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer tok");
    expect(JSON.parse(init.body)).toEqual({
      structuredQuery: {
        from: [{ collectionId: "todos" }],
        where: {
          compositeFilter: {
            op: "AND",
            filters: [
              { fieldFilter: { field: { fieldPath: "userId" }, op: "EQUAL", value: { stringValue: "u1" } } },
              {
                fieldFilter: {
                  field: { fieldPath: "dueAt" },
                  op: "GREATER_THAN_OR_EQUAL",
                  value: { stringValue: "2026-10-01T00:00:00.000Z" },
                },
              },
              {
                fieldFilter: {
                  field: { fieldPath: "dueAt" },
                  op: "LESS_THAN_OR_EQUAL",
                  value: { stringValue: "2026-10-09T00:00:00.000Z" },
                },
              },
            ],
          },
        },
      },
    });
  });

  it("getChildProgress는 userId + parentId로 조회해 전체·완료 수를 센다", async () => {
    const child = (id: string, status: string) => ({
      document: { name: `projects/p1/databases/(default)/documents/todos/${id}`, fields: { ...fields, status: { stringValue: status } } },
    });
    const fetchFn = vi.fn().mockResolvedValue(
      json([child("c1", "done"), child("c2", "done"), child("c3", "todo"), { readTime: "2026-10-01T00:00:00Z" }]),
    );
    expect(await client(fetchFn).getChildProgress("u1", "p1")).toEqual({ total: 3, done: 2 });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe(`${BASE}:runQuery`);
    expect(JSON.parse(init.body).structuredQuery.where.compositeFilter.filters).toEqual([
      { fieldFilter: { field: { fieldPath: "userId" }, op: "EQUAL", value: { stringValue: "u1" } } },
      { fieldFilter: { field: { fieldPath: "parentId" }, op: "EQUAL", value: { stringValue: "p1" } } },
    ]);
  });

  it("getChildProgress는 끝내지 못하고 보관된 하위 할 일을 세지 않는다", async () => {
    const child = (id: string, status: string, archived: boolean) => ({
      document: {
        name: `projects/p1/databases/(default)/documents/todos/${id}`,
        fields: { ...fields, status: { stringValue: status }, archived: { booleanValue: archived } },
      },
    });
    const fetchFn = vi.fn().mockResolvedValue(
      json([child("c1", "done", false), child("c2", "done", true), child("c3", "todo", true), child("c4", "doing", true)]),
    );
    expect(await client(fetchFn).getChildProgress("u1", "p1")).toEqual({ total: 2, done: 2 });
  });

  it("toReminderTodo는 parentId를 문자열일 때만 보존한다", () => {
    expect(toReminderTodo("t", { ...fields, parentId: { stringValue: "p1" } }).parentId).toBe("p1");
    expect(toReminderTodo("t", { ...fields, parentId: { nullValue: null } }).parentId).toBeNull();
  });

  it("toReminderTodo는 recurrence가 객체일 때만 recurring이다(반복을 끈 회차는 null)", () => {
    const rule = { mapValue: { fields: { freq: { stringValue: "daily" } } } };
    expect(toReminderTodo("t", { ...fields, recurrence: rule }).recurring).toBe(true);
    expect(toReminderTodo("t", { ...fields, recurrence: { nullValue: null } }).recurring).toBe(false);
    expect(toReminderTodo("t", fields).recurring).toBe(false);
  });

  it("getChildProgress는 실패 응답이면 FirestoreError", async () => {
    const fetchFn = vi.fn().mockResolvedValue(json({}, 500));
    await expect(client(fetchFn).getChildProgress("u1", "p1")).rejects.toBeInstanceOf(FirestoreError);
  });

  it("getTodo는 404면 null, 다른 사용자 문서면 null", async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(json({ error: {} }, 404))
      .mockResolvedValueOnce(json({ name: "x/todos/t1", fields: { ...fields, userId: { stringValue: "other" } } }))
      .mockResolvedValueOnce(json({ name: "x/todos/t1", fields }));
    const c = client(fetchFn);
    expect(await c.getTodo("u1", "t1")).toBeNull();
    expect(await c.getTodo("u1", "t1")).toBeNull();
    expect((await c.getTodo("u1", "t1"))?.title).toBe("보고서");
    expect(fetchFn.mock.calls[0][0]).toBe(`${BASE}/todos/t1`);
  });

  it("getReminderDefault는 문서가 없으면 undefined", async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(json({}, 404))
      .mockResolvedValueOnce(json({ fields: { reminderDefaultOffsetMinutes: { stringValue: "off" } } }));
    const c = client(fetchFn);
    expect(await c.getReminderDefault("u1")).toBeUndefined();
    expect(await c.getReminderDefault("u1")).toBe("off");
    expect(fetchFn.mock.calls[0][0]).toBe(`${BASE}/userSettings/u1`);
  });

  it("404가 아닌 실패는 FirestoreError", async () => {
    const fetchFn = vi.fn().mockResolvedValue(json({}, 503));
    await expect(client(fetchFn).getTodo("u1", "t1")).rejects.toBeInstanceOf(FirestoreError);
  });
});

describe("FirestoreClient 기본 fetch", () => {
  // googleAuth 테스트와 같은 이유: 기본 fetch가 인스턴스를 this로 받으면 Workers에서 터진다.
  it("fetchFn을 넘기지 않으면 전역 fetch를 올바른 this로 호출한다", async () => {
    const strictFetch = vi.fn(function (this: unknown) {
      if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
      return Promise.resolve(json({}, 404));
    });
    vi.stubGlobal("fetch", strictFetch);
    try {
      expect(await new FirestoreClient("p1", async () => "tok").getTodo("u1", "t1")).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
