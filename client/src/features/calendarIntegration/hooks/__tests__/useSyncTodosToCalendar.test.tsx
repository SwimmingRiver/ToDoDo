import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { Todo } from "@/features/todo";
import { useSyncTodosToCalendar } from "../useSyncTodosToCalendar";
import { CalendarRevokedError, CalendarNotConnectedError } from "../../api";
import * as Sentry from "@sentry/react";

vi.mock("@sentry/react", () => ({ captureException: vi.fn() }));

vi.mock("@/shared/lib/firestore", () => ({ db: {} }));
vi.mock("@/shared/lib/firebase", () => ({
  auth: { currentUser: { uid: "user-1" } },
  googleProvider: {},
}));
vi.mock("firebase/firestore", () => ({
  doc: vi.fn(() => ({})),
  setDoc: vi.fn().mockResolvedValue(undefined),
  writeBatch: vi.fn(),
}));
vi.mock("@/features/todo", () => ({
  useGetTodos: vi.fn(),
}));
vi.mock("@/features/reminders", () => ({
  useReminderDefault: vi.fn(() => ({ data: 30, isPending: false })),
}));
vi.mock("../useCalendarIntegration", () => ({
  useCalendarIntegrationStatus: vi.fn(),
}));
vi.mock("../../api", async () => {
  const actual = await vi.importActual("../../api");
  return { ...actual, syncTodosToCalendar: vi.fn() };
});

// toDateKeyFromISO와 동일한 로컬 게터 방식으로 기대값을 계산한다 — 테스트 실행
// 환경의 TZ(로컬 개발 환경은 Asia/Seoul 고정 — client/src/test/setup.ts, CI는
// 추가로 America/New_York에서도 한 번 더 돈다)와 무관하게 항상 올바른 기대값과
// 비교하기 위함이다. "2026-09-01" 같은 하드코딩된 문자열은 음수 오프셋
// 타임존(America/New_York)에서 값이 달라져 CI의 두 번째 실행에서 실패한다.
const toLocalDateKey = (iso: string): string => {
  const d = new Date(iso);
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const baseTodo = (overrides: Partial<Todo>): Todo => ({
  id: "todo-1",
  userId: "user-1",
  title: "제목",
  status: "todo",
  createdAt: "2026-08-01T00:00:00.000Z",
  updatedAt: "2026-08-01T00:00:00.000Z",
  startAt: null,
  dueAt: "2026-09-01T00:00:00.000Z",
  doneAt: null,
  priority: "medium",
  parentId: null,
  order: 0,
  recurrence: null,
  recurrenceId: null,
  archived: false,
  ...overrides,
});

const createWrapper = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return Wrapper;
};

