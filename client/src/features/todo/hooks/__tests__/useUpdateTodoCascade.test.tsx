import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { getDoc, getDocsFromServer, writeBatch } from "firebase/firestore";
import { useUpdateTodo } from "../useUpdateTodo";
import type { Todo } from "../../types/todo.type";

// 훅(낙관적 캐시)과 API(저장)를 이어서 검증한다. 따로 mock하면, onMutate가 캐시의 하위를 먼저
// done으로 바꾼 뒤 API가 그 캐시에서 "미완료 하위"를 찾아 항상 0건이 되는 버그(85125f2)를 놓친다.
vi.mock("@/shared/lib/firebase", () => ({
  auth: { currentUser: { uid: "user-1" } },
  googleProvider: {},
}));
vi.mock("@/shared/lib/firestore", () => ({ db: {} }));
vi.mock("firebase/firestore", () => ({
  collection: vi.fn(() => ({})),
  addDoc: vi.fn(),
  getDocsFromServer: vi.fn(),
  getDoc: vi.fn(),
  doc: vi.fn((_db: unknown, _name: string, id: string) => ({ id })),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  query: vi.fn(() => ({})),
  where: vi.fn(() => ({})),
  writeBatch: vi.fn(),
}));

const makeTodo = (overrides: Partial<Todo>): Todo => ({
  id: "root",
  userId: "user-1",
  title: "할 일",
  status: "todo",
  priority: "medium",
  startAt: null,
  dueAt: null,
  doneAt: null,
  parentId: null,
  order: 0,
  recurrence: null,
  recurrenceId: null,
  createdAt: "2030-01-01T00:00:00.000Z",
  updatedAt: "2030-01-01T00:00:00.000Z",
  ...overrides,
});

describe("useUpdateTodo + editTodo 하위 완료 저장", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("상위를 완료하면 미완료 하위도 서버에 완료로 저장한다", async () => {
    const root = makeTodo({});
    const children = ["child-1", "child-2"].map((id) => makeTodo({ id, parentId: "root" }));
    vi.mocked(getDoc).mockResolvedValue({ exists: () => true, data: () => root } as never);
    vi.mocked(getDocsFromServer).mockResolvedValue({
      docs: children.map((child) => ({ id: child.id, data: () => child })),
    } as never);
    const update = vi.fn();
    vi.mocked(writeBatch).mockReturnValue({ update, commit: vi.fn().mockResolvedValue(undefined) } as never);

    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    queryClient.setQueryData(["todos"], [root, ...children]);
    const wrapper = ({ children: node }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{node}</QueryClientProvider>
    );
    const { result } = renderHook(() => useUpdateTodo(), { wrapper });

    await act(() => result.current.mutateAsync({ ...root, status: "done" }));

    const written = update.mock.calls.map(([ref, updates]) => [ref.id, updates.status]);
    expect(written).toEqual([
      ["root", "done"],
      ["child-1", "done"],
      ["child-2", "done"],
    ]);
  });

  it("화면에서만 완료된 형제는 세지 않고, 서버 기준으로 상위 상태를 저장한다", async () => {
    const root = makeTodo({});
    const [mine, sibling] = ["child-1", "child-2"].map((id) => makeTodo({ id, parentId: "root" }));
    vi.mocked(getDoc).mockResolvedValue({ exists: () => true, data: () => mine } as never);
    vi.mocked(getDocsFromServer).mockResolvedValue({
      docs: [mine, sibling].map((child) => ({ id: child.id, data: () => child })),
    } as never);
    const update = vi.fn();
    vi.mocked(writeBatch).mockReturnValue({ update, commit: vi.fn().mockResolvedValue(undefined) } as never);

    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    // child-2의 완료는 아직 저장되지 않았다(실패할 수도 있다).
    queryClient.setQueryData(["todos"], [root, mine, { ...sibling, status: "done" }]);
    const wrapper = ({ children: node }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{node}</QueryClientProvider>
    );
    const { result } = renderHook(() => useUpdateTodo(), { wrapper });
    await act(() => result.current.mutateAsync({ ...mine, status: "done" }));

    const written = update.mock.calls.map(([ref, updates]) => [ref.id, updates.status]);
    expect(written).toEqual([
      ["child-1", "done"],
      ["root", "doing"],
    ]);
  });

  it("함께 바뀐 상위의 상세도 바로 맞추고, 저장에 실패하면 되돌린다", async () => {
    const root = makeTodo({});
    const child = makeTodo({ id: "child-1", parentId: "root" });
    let fail!: (error: Error) => void;
    vi.mocked(getDoc).mockReturnValue(new Promise((_, reject) => (fail = reject)) as never);
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    queryClient.setQueryData(["todos"], [root, child]);
    queryClient.setQueryData(["todoDetail", "root"], root);
    const wrapper = ({ children: node }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{node}</QueryClientProvider>
    );
    const { result } = renderHook(() => useUpdateTodo({ statusOnly: true }), { wrapper });
    const detailStatus = () => queryClient.getQueryData<Todo>(["todoDetail", "root"])?.status;

    await act(async () => result.current.mutate({ ...child, status: "done" }));
    expect(detailStatus()).toBe("done");
    await act(async () => fail(new Error("permission-denied")));
    expect(detailStatus()).toBe("todo");
  });
});