describe("useSyncTodosToCalendar", () => {
  beforeEach(async () => {
    localStorage.clear();
    vi.clearAllMocks();
    // clearAllMocks는 mockResolvedValueOnce 큐를 안 비운다 — 앞 테스트의 남은 값이 새지 않게 한다.
    const { syncTodosToCalendar } = await import("../../api");
    vi.mocked(syncTodosToCalendar).mockReset();
    const { useReminderDefault } = await import("@/features/reminders");
    vi.mocked(useReminderDefault).mockReturnValue({ data: 30, isPending: false } as never);
    const { writeBatch } = await import("firebase/firestore");
    vi.mocked(writeBatch).mockReturnValue({
      update: vi.fn(),
      commit: vi.fn().mockResolvedValue(undefined),
    } as never);
  });

  it("알림 기본값이 off면 keepGoogleReminders: true로 보낸다(구글 기본 알림 유지)", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useReminderDefault } = await import("@/features/reminders");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    const { syncTodosToCalendar } = await import("../../api");

    vi.mocked(useGetTodos).mockReturnValue({ data: [baseTodo({})] } as never);
    vi.mocked(useReminderDefault).mockReturnValue({ data: "off", isPending: false } as never);
    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "active" },
    } as never);
    vi.mocked(syncTodosToCalendar).mockResolvedValue([{ id: "todo-1", googleEventId: "g1" }]);

    renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });

    await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalled());
    expect(vi.mocked(syncTodosToCalendar).mock.calls[0][0][0].keepGoogleReminders).toBe(true);
  });

  it("알림 기본값을 읽는 중에는 동기화하지 않는다", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useReminderDefault } = await import("@/features/reminders");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    const { syncTodosToCalendar } = await import("../../api");

    vi.mocked(useGetTodos).mockReturnValue({ data: [baseTodo({})] } as never);
    vi.mocked(useReminderDefault).mockReturnValue({ data: undefined, isPending: true } as never);
    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "active" },
    } as never);

    renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(vi.mocked(syncTodosToCalendar)).not.toHaveBeenCalled();
  });

  it("연동 안 됐으면 아무것도 호출하지 않는다", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    const { syncTodosToCalendar } = await import("../../api");

    vi.mocked(useGetTodos).mockReturnValue({ data: [baseTodo({})] } as never);
    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: false, status: "active" },
    } as never);

    renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(vi.mocked(syncTodosToCalendar)).not.toHaveBeenCalled();
  });

  it("dueAt이 있는 대상 Todo를 upsert로 동기화한다 (로컬 날짜 키로 변환해서 보낸다)", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    const { syncTodosToCalendar } = await import("../../api");

    // UTC 16:00 = KST(+9) 기준 다음날 01:00. dueAt을 그대로 슬라이싱하면(버그)
    // 항상 "2026-08-31"이 나오지만, 로컬 변환을 거치면 실행 환경의 로컬
    // 타임존에 맞는 날짜가 나와야 한다 — toLocalDateKey가 그 기대값을 실행
    // 환경 기준으로 직접 계산한다.
    const inputIso = "2026-08-31T16:00:00.000Z";
    vi.mocked(useGetTodos).mockReturnValue({
      data: [baseTodo({ dueAt: inputIso })],
    } as never);
    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "active" },
    } as never);
    vi.mocked(syncTodosToCalendar).mockResolvedValue([
      { id: "todo-1", googleEventId: "event-1" },
    ]);

    renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });

    await waitFor(() => {
      expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledWith([
        {
          id: "todo-1",
          title: "제목",
          dueAt: toLocalDateKey(inputIso),
          googleEventId: null,
          action: "upsert",
          keepGoogleReminders: false,
        },
      ]);
    });
  });

  // 11-21 레이트 리밋 폭주: 실패 항목은 스냅샷에 안 들어가 todos 재조회(참조만 바뀜)마다
  // 즉시 다시 보내졌다. 이제는 쿨다운(5분) 동안 같은 updatedAt이면 다시 보내지 않고,
  // 쿨다운이 끝나거나 사용자가 수정하면 다시 보낸다.
  describe("실패 항목 쿨다운", () => {
    const NOW = 1_800_000_000_000;
    let nowSpy: ReturnType<typeof vi.spyOn>;
    beforeEach(() => {
      nowSpy = vi.spyOn(Date, "now").mockReturnValue(NOW);
    });
    afterEach(() => {
      nowSpy.mockRestore();
    });

    const setup = async () => {
      const { useGetTodos } = await import("@/features/todo");
      const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
      const { syncTodosToCalendar } = await import("../../api");
      vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
        data: { connected: true, status: "active" },
      } as never);
      const todo = baseTodo({});
      vi.mocked(useGetTodos).mockReturnValue({ data: [todo] } as never);
      vi.mocked(syncTodosToCalendar).mockResolvedValueOnce([
        { id: "todo-1", googleEventId: null, error: "403 rateLimitExceeded" },
      ]);
      const hook = renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });
      await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(1));
      // 실패한 항목이라 Firestore에 googleEventId를 쓰지 않는다.
      const { writeBatch } = await import("firebase/firestore");
      const firstBatch = vi.mocked(writeBatch).mock.results[0]?.value as { update: ReturnType<typeof vi.fn> };
      expect(firstBatch.update).not.toHaveBeenCalled();
      return { ...hook, todo, useGetTodos, syncTodosToCalendar };
    };

    it("실패한 항목은 쿨다운 동안 todos가 다시 와도(updatedAt 그대로) 재전송하지 않는다", async () => {
      const { rerender, todo, useGetTodos, syncTodosToCalendar } = await setup();

      nowSpy.mockReturnValue(NOW + 60_000);
      vi.mocked(useGetTodos).mockReturnValue({ data: [{ ...todo }] } as never);
      rerender();

      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(1);
    });

    it("쿨다운이 지나면 같은 항목을 다시 보낸다", async () => {
      const { rerender, todo, useGetTodos, syncTodosToCalendar } = await setup();

      nowSpy.mockReturnValue(NOW + 5 * 60_000);
      vi.mocked(syncTodosToCalendar).mockResolvedValueOnce([{ id: "todo-1", googleEventId: "event-1" }]);
      vi.mocked(useGetTodos).mockReturnValue({ data: [{ ...todo }] } as never);
      rerender();

      await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(2));
      expect(vi.mocked(syncTodosToCalendar)).toHaveBeenLastCalledWith([
        {
          id: "todo-1",
          title: "제목",
          dueAt: toLocalDateKey(todo.dueAt as string),
          googleEventId: null,
          action: "upsert",
          keepGoogleReminders: false,
        },
      ]);
    });

    it("실패 뒤 사용자가 수정하면(updatedAt 변경) 쿨다운 중이어도 바로 다시 보낸다", async () => {
      const { rerender, todo, useGetTodos, syncTodosToCalendar } = await setup();

      nowSpy.mockReturnValue(NOW + 1000);
      vi.mocked(syncTodosToCalendar).mockResolvedValueOnce([{ id: "todo-1", googleEventId: "event-1" }]);
      vi.mocked(useGetTodos).mockReturnValue({
        data: [{ ...todo, title: "수정됨", updatedAt: "2026-08-02T00:00:00.000Z" }],
      } as never);
      rerender();

      await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(2));
      expect(vi.mocked(syncTodosToCalendar)).toHaveBeenLastCalledWith([
        expect.objectContaining({ id: "todo-1", title: "수정됨", action: "upsert" }),
      ]);
    });

    it("요청 자체가 실패(네트워크·5xx)해도 그 묶음은 쿨다운에 걸어 즉시 재전송하지 않는다", async () => {
      const { useGetTodos } = await import("@/features/todo");
      const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
      const { syncTodosToCalendar } = await import("../../api");
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
        data: { connected: true, status: "active" },
      } as never);
      const todo = baseTodo({});
      vi.mocked(useGetTodos).mockReturnValue({ data: [todo] } as never);
      vi.mocked(syncTodosToCalendar).mockRejectedValueOnce(new Error("동기화 실패: 500"));

      const { rerender } = renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });
      await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(1));

      vi.mocked(useGetTodos).mockReturnValue({ data: [{ ...todo }] } as never);
      rerender();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(1);
      consoleError.mockRestore();
    });
  });

  // 리뷰 I-1: 묶음마다 todos를 무효화하면 루프 도중 재조회된 todos(뒤 묶음은 아직
  // googleEventId null)로 끝난 뒤 재실행이 돌아 뒤 묶음 10~20건을 다시 upsert했다.
  // 무효화는 루프가 끝난 뒤 한 번만, isRunning을 풀기 전에 기다린다.
  it("묶음 전송 중 todos가 재조회돼도 같은 항목을 두 번 보내지 않는다", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    const { syncTodosToCalendar } = await import("../../api");
    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "active" },
    } as never);
    const todos = Array.from({ length: 23 }, (_, i) => baseTodo({ id: `todo-${i}` }));
    vi.mocked(useGetTodos).mockReturnValue({ data: todos } as never);

    // Firestore에 반영된 googleEventId(=재조회하면 보이는 값)
    const synced = new Set<string>();
    vi.mocked(syncTodosToCalendar).mockImplementation(async (batch) => {
      await new Promise((resolve) => setTimeout(resolve, 1));
      batch.forEach((p) => synced.add(p.id));
      return batch.map((p) => ({ id: p.id, googleEventId: `event-${p.id}` }));
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let rerenderHook: () => void = () => {};
    vi.spyOn(queryClient, "invalidateQueries").mockImplementation(async () => {
      // 재조회 흉내(getDocs라 비동기): 조회 시점까지 Firestore에 쓰인 값으로 todos가
      // 조금 뒤에 다시 온다.
      const snapshotOfSynced = new Set(synced);
      await new Promise((resolve) => setTimeout(resolve, 5));
      vi.mocked(useGetTodos).mockReturnValue({
        data: todos.map((t) => (snapshotOfSynced.has(t.id) ? { ...t, googleEventId: `event-${t.id}` } : t)),
      } as never);
      rerenderHook();
    });
    const Wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { rerender } = renderHook(() => useSyncTodosToCalendar(), { wrapper: Wrapper });
    rerenderHook = () => rerender();

    await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(5));
    await new Promise((resolve) => setTimeout(resolve, 30));

    const sentIds = vi.mocked(syncTodosToCalendar).mock.calls.flatMap(([b]) => b.map((p) => p.id));
    expect(sentIds).toHaveLength(23);
    expect(new Set(sentIds).size).toBe(23);
  });

  // 리뷰 I-2: 요청 자체가 실패하면 남은(아직 안 보낸) 묶음도 쿨다운에 걸어야 한다 —
  // 안 그러면 재조회마다 다음 묶음을 즉시 보낸다.
  it("묶음 요청이 일반 오류로 실패하면 실패 묶음과 남은 묶음 모두 쿨다운에 건다", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    const { syncTodosToCalendar } = await import("../../api");
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "active" },
    } as never);
    const todos = Array.from({ length: 25 }, (_, i) => baseTodo({ id: `todo-${i}` }));
    vi.mocked(useGetTodos).mockReturnValue({ data: todos } as never);
    vi.mocked(syncTodosToCalendar)
      .mockImplementationOnce(async (batch) => batch.map((p) => ({ id: p.id, googleEventId: `event-${p.id}` })))
      .mockRejectedValueOnce(new Error("동기화 실패: 500"));

    const { rerender } = renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });
    await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 10));

    // 재조회: 첫 묶음(5건)은 Firestore에 반영됐다.
    vi.mocked(useGetTodos).mockReturnValue({
      data: todos.map((t, i) => (i < 5 ? { ...t, googleEventId: `event-${t.id}` } : t)),
    } as never);
    rerender();
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(2);
    consoleError.mockRestore();
  });

  // 리뷰 M-3: revoked→재연결이면 토큰이 바뀌었으니 예전 실패 기록은 무의미하다.
  it("revoked 뒤 재연결하면 쿨다운 기록을 비워 실패 항목을 바로 다시 보낸다", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    const { syncTodosToCalendar } = await import("../../api");
    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "active" },
    } as never);
    const todo = baseTodo({});
    vi.mocked(useGetTodos).mockReturnValue({ data: [todo] } as never);
    vi.mocked(syncTodosToCalendar).mockResolvedValueOnce([
      { id: "todo-1", googleEventId: null, error: "403 rateLimitExceeded" },
    ]);

    const { rerender } = renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });
    await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));

    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "revoked" },
    } as never);
    rerender();
    await new Promise((resolve) => setTimeout(resolve, 0));

    vi.mocked(syncTodosToCalendar).mockResolvedValueOnce([{ id: "todo-1", googleEventId: "event-1" }]);
    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "active" },
    } as never);
    vi.mocked(useGetTodos).mockReturnValue({ data: [{ ...todo }] } as never);
    rerender();

    await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(2));
  });

  it("로그인 사용자가 바뀌면 쿨다운 기록을 비운다", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    const { syncTodosToCalendar } = await import("../../api");
    const { auth } = await import("@/shared/lib/firebase");
    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "active" },
    } as never);
    const todo = baseTodo({});
    vi.mocked(useGetTodos).mockReturnValue({ data: [todo] } as never);
    vi.mocked(syncTodosToCalendar).mockResolvedValueOnce([
      { id: "todo-1", googleEventId: null, error: "403 rateLimitExceeded" },
    ]);

    const { rerender } = renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });
    await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const original = auth.currentUser;
    (auth as { currentUser: unknown }).currentUser = { uid: "user-2" };
    try {
      vi.mocked(syncTodosToCalendar).mockResolvedValueOnce([{ id: "todo-1", googleEventId: "event-1" }]);
      vi.mocked(useGetTodos).mockReturnValue({ data: [{ ...todo }] } as never);
      rerender();
      await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(2));
    } finally {
      (auth as { currentUser: unknown }).currentUser = original;
    }
  });

  it("묶음 전송 중 계정이 바뀌면 이전 계정의 남은 묶음을 새 계정으로 보내지 않는다", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    const { syncTodosToCalendar } = await import("../../api");
    const { auth } = await import("@/shared/lib/firebase");
    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "active" },
    } as never);
    const todos = Array.from({ length: 12 }, (_, i) => baseTodo({ id: `todo-${i}` }));
    vi.mocked(useGetTodos).mockReturnValue({ data: todos } as never);
    const original = auth.currentUser;
    vi.mocked(syncTodosToCalendar).mockImplementation(async (batch) => {
      (auth as { currentUser: unknown }).currentUser = { uid: "user-2" };
      return batch.map((p) => ({ id: p.id, googleEventId: `event-${p.id}` }));
    });
    try {
      renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });
      await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(1));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(1);
    } finally {
      (auth as { currentUser: unknown }).currentUser = original;
    }
  });

  // 리뷰: 뒤 묶음은 루프 시작 때 잡은 todos로 보내서, 도중에 지워진 할 일도 upsert하고 그
  // Firestore update가 batch 전체를 실패시켜 다른 항목의 googleEventId까지 잃었다.
  describe("묶음 도중 할 일이 지워지면", () => {
    const setupCache = async () => {
      const { useGetTodos } = await import("@/features/todo");
      const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
      const { syncTodosToCalendar } = await import("../../api");
      const { writeBatch, doc } = await import("firebase/firestore");
      vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
        data: { connected: true, status: "active" },
      } as never);
      vi.mocked(doc).mockImplementation(((_db: unknown, _col: string, id: string) => ({ id })) as never);
      const todos = Array.from({ length: 12 }, (_, i) => baseTodo({ id: `todo-${i}` }));
      vi.mocked(useGetTodos).mockReturnValue({ data: todos } as never);
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      queryClient.setQueryData(["todos"], todos);
      const updateSpy = vi.fn();
      vi.mocked(writeBatch).mockReturnValue({
        update: updateSpy,
        commit: vi.fn().mockResolvedValue(undefined),
      } as never);
      const Wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      );
      const removeFromCache = (id: string) =>
        queryClient.setQueryData<Todo[]>(["todos"], (prev) => (prev ?? []).filter((t) => t.id !== id));
      return { todos, queryClient, updateSpy, Wrapper, removeFromCache, syncTodosToCalendar };
    };
    afterEach(async () => {
      const { doc } = await import("firebase/firestore");
      vi.mocked(doc).mockImplementation((() => ({})) as never);
    });

    it("다음 묶음을 보내기 전에 최신 todos 캐시를 다시 읽어, 지워진 할 일은 보내지 않는다", async () => {
      const { Wrapper, removeFromCache, syncTodosToCalendar, updateSpy } = await setupCache();
      vi.mocked(syncTodosToCalendar).mockImplementation(async (batch) => {
        // 첫 묶음 요청 중에 todo-7(두 번째 묶음)이 지워졌다.
        if (batch.some((p) => p.id === "todo-0")) removeFromCache("todo-7");
        return batch.map((p) => ({ id: p.id, googleEventId: `event-${p.id}` }));
      });

      renderHook(() => useSyncTodosToCalendar(), { wrapper: Wrapper });

      await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(3));
      const sentIds = vi.mocked(syncTodosToCalendar).mock.calls.flatMap(([b]) => b.map((p) => p.id));
      expect(sentIds).not.toContain("todo-7");
      expect(sentIds).toHaveLength(11);
      await waitFor(() => expect(updateSpy).toHaveBeenCalledTimes(11));
    });

    it("요청 중에 지워진 할 일의 Firestore 업데이트는 batch에 넣지 않는다(batch 전체 실패 방지)", async () => {
      const { Wrapper, removeFromCache, syncTodosToCalendar, updateSpy } = await setupCache();
      vi.mocked(syncTodosToCalendar).mockImplementation(async (batch) => {
        if (batch.some((p) => p.id === "todo-0")) removeFromCache("todo-2");
        return batch.map((p) => ({ id: p.id, googleEventId: `event-${p.id}` }));
      });

      renderHook(() => useSyncTodosToCalendar(), { wrapper: Wrapper });

      await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(3));
      await waitFor(() => expect(updateSpy).toHaveBeenCalledTimes(11));
      const updatedIds = updateSpy.mock.calls.map(([ref]) => (ref as { id: string }).id);
      expect(updatedIds).not.toContain("todo-2");
    });
  });

  it("5건을 넘으면 5건씩 나눠 순서대로(앞 요청이 끝난 뒤) 보낸다", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    const { syncTodosToCalendar } = await import("../../api");
    const { writeBatch } = await import("firebase/firestore");
    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "active" },
    } as never);
    const todos = Array.from({ length: 23 }, (_, i) => baseTodo({ id: `todo-${i}` }));
    vi.mocked(useGetTodos).mockReturnValue({ data: todos } as never);

    let inFlight = 0;
    let maxInFlight = 0;
    vi.mocked(syncTodosToCalendar).mockImplementation(async (batch) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      return batch.map((p) => ({ id: p.id, googleEventId: `event-${p.id}` }));
    });
    const updateSpy = vi.fn();
    vi.mocked(writeBatch).mockReturnValue({
      update: updateSpy,
      commit: vi.fn().mockResolvedValue(undefined),
    } as never);

    renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });

    await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(5));
    expect(vi.mocked(syncTodosToCalendar).mock.calls.map(([b]) => b.length)).toEqual([5, 5, 5, 5, 3]);
    expect(maxInFlight).toBe(1);
    // 각 묶음의 결과가 전부 Firestore에 반영된다.
    await waitFor(() => expect(updateSpy).toHaveBeenCalledTimes(23));
  });

  it("묶음 도중 revoked가 나면 남은 묶음은 보내지 않고, 앞 묶음 결과는 그대로 반영한다", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    const { syncTodosToCalendar } = await import("../../api");
    const { writeBatch, setDoc } = await import("firebase/firestore");
    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "active" },
    } as never);
    const todos = Array.from({ length: 25 }, (_, i) => baseTodo({ id: `todo-${i}` }));
    vi.mocked(useGetTodos).mockReturnValue({ data: todos } as never);
    vi.mocked(syncTodosToCalendar)
      .mockImplementationOnce(async (batch) => batch.map((p) => ({ id: p.id, googleEventId: `event-${p.id}` })))
      .mockRejectedValueOnce(new CalendarRevokedError());
    const updateSpy = vi.fn();
    vi.mocked(writeBatch).mockReturnValue({
      update: updateSpy,
      commit: vi.fn().mockResolvedValue(undefined),
    } as never);

    renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });

    await waitFor(() =>
      expect(vi.mocked(setDoc)).toHaveBeenCalledWith(expect.anything(), { status: "revoked" }, { merge: true }),
    );
    expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(2);
    expect(updateSpy).toHaveBeenCalledTimes(5);
  });

  it("변경 없는 Todo는 다시 렌더링돼도 재전송하지 않는다", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    const { syncTodosToCalendar } = await import("../../api");

    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "active" },
    } as never);
    const todo = baseTodo({});
    vi.mocked(useGetTodos).mockReturnValue({ data: [todo] } as never);
    vi.mocked(syncTodosToCalendar).mockResolvedValue([{ id: "todo-1", googleEventId: "event-1" }]);

    const { rerender } = renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });
    await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(1));

    // 동기화 후 Firestore 갱신으로 googleEventId가 채워진 채, updatedAt이 동일한
    // 내용으로 참조만 바꿔 다시 렌더링 — 재전송되면 안 된다.
    vi.mocked(useGetTodos).mockReturnValue({
      data: [{ ...todo, googleEventId: "event-1" }],
    } as never);
    rerender();

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(1);
  });

  it("대상에서 빠진 Todo는 매핑된 이벤트를 삭제 요청하고, 문서가 남아있으면 googleEventId도 지운다", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    const { syncTodosToCalendar } = await import("../../api");
    const { writeBatch } = await import("firebase/firestore");

    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "active" },
    } as never);

    const todo = baseTodo({ googleEventId: "event-1" });
    vi.mocked(useGetTodos).mockReturnValue({ data: [todo] } as never);
    vi.mocked(syncTodosToCalendar).mockResolvedValueOnce([
      { id: "todo-1", googleEventId: "event-1" },
    ]);

    const updateSpy = vi.fn();
    vi.mocked(writeBatch).mockReturnValue({
      update: updateSpy,
      commit: vi.fn().mockResolvedValue(undefined),
    } as never);

    const { rerender } = renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });
    await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(1));

    // dueAt을 지워 대상에서만 빠지게 한다(문서 자체는 그대로 남아있음).
    const stillExistingTodo = { ...todo, dueAt: null, updatedAt: "2026-08-02T00:00:00.000Z" };
    vi.mocked(useGetTodos).mockReturnValue({ data: [stillExistingTodo] } as never);
    vi.mocked(syncTodosToCalendar).mockResolvedValueOnce([{ id: "todo-1", googleEventId: null }]);
    rerender();

    await waitFor(() => {
      expect(vi.mocked(syncTodosToCalendar)).toHaveBeenLastCalledWith([
        { id: "todo-1", title: "", dueAt: "", googleEventId: "event-1", action: "delete" },
      ]);
    });
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(expect.anything(), { googleEventId: null });
    });
  });

  it("archived된 Todo는 동기화 대상에서 제외한다", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    const { syncTodosToCalendar } = await import("../../api");

    vi.mocked(useGetTodos).mockReturnValue({
      data: [baseTodo({ archived: true })],
    } as never);
    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "active" },
    } as never);

    renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(vi.mocked(syncTodosToCalendar)).not.toHaveBeenCalled();
  });

  it("dueAt이 없는 Todo는 동기화 대상에서 제외한다", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    const { syncTodosToCalendar } = await import("../../api");

    vi.mocked(useGetTodos).mockReturnValue({
      data: [baseTodo({ dueAt: null })],
    } as never);
    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "active" },
    } as never);

    renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(vi.mocked(syncTodosToCalendar)).not.toHaveBeenCalled();
  });

  it("스냅샷이 localStorage에 저장되어 새로고침(새 훅 마운트) 후에도 대상에서 빠진 Todo를 정리한다", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    const { syncTodosToCalendar } = await import("../../api");

    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "active" },
    } as never);

    const todo = baseTodo({ googleEventId: "event-1" });
    vi.mocked(useGetTodos).mockReturnValue({ data: [todo] } as never);
    vi.mocked(syncTodosToCalendar).mockResolvedValueOnce([
      { id: "todo-1", googleEventId: "event-1" },
    ]);

    const { unmount } = renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });
    await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(1));
    unmount();

    // 새 훅 인스턴스(=새 페이지 로드를 흉내) — Todo가 아카이브/삭제돼 대상에서
    // 완전히 사라졌다. localStorage에 저장된 스냅샷이 없다면 이 훅은 이 Todo가
    // 있었다는 사실 자체를 몰라 정리 요청을 보낼 수 없다.
    vi.mocked(useGetTodos).mockReturnValue({ data: [] } as never);
    vi.mocked(syncTodosToCalendar).mockResolvedValueOnce([{ id: "todo-1", googleEventId: null }]);

    renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });

    await waitFor(() => {
      expect(vi.mocked(syncTodosToCalendar)).toHaveBeenLastCalledWith([
        { id: "todo-1", title: "", dueAt: "", googleEventId: "event-1", action: "delete" },
      ]);
    });
  });

  it("동기화 도중 CalendarRevokedError가 나면 연동 상태를 revoked로 기록한다", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    const { syncTodosToCalendar } = await import("../../api");
    const { setDoc } = await import("firebase/firestore");

    vi.mocked(useGetTodos).mockReturnValue({ data: [baseTodo({})] } as never);
    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "active" },
    } as never);
    vi.mocked(syncTodosToCalendar).mockRejectedValue(new CalendarRevokedError());

    renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });

    await waitFor(() => {
      expect(vi.mocked(setDoc)).toHaveBeenCalledWith(
        expect.anything(),
        { status: "revoked" },
        { merge: true },
      );
    });
  });

  // 다른 탭에서 해제한 뒤 이 탭의 연동 캐시(staleTime 60초)가 아직 connected:true면
  // Todo 수정 한 번에 전체 upsert가 나가고 Worker가 409 not_connected를 준다.
  // 이건 오류가 아니라 "연동 상태가 바뀌었다"는 신호다 — Sentry 대신 연동 상태를
  // 다시 읽어 훅이 스스로 멈추게 한다.
  it("동기화가 CalendarNotConnectedError로 실패하면 Sentry에 보고하지 않고 연동 상태 쿼리를 무효화한다", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    const { syncTodosToCalendar } = await import("../../api");
    vi.mocked(Sentry.captureException).mockClear();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    vi.mocked(useGetTodos).mockReturnValue({ data: [baseTodo({})] } as never);
    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "active" },
    } as never);
    vi.mocked(syncTodosToCalendar).mockRejectedValue(new CalendarNotConnectedError());

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const Wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    renderHook(() => useSyncTodosToCalendar(), { wrapper: Wrapper });

    await waitFor(() =>
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["calendarIntegration", "user-1"] }),
    );
    expect(vi.mocked(Sentry.captureException)).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  // 해제가 Worker 단계(토큰 삭제)까지 끝나고 Firestore 단계에서 실패하면 Firestore는
  // connected:true, Worker는 토큰 없음인 어긋난 상태가 된다. 재조회해도 같은 값이라
  // 이펙트가 안 돌고 동기화만 조용히 멈추므로, Worker를 진실로 보고 Firestore를 맞춘다.
  it("409 뒤 재조회해도 여전히 connected:true면 Firestore를 connected:false로 맞춘다", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    const { syncTodosToCalendar } = await import("../../api");
    const { setDoc } = await import("firebase/firestore");
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});

    vi.mocked(useGetTodos).mockReturnValue({ data: [baseTodo({})] } as never);
    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: true, status: "active" },
    } as never);
    vi.mocked(syncTodosToCalendar).mockRejectedValue(new CalendarNotConnectedError());

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // 옵저버가 없어 invalidate가 재조회를 일으키지 않는다 = "재조회해도 그대로"를 흉내
    queryClient.setQueryData(["calendarIntegration", "user-1"], { connected: true, status: "active" });
    const Wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    renderHook(() => useSyncTodosToCalendar(), { wrapper: Wrapper });

    await waitFor(() =>
      expect(vi.mocked(setDoc)).toHaveBeenCalledWith(
        expect.anything(),
        { connected: false, status: "active" },
        { merge: true },
      ),
    );
    consoleWarn.mockRestore();
  });

  // 어떤 경로로 해제되든(버튼, 타탭, 409) 이미 삭제된 구글 이벤트가 화면에 유령처럼
  // 남지 않도록 연동 해제 상태를 보면 이벤트 캐시를 지운다.
  it("연동 해제 상태를 보면 googleCalendarEvents 캐시를 지운다", async () => {
    const { useGetTodos } = await import("@/features/todo");
    const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
    vi.mocked(useGetTodos).mockReturnValue({ data: [] } as never);
    vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
      data: { connected: false, status: "active" },
    } as never);

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(["googleCalendarEvents", "a", "b"], [{ id: "g-1" }]);
    const Wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    renderHook(() => useSyncTodosToCalendar(), { wrapper: Wrapper });

    await waitFor(() =>
      expect(queryClient.getQueryData(["googleCalendarEvents", "a", "b"])).toBeUndefined(),
    );
  });

  // 연동 해제는 구글 이벤트를 지우고 Firestore googleEventId만 null로 만들 뿐
  // updatedAt은 안 바꾼다. 스냅샷이 그대로 남아 있으면 재연결 후 기존 Todo가
  // "변경 없음"으로 걸러져 영원히 다시 올라가지 않는다(사용자 보고: 재연결 후
  // 새 Todo만 동기화됨).
  describe("연동 해제 → 재연결", () => {
    it("해제 후 재연결하면 이전에 동기화됐던 기존 Todo를 다시 upsert한다", async () => {
      const { useGetTodos } = await import("@/features/todo");
      const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
      const { syncTodosToCalendar } = await import("../../api");

      const todo = baseTodo({});
      vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
        data: { connected: true, status: "active" },
      } as never);
      vi.mocked(useGetTodos).mockReturnValue({ data: [todo] } as never);
      vi.mocked(syncTodosToCalendar).mockResolvedValue([{ id: "todo-1", googleEventId: "event-1" }]);

      const { rerender } = renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });
      await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(1));

      // 연동 해제: 구글 이벤트 삭제됨, Firestore googleEventId null, updatedAt 그대로
      vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
        data: { connected: false, status: "active" },
      } as never);
      vi.mocked(useGetTodos).mockReturnValue({ data: [{ ...todo, googleEventId: null }] } as never);
      rerender();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(1);

      // 재연결
      vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
        data: { connected: true, status: "active" },
      } as never);
      rerender();

      await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(2));
      expect(vi.mocked(syncTodosToCalendar)).toHaveBeenLastCalledWith([
        expect.objectContaining({ id: "todo-1", action: "upsert" }),
      ]);
    });

    it("스냅샷의 updatedAt이 같아도 Firestore에 googleEventId가 없으면 다시 upsert한다 (다른 기기에서 해제한 경우)", async () => {
      const { useGetTodos } = await import("@/features/todo");
      const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
      const { syncTodosToCalendar } = await import("../../api");

      const todo = baseTodo({ googleEventId: null });
      // 이 기기의 localStorage 스냅샷은 여전히 "동기화 완료"라고 믿고 있다.
      localStorage.setItem(
        "calendarSyncSnapshot:user-1",
        JSON.stringify([["todo-1", { updatedAt: todo.updatedAt, googleEventId: "event-1" }]]),
      );
      vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
        data: { connected: true, status: "active" },
      } as never);
      vi.mocked(useGetTodos).mockReturnValue({ data: [todo] } as never);
      vi.mocked(syncTodosToCalendar).mockResolvedValue([{ id: "todo-1", googleEventId: "event-1" }]);

      renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });

      await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(1));
      // 스냅샷의 옛 id("event-1")는 지워진 이벤트의 tombstone을 가리킨다 — 그 id로
      // PATCH하면 구글이 200을 주면서도 cancelled 그대로라 영영 안 보인다. null을
      // 보내 Worker의 결정론적 POST→409→되살리기 경로를 타게 해야 한다.
      expect(vi.mocked(syncTodosToCalendar)).toHaveBeenLastCalledWith([
        expect.objectContaining({ id: "todo-1", action: "upsert", googleEventId: null }),
      ]);
    });

    // 진행 중인 동기화가 끝나면서 클로저에 잡힌 옛 스냅샷을 localStorage에 되돌려
    // 쓰면 해제 시점의 clear가 무효가 되고, 재연결(OAuth 전체 새로고침) 후
    // loadSnapshot이 stale id를 그대로 복원한다.
    it("동기화 진행 중에 해제되면, 끝난 동기화가 옛 스냅샷을 localStorage에 되돌려 쓰지 않는다", async () => {
      const { useGetTodos } = await import("@/features/todo");
      const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");
      const { syncTodosToCalendar } = await import("../../api");

      let resolveSync!: (v: { id: string; googleEventId: string }[]) => void;
      vi.mocked(syncTodosToCalendar).mockReturnValue(
        new Promise((resolve) => {
          resolveSync = resolve;
        }),
      );
      vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
        data: { connected: true, status: "active" },
      } as never);
      vi.mocked(useGetTodos).mockReturnValue({ data: [baseTodo({})] } as never);

      const { rerender } = renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });
      await waitFor(() => expect(vi.mocked(syncTodosToCalendar)).toHaveBeenCalledTimes(1));

      // 동기화가 아직 안 끝난 상태에서 연동 해제
      vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
        data: { connected: false, status: "active" },
      } as never);
      rerender();
      await waitFor(() => expect(localStorage.getItem("calendarSyncSnapshot:user-1")).toBeNull());

      resolveSync([{ id: "todo-1", googleEventId: "event-1" }]);
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(localStorage.getItem("calendarSyncSnapshot:user-1")).toBeNull();
    });

    it("연동 해제 상태를 보면 localStorage 스냅샷을 비운다", async () => {
      const { useGetTodos } = await import("@/features/todo");
      const { useCalendarIntegrationStatus } = await import("../useCalendarIntegration");

      localStorage.setItem(
        "calendarSyncSnapshot:user-1",
        JSON.stringify([["todo-1", { updatedAt: "2026-08-01T00:00:00.000Z", googleEventId: "event-1" }]]),
      );
      vi.mocked(useCalendarIntegrationStatus).mockReturnValue({
        data: { connected: false, status: "active" },
      } as never);
      vi.mocked(useGetTodos).mockReturnValue({ data: [] } as never);

      renderHook(() => useSyncTodosToCalendar(), { wrapper: createWrapper() });

      await waitFor(() => expect(localStorage.getItem("calendarSyncSnapshot:user-1")).toBeNull());
    });
  });
});
