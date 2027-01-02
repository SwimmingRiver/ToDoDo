import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ToastProvider } from "@/shared/ui/toast/toastContext";
import { setupUser } from "@/test/setupUser";
import TodoForm from "../todoForm";
import type { Todo } from "../../../types";

vi.mock("@/shared/lib/firebase", () => ({
  auth: { currentUser: null },
  googleProvider: {},
}));

vi.mock("@/shared/lib/firestore", () => ({
  db: {},
}));

const { offerRemindersMock } = vi.hoisted(() => ({ offerRemindersMock: vi.fn() }));
vi.mock("@/features/reminders", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/reminders")>()),
  useReminderDefault: () => ({ data: 30 }),
  useReminderPrompt: () => ({ offerReminders: offerRemindersMock }),
}));

type MutateOptions<T> = { onSuccess?: (v?: T) => void; onError?: () => void };

/**
 * mutate가 매 테스트마다 다른 성공/실패 시나리오를 흉내내야 하므로, 각 mutate는
 * 호출 즉시 onSuccess를 부르는 기본 구현으로 두고(실패 케이스는 mockImplementationOnce로
 * 개별 오버라이드) 호출 자체는 spy로 검증한다.
 */
const mockTodo = vi.hoisted(() => ({
  useCreateTodo: { mutate: vi.fn() },
  useUpdateTodo: { mutate: vi.fn() },
  useCreateChildTodo: { mutate: vi.fn() },
  useCreateRecurringTodo: { mutate: vi.fn() },
  useEditRecurringSeries: { mutate: vi.fn(), isPending: false },
  useDeleteTodo: { mutate: vi.fn() },
  useGetTodos: { data: [] as Todo[] },
}));

vi.mock("../../../hooks", () => ({
  useCreateTodo: () => mockTodo.useCreateTodo,
  useUpdateTodo: () => mockTodo.useUpdateTodo,
  useCreateChildTodo: () => mockTodo.useCreateChildTodo,
  useCreateRecurringTodo: () => mockTodo.useCreateRecurringTodo,
  useEditRecurringSeries: () => mockTodo.useEditRecurringSeries,
  useDeleteTodo: () => mockTodo.useDeleteTodo,
  useGetTodos: () => mockTodo.useGetTodos,
}));

const makeTodo = (overrides: Partial<Todo> = {}): Todo => ({
  id: "todo-1",
  userId: "user-1",
  title: "기존 할 일",
  description: "",
  status: "todo",
  priority: "medium",
  startAt: null,
  dueAt: null,
  doneAt: null,
  parentId: null,
  order: 0,
  recurrence: null,
  recurrenceId: null,
  createdAt: "2026-06-14T00:00:00.000Z",
  updatedAt: "2026-06-14T00:00:00.000Z",
  ...overrides,
});

const renderForm = (props: Parameters<typeof TodoForm>[0] = {}) =>
  render(
    <ToastProvider>
      <TodoForm {...props} />
    </ToastProvider>,
  );

const asSuccess = <T,>(mutateFn: ReturnType<typeof vi.fn>) =>
  mutateFn.mockImplementation((_payload: T, options?: MutateOptions<T>) => {
    options?.onSuccess?.();
  });

const asError = <T,>(mutateFn: ReturnType<typeof vi.fn>) =>
  mutateFn.mockImplementationOnce((_payload: T, options?: MutateOptions<T>) => {
    options?.onError?.();
  });

beforeEach(() => {
  vi.clearAllMocks();
  offerRemindersMock.mockClear();
  mockTodo.useGetTodos.data = [];
  mockTodo.useEditRecurringSeries.isPending = false;

  asSuccess(mockTodo.useCreateTodo.mutate);
  asSuccess(mockTodo.useUpdateTodo.mutate);
  asSuccess(mockTodo.useCreateChildTodo.mutate);
  asSuccess(mockTodo.useCreateRecurringTodo.mutate);
  asSuccess(mockTodo.useEditRecurringSeries.mutate);
  asSuccess(mockTodo.useDeleteTodo.mutate);
});

describe("TodoForm 기본 렌더링과 유효성 검사", () => {
  it("제목 입력창이 표시된다", () => {
    renderForm();
    expect(screen.getByPlaceholderText("무엇을 해야 하나요?")).toBeInTheDocument();
  });

  it("제목 없이 제출하면 에러 메시지를 보여주고 생성 mutate는 호출되지 않는다", async () => {
    const user = setupUser();
    renderForm();

    await user.click(screen.getByPlaceholderText("무엇을 해야 하나요?"));
    fireEvent.submit(screen.getByPlaceholderText("무엇을 해야 하나요?").closest("form")!);

    expect(await screen.findByText("제목을 입력해주세요")).toBeInTheDocument();
    expect(mockTodo.useCreateTodo.mutate).not.toHaveBeenCalled();
  });

  it("더보기를 누르면 설명/우선순위/날짜 필드가 열리고 버튼 라벨이 '간단히'로 바뀐다", async () => {
    const user = setupUser();
    renderForm();

    await user.click(screen.getByText("더보기"));

    expect(screen.getByPlaceholderText("상세 설명을 입력하세요")).toBeInTheDocument();
    expect(screen.getByText("간단히")).toBeInTheDocument();
  });

  it("더보기를 누르지 않아도 시작일시·마감일시 입력이 접히는 영역 밖에 있다", () => {
    renderForm();

    const startAt = screen.getByLabelText("시작일시");
    const dueAt = screen.getByLabelText("마감일시");
    // 설명 textarea의 부모가 접히는 DetailContent다. 날짜 칸이 그 안에 있으면 접힌다.
    const detailContent = screen.getByPlaceholderText("상세 설명을 입력하세요").parentElement!;
    expect(detailContent.contains(startAt)).toBe(false);
    expect(detailContent.contains(dueAt)).toBe(false);
  });

  it("설명이 최대 길이를 넘으면 에러 메시지가 뜨고 더보기 섹션이 자동으로 열린다", async () => {
    renderForm();

    // 더보기 섹션을 열지 않은 채로 시작 — 에러 발생 시 자동으로 열리는지 확인한다.
    const titleInput = screen.getByPlaceholderText("무엇을 해야 하나요?");
    fireEvent.change(titleInput, { target: { value: "제목" } });

    const form = titleInput.closest("form")!;
    // 아직 열리지 않은 DetailSection 안의 textarea를 fireEvent로 직접 조작한다
    // (long text를 user.type으로 타이핑하면 느리다).
    const descInput = screen.getByPlaceholderText("상세 설명을 입력하세요");
    fireEvent.change(descInput, { target: { value: "a".repeat(2001) } });

    fireEvent.submit(form);

    expect(
      await screen.findByText("설명은 2000자 이내로 입력해주세요"),
    ).toBeInTheDocument();
  });
});

describe("TodoForm 신규 생성", () => {
  it("제목만 입력해 제출하면 useCreateTodo가 호출되고 완료 토스트와 onClose가 뒤따른다", async () => {
    const user = setupUser();
    const onClose = vi.fn();
    renderForm({ onClose });

    await user.type(screen.getByPlaceholderText("무엇을 해야 하나요?"), "새 할 일");
    fireEvent.submit(screen.getByPlaceholderText("무엇을 해야 하나요?").closest("form")!);

    // handleSubmit의 검증/제출은 마이크로태스크를 거치므로, 토스트가 뜨는 것을
    // 먼저 기다린 뒤에야 mutate 호출 여부를 동기적으로 확인할 수 있다.
    expect(await screen.findByText("추가 완료")).toBeInTheDocument();
    expect(mockTodo.useCreateTodo.mutate).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("initialStartDate를 주면 시작 날짜만 채우고 시작 시각 칸은 비워 둔다", () => {
    renderForm({ initialStartDate: "2026-12-06" });

    expect(screen.getByLabelText("시작 날짜")).toHaveValue("2026-12-06");
    expect(screen.getByLabelText("시작 시각")).toHaveValue("");
  });

  it("initialStartDate만 주고 제목만 넣어 저장하면 그날 0시가 시작일이고 마감은 비어 있다", async () => {
    const user = setupUser();
    renderForm({ initialStartDate: "2026-12-06" });

    await user.type(screen.getByPlaceholderText("무엇을 해야 하나요?"), "새 할 일");
    fireEvent.submit(screen.getByPlaceholderText("무엇을 해야 하나요?").closest("form")!);

    expect(await screen.findByText("추가 완료")).toBeInTheDocument();
    const payload = mockTodo.useCreateTodo.mutate.mock.calls[0][0];
    expect(payload.startAt).toBe(new Date(2026, 11, 6, 0, 0).toISOString());
    expect(payload.dueAt).toBeNull();
  });

  it("시작 시각을 비운 채 반복을 켜면 시각 칸 아래에 안내하고 저장을 막는다", async () => {
    const user = setupUser();
    renderForm({ initialStartDate: "2026-12-06" });

    await user.type(screen.getByPlaceholderText("무엇을 해야 하나요?"), "반복 할 일");
    await user.click(screen.getByText("더보기"));
    await user.click(screen.getByLabelText("이 할 일을 반복해요"));
    expect(screen.getByText("반복하려면 시작 시각을 정해 주세요")).toBeInTheDocument();

    fireEvent.submit(screen.getByPlaceholderText("무엇을 해야 하나요?").closest("form")!);

    expect(await screen.findByText("반복할 시각을 정해 주세요")).toBeInTheDocument();
    expect(mockTodo.useCreateTodo.mutate).not.toHaveBeenCalled();
    expect(mockTodo.useCreateRecurringTodo.mutate).not.toHaveBeenCalled();
  });

  it("시작 시각으로 00:00을 직접 고르면 반복 저장이 통과한다", async () => {
    const user = setupUser();
    renderForm({ initialStartDate: "2026-12-06" });

    await user.type(screen.getByPlaceholderText("무엇을 해야 하나요?"), "반복 할 일");
    await user.click(screen.getByText("더보기"));
    await user.click(screen.getByLabelText("이 할 일을 반복해요"));
    fireEvent.change(screen.getByLabelText("시작 시각"), { target: { value: "00:00" } });
    expect(screen.queryByText("반복하려면 시작 시각을 정해 주세요")).not.toBeInTheDocument();
    fireEvent.submit(screen.getByPlaceholderText("무엇을 해야 하나요?").closest("form")!);

    await waitFor(() => expect(mockTodo.useCreateRecurringTodo.mutate).toHaveBeenCalledTimes(1));
  });

  it("시작 시각을 고르면 그 시각이 시작일시로 저장된다", async () => {
    const user = setupUser();
    renderForm({ initialStartDate: "2026-12-06" });

    await user.type(screen.getByPlaceholderText("무엇을 해야 하나요?"), "새 할 일");
    fireEvent.change(screen.getByLabelText("시작 시각"), { target: { value: "09:30" } });
    fireEvent.submit(screen.getByPlaceholderText("무엇을 해야 하나요?").closest("form")!);

    expect(await screen.findByText("추가 완료")).toBeInTheDocument();
    const payload = mockTodo.useCreateTodo.mutate.mock.calls[0][0];
    expect(payload.startAt).toBe(new Date(2026, 11, 6, 9, 30).toISOString());
  });

  it("시작 날짜를 지우면 시작일 없이 저장된다", async () => {
    const user = setupUser();
    renderForm({ initialStartDate: "2026-12-06" });

    await user.type(screen.getByPlaceholderText("무엇을 해야 하나요?"), "새 할 일");
    fireEvent.change(screen.getByLabelText("시작 날짜"), { target: { value: "" } });
    fireEvent.submit(screen.getByPlaceholderText("무엇을 해야 하나요?").closest("form")!);

    expect(await screen.findByText("추가 완료")).toBeInTheDocument();
    expect(mockTodo.useCreateTodo.mutate.mock.calls[0][0].startAt).toBeNull();
  });

  it("생성이 실패하면 실패 토스트를 보여주고 onClose는 호출하지 않는다", async () => {
    asError(mockTodo.useCreateTodo.mutate);
    const user = setupUser();
    const onClose = vi.fn();
    renderForm({ onClose });

    await user.type(screen.getByPlaceholderText("무엇을 해야 하나요?"), "새 할 일");
    fireEvent.submit(screen.getByPlaceholderText("무엇을 해야 하나요?").closest("form")!);

    expect(await screen.findByText("추가 실패")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("parentId가 있으면 반복 섹션을 렌더링하지 않고 하위 할 일 생성 mutate를 호출한다", async () => {
    const user = setupUser();
    renderForm({ parentId: "parent-1" });

    await user.click(screen.getByText("더보기"));
    expect(screen.queryByText("이 할 일을 반복해요")).not.toBeInTheDocument();

    await user.type(screen.getByPlaceholderText("무엇을 해야 하나요?"), "하위 할 일");
    fireEvent.submit(screen.getByPlaceholderText("무엇을 해야 하나요?").closest("form")!);

    expect(await screen.findByText("추가 완료")).toBeInTheDocument();
    expect(mockTodo.useCreateChildTodo.mutate).toHaveBeenCalledTimes(1);
    const [payload] = mockTodo.useCreateChildTodo.mutate.mock.calls[0];
    expect(payload.parentId).toBe("parent-1");
    expect(payload.todo.title).toBe("하위 할 일");
  });
});

describe("TodoForm 기존 할 일 수정", () => {
  it("반복이 아닌 할 일은 확인 모달 없이 바로 useUpdateTodo를 호출한다", async () => {
    const onClose = vi.fn();
    renderForm({ todo: makeTodo(), onClose });

    fireEvent.submit(screen.getByDisplayValue("기존 할 일").closest("form")!);

    expect(await screen.findByText("수정 완료")).toBeInTheDocument();
    expect(mockTodo.useUpdateTodo.mutate).toHaveBeenCalledTimes(1);
    expect(mockTodo.useEditRecurringSeries.mutate).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("반복 시리즈였던 할 일을 수정하면 먼저 확인 모달을 띄우고, '이후 일정에 적용'을 눌러야 실제로 반영된다", async () => {
    const user = setupUser();
    const recurringTodo = makeTodo({
      recurrence: { type: "daily", endType: "indefinite" },
    });
    renderForm({ todo: recurringTodo });

    fireEvent.submit(screen.getByDisplayValue("기존 할 일").closest("form")!);

    // 모달이 뜨기 전까지는 아직 실제 수정 mutate가 호출되지 않는다.
    expect(mockTodo.useEditRecurringSeries.mutate).not.toHaveBeenCalled();
    expect(await screen.findByText("반복 일정 수정")).toBeInTheDocument();
    // 시리즈 수정은 이 회차와 이후 회차에만 적용된다(core editRecurringSeries 계약과 같은 안내).
    expect(
      screen.getByText("이 변경은 이 일정과 이후 일정에 적용돼요.", { exact: false }),
    ).toHaveTextContent("이전 일정과 이미 완료됐거나 진행 중인 회차는 그대로 둬요.");

    await user.click(screen.getByText("이후 일정에 적용"));

    expect(mockTodo.useEditRecurringSeries.mutate).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("수정 완료")).toBeInTheDocument();
  });

  it("하위 할 일이 있는 프로젝트를 수정할 때는 반복 체크박스가 비활성화되고 안내 문구가 뜬다", async () => {
    const user = setupUser();
    const parent = makeTodo({ id: "parent-1", startAt: "2026-06-01T00:00:00.000Z" });
    mockTodo.useGetTodos.data = [
      parent,
      makeTodo({ id: "child-1", parentId: "parent-1" }),
    ];
    renderForm({ todo: parent });

    await user.click(screen.getByText("더보기"));

    const checkbox = screen.getByLabelText("이 할 일을 반복해요");
    expect(checkbox).toBeDisabled();
    expect(
      screen.getByText("하위 할 일이 있는 항목은 반복을 설정할 수 없어요"),
    ).toBeInTheDocument();
  });

  it("시작일시가 없으면 반복 체크박스가 비활성화되고 안내 문구가 뜬다", async () => {
    const user = setupUser();
    renderForm({ todo: makeTodo({ startAt: null }) });

    await user.click(screen.getByText("더보기"));

    const checkbox = screen.getByLabelText("이 할 일을 반복해요");
    expect(checkbox).toBeDisabled();
    expect(
      screen.getByText("반복은 시작일시를 입력해야 설정할 수 있어요"),
    ).toBeInTheDocument();
  });

  it("반복이 없던 할 일에 새로 반복을 설정해 저장하면 반복 생성 후 기존 문서를 삭제한다", async () => {
    const user = setupUser();
    const onClose = vi.fn();
    renderForm({
      todo: makeTodo({ startAt: "2026-06-01T09:00:00.000Z" }),
      onClose,
    });

    await user.click(screen.getByText("더보기"));
    await user.click(screen.getByLabelText("이 할 일을 반복해요"));

    fireEvent.submit(screen.getByDisplayValue("기존 할 일").closest("form")!);

    expect(await screen.findByText("반복 설정 완료")).toBeInTheDocument();
    expect(mockTodo.useCreateRecurringTodo.mutate).toHaveBeenCalledTimes(1);
    expect(mockTodo.useDeleteTodo.mutate).toHaveBeenCalledWith(
      "todo-1",
      expect.any(Object),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("TodoForm 반복 유효성 검사", () => {
  it("매주 반복인데 요일을 하나도 선택하지 않으면 제출이 막히고 입력 확인 토스트가 뜬다", async () => {
    const user = setupUser();
    renderForm({ todo: makeTodo({ startAt: "2026-06-01T09:00:00.000Z" }) });

    await user.click(screen.getByText("더보기"));
    await user.click(screen.getByLabelText("이 할 일을 반복해요"));
    await user.click(screen.getByRole("tab", { name: "매주" }));

    fireEvent.submit(screen.getByDisplayValue("기존 할 일").closest("form")!);

    expect(await screen.findByText("입력 확인")).toBeInTheDocument();
    expect(mockTodo.useUpdateTodo.mutate).not.toHaveBeenCalled();
    expect(mockTodo.useCreateRecurringTodo.mutate).not.toHaveBeenCalled();
  });
});

describe("TodoForm 날짜 유효성 검사", () => {
  it("반복 설정 없이도 시작일시가 마감일시보다 늦으면 제출이 막히고 입력 확인 토스트가 뜬다", async () => {
    renderForm({
      todo: makeTodo({
        startAt: "2026-06-10T18:00:00.000Z",
        dueAt: "2026-06-10T09:00:00.000Z",
      }),
    });

    fireEvent.submit(screen.getByDisplayValue("기존 할 일").closest("form")!);

    expect(await screen.findByText("입력 확인")).toBeInTheDocument();
    expect(
      await screen.findByText("시작일시는 마감일시보다 늦을 수 없어요"),
    ).toBeInTheDocument();
    expect(mockTodo.useUpdateTodo.mutate).not.toHaveBeenCalled();
  });
});

describe("마감 알림 선택", () => {
  it("마감이 없으면 비활성, 기본 라벨에 현재 기본값을 보여준다", async () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    const select = screen.getByLabelText("알림") as HTMLSelectElement;
    expect(select).toBeDisabled();
    expect(select).toHaveAccessibleDescription("마감일시를 정하면 알림을 고를 수 있어요");
    expect(screen.getByRole("option", { name: "기본값 (30분 전)" })).toBeInTheDocument();
  });

  it("새 할 일에 1시간 전을 고르면 reminderOffsetMinutes: 60으로 생성하고 reminder 키는 저장하지 않는다", async () => {
    asSuccess(mockTodo.useCreateTodo.mutate);
    const user = setupUser();
    renderForm();
    await user.type(screen.getByPlaceholderText("무엇을 해야 하나요?"), "보고서");
    await user.click(screen.getByRole("button", { name: "더보기" }));
    fireEvent.change(document.querySelector('input[name="dueAt"]')!, { target: { value: "2026-10-01T18:00" } });
    await user.selectOptions(screen.getByLabelText("알림"), "60");
    fireEvent.submit(document.getElementById("todo-form")!);

    await vi.waitFor(() => expect(mockTodo.useCreateTodo.mutate).toHaveBeenCalled());
    const payload = mockTodo.useCreateTodo.mutate.mock.calls[0][0];
    expect(payload.reminderOffsetMinutes).toBe(60);
    expect(payload).not.toHaveProperty("reminder");
  });

  it("기본값을 고르면 null로 저장한다(기존 재지정 해제)", async () => {
    asSuccess(mockTodo.useUpdateTodo.mutate);
    renderForm({ todo: makeTodo({ dueAt: "2026-10-01T09:00:00.000Z", reminderOffsetMinutes: 10 }) });
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    expect((screen.getByLabelText("알림") as HTMLSelectElement).value).toBe("10");
    fireEvent.change(screen.getByLabelText("알림"), { target: { value: "default" } });
    fireEvent.submit(document.getElementById("todo-form")!);

    await vi.waitFor(() => expect(mockTodo.useUpdateTodo.mutate).toHaveBeenCalled());
    const payload = mockTodo.useUpdateTodo.mutate.mock.calls[0][0];
    expect(payload.reminderOffsetMinutes).toBeNull();
    expect(payload).not.toHaveProperty("reminder");
  });

  it("마감일을 지우면 reminderOffsetMinutes도 기본값(null)으로 저장한다(재지정 잔존 방지)", async () => {
    asSuccess(mockTodo.useUpdateTodo.mutate);
    renderForm({
      todo: makeTodo({ dueAt: "2026-10-01T09:00:00.000Z", reminderOffsetMinutes: 60 }),
    });
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    fireEvent.change(document.querySelector('input[name="dueAt"]')!, { target: { value: "" } });
    fireEvent.submit(document.getElementById("todo-form")!);

    await vi.waitFor(() => expect(mockTodo.useUpdateTodo.mutate).toHaveBeenCalled());
    const payload = mockTodo.useUpdateTodo.mutate.mock.calls[0][0];
    expect(payload.dueAt).toBeNull();
    expect(payload.reminderOffsetMinutes).toBeNull();
  });

  it("하위 할 일·반복 생성 경로도 값을 넘긴다", async () => {
    asSuccess(mockTodo.useCreateChildTodo.mutate);
    const user = setupUser();
    renderForm({ parentId: "p1" });
    await user.type(screen.getByPlaceholderText("무엇을 해야 하나요?"), "하위");
    await user.click(screen.getByRole("button", { name: "더보기" }));
    fireEvent.change(document.querySelector('input[name="dueAt"]')!, { target: { value: "2026-10-01T18:00" } });
    await user.selectOptions(screen.getByLabelText("알림"), "off");
    fireEvent.submit(document.getElementById("todo-form")!);

    await vi.waitFor(() => expect(mockTodo.useCreateChildTodo.mutate).toHaveBeenCalled());
    expect(mockTodo.useCreateChildTodo.mutate.mock.calls[0][0].todo.reminderOffsetMinutes).toBe("off");
  });
});

describe("마감 알림 직접 입력", () => {
  const openWithDue = async () => {
    const user = setupUser();
    renderForm();
    await user.type(screen.getByPlaceholderText("무엇을 해야 하나요?"), "보고서");
    await user.click(screen.getByRole("button", { name: "더보기" }));
    fireEvent.change(document.querySelector('input[name="dueAt"]')!, { target: { value: "2026-10-01T18:00" } });
    return user;
  };

  it("직접 입력에 2시간을 넣으면 reminderOffsetMinutes: 120으로 생성한다", async () => {
    asSuccess(mockTodo.useCreateTodo.mutate);
    const user = await openWithDue();
    await user.selectOptions(screen.getByLabelText("알림"), "custom");
    await user.type(screen.getByLabelText("알림 시점 숫자"), "2");
    await user.selectOptions(screen.getByLabelText("알림 시점 단위"), "hour");
    fireEvent.submit(document.getElementById("todo-form")!);

    await vi.waitFor(() => expect(mockTodo.useCreateTodo.mutate).toHaveBeenCalled());
    const payload = mockTodo.useCreateTodo.mutate.mock.calls[0][0];
    expect(payload.reminderOffsetMinutes).toBe(120);
    expect(payload).not.toHaveProperty("reminderAmount");
    expect(payload).not.toHaveProperty("reminderUnit");
  });

  it("직접 입력 칸은 숫자 외 글자를 받지 않고 플레이스홀더가 없다", async () => {
    const user = await openWithDue();
    await user.selectOptions(screen.getByLabelText("알림"), "custom");
    const input = screen.getByLabelText("알림 시점 숫자") as HTMLInputElement;
    expect(input).not.toHaveAttribute("placeholder");
    await user.type(input, "1a.2-e");
    expect(input.value).toBe("12");
  });

  it("남은 시간보다 긴 직접 입력이면 알림이 가지 않는다고 안내한다", () => {
    const now = Date.now();
    renderForm({ todo: makeTodo({ dueAt: new Date(now + 2 * 24 * 60 * 60_000).toISOString(), reminderOffsetMinutes: 4320 }) });
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    expect(screen.getByText("마감까지 남은 시간보다 길어서 이 알림은 가지 않아요")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("알림 시점 숫자"), { target: { value: "1" } });
    expect(screen.queryByText("마감까지 남은 시간보다 길어서 이 알림은 가지 않아요")).toBeNull();
  });

  it("직접 입력을 비운 채 저장하면 오류를 띄우고 저장하지 않는다", async () => {
    const user = await openWithDue();
    await user.selectOptions(screen.getByLabelText("알림"), "custom");
    fireEvent.submit(document.getElementById("todo-form")!);

    expect(await screen.findByText("알림 시점은 1분 전부터 7일 전 사이로 입력해 주세요")).toBeInTheDocument();
    expect(mockTodo.useCreateTodo.mutate).not.toHaveBeenCalled();
  });

  it("저장된 2880은 직접 입력 2 / 일로 열린다", () => {
    renderForm({ todo: makeTodo({ dueAt: "2026-10-01T09:00:00.000Z", reminderOffsetMinutes: 2880 }) });
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    expect((screen.getByLabelText("알림") as HTMLSelectElement).value).toBe("custom");
    expect((screen.getByLabelText("알림 시점 숫자") as HTMLInputElement).value).toBe("2");
    expect((screen.getByLabelText("알림 시점 단위") as HTMLSelectElement).value).toBe("day");
  });

  it("직접 입력 값이 있는 할 일을 그대로 저장하면 값을 유지한다", async () => {
    asSuccess(mockTodo.useUpdateTodo.mutate);
    renderForm({ todo: makeTodo({ dueAt: "2026-10-01T09:00:00.000Z", reminderOffsetMinutes: 120 }) });
    fireEvent.submit(document.getElementById("todo-form")!);

    await vi.waitFor(() => expect(mockTodo.useUpdateTodo.mutate).toHaveBeenCalled());
    expect(mockTodo.useUpdateTodo.mutate.mock.calls[0][0].reminderOffsetMinutes).toBe(120);
  });

  it("직접 입력을 비운 채 마감일을 지우면 오류 없이 null로 저장한다", async () => {
    asSuccess(mockTodo.useUpdateTodo.mutate);
    renderForm({ todo: makeTodo({ dueAt: "2026-10-01T09:00:00.000Z", reminderOffsetMinutes: 120 }) });
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    fireEvent.change(screen.getByLabelText("알림 시점 숫자"), { target: { value: "" } });
    fireEvent.change(document.querySelector('input[name="dueAt"]')!, { target: { value: "" } });
    fireEvent.submit(document.getElementById("todo-form")!);

    await vi.waitFor(() => expect(mockTodo.useUpdateTodo.mutate).toHaveBeenCalled());
    expect(mockTodo.useUpdateTodo.mutate.mock.calls[0][0].reminderOffsetMinutes).toBeNull();
  });

  it("직접 입력 후 프리셋으로 바꾸면 그 프리셋으로 저장한다", async () => {
    asSuccess(mockTodo.useCreateTodo.mutate);
    const user = await openWithDue();
    await user.selectOptions(screen.getByLabelText("알림"), "custom");
    await user.type(screen.getByLabelText("알림 시점 숫자"), "5");
    await user.selectOptions(screen.getByLabelText("알림"), "60");
    fireEvent.submit(document.getElementById("todo-form")!);

    await vi.waitFor(() => expect(mockTodo.useCreateTodo.mutate).toHaveBeenCalled());
    expect(mockTodo.useCreateTodo.mutate.mock.calls[0][0].reminderOffsetMinutes).toBe(60);
  });
});

describe("알림 안내창 트리거", () => {
  it("마감이 있는 할 일을 저장하면 offerReminders를 부른다", async () => {
    asSuccess(mockTodo.useCreateTodo.mutate);
    const user = setupUser();
    renderForm();
    await user.type(screen.getByPlaceholderText("무엇을 해야 하나요?"), "보고서");
    await user.click(screen.getByRole("button", { name: "더보기" }));
    fireEvent.change(document.querySelector('input[name="dueAt"]')!, { target: { value: "2026-10-01T18:00" } });
    fireEvent.submit(document.getElementById("todo-form")!);
    await vi.waitFor(() => expect(offerRemindersMock).toHaveBeenCalledTimes(1));
  });

  it("마감이 없으면 부르지 않는다", async () => {
    asSuccess(mockTodo.useCreateTodo.mutate);
    const user = setupUser();
    renderForm();
    await user.type(screen.getByPlaceholderText("무엇을 해야 하나요?"), "보고서");
    fireEvent.submit(document.getElementById("todo-form")!);
    await vi.waitFor(() => expect(mockTodo.useCreateTodo.mutate).toHaveBeenCalled());
    expect(offerRemindersMock).not.toHaveBeenCalled();
  });
});

describe("반복 회차 수정 시 시리즈 종료 조건", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 6, 10, 8, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** 실제 회차처럼 startAt=dueAt=그 회차일(로컬 09:00)을 UTC Z 문자열로 둔다. */
  const occurrenceIso = (offsetDays: number) => {
    const now = new Date();
    return new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + offsetDays,
      9,
      0,
      0,
    ).toISOString();
  };

  it("무기한 시리즈의 회차 제목만 바꿔 저장하면 시리즈 수정 payload의 종료 조건이 무기한으로 유지된다", async () => {
    const user = setupUser();
    renderForm({
      todo: makeTodo({
        startAt: occurrenceIso(1),
        dueAt: occurrenceIso(1),
        recurrence: { type: "daily", endType: "indefinite", endDate: null },
        recurrenceId: "series-1",
      }),
    });

    const title = screen.getByDisplayValue("기존 할 일");
    await user.clear(title);
    await user.type(title, "바뀐 제목");
    fireEvent.submit(title.closest("form")!);

    await user.click(await screen.findByText("이후 일정에 적용"));

    expect(mockTodo.useEditRecurringSeries.mutate).toHaveBeenCalledTimes(1);
    const payload = mockTodo.useEditRecurringSeries.mutate.mock.calls[0][0] as Todo;
    expect(payload.title).toBe("바뀐 제목");
    expect(payload.recurrence).toEqual({ type: "daily", endType: "indefinite", endDate: null });
  });

  it("기한 있는 시리즈는 회차 날짜가 아니라 기존 종료일을 유지한다", async () => {
    const user = setupUser();
    renderForm({
      todo: makeTodo({
        startAt: occurrenceIso(1),
        dueAt: occurrenceIso(1),
        recurrence: { type: "weekly", weekdays: [1, 3], endType: "untilDate", endDate: "2026-12-31" },
        recurrenceId: "series-1",
      }),
    });

    fireEvent.submit(screen.getByDisplayValue("기존 할 일").closest("form")!);
    await user.click(await screen.findByText("이후 일정에 적용"));

    const payload = mockTodo.useEditRecurringSeries.mutate.mock.calls[0][0] as Todo;
    expect(payload.recurrence).toEqual({
      type: "weekly",
      weekdays: [1, 3],
      endType: "untilDate",
      endDate: "2026-12-31",
    });
  });

  it("수정 모드의 반복 범위 안내는 회차 dueAt이 아니라 기존 종료일을 보여준다", async () => {
    const user = setupUser();
    renderForm({
      todo: makeTodo({
        startAt: occurrenceIso(1),
        dueAt: occurrenceIso(1),
        recurrence: { type: "daily", endType: "untilDate", endDate: "2026-12-31" },
        recurrenceId: "series-1",
      }),
    });

    await user.click(screen.getByText("더보기"));

    expect(screen.getByText("2026-12-31까지 반복돼요")).toBeInTheDocument();
  });

  it("비반복 할 일을 반복으로 전환하면 dueAt이 있어도 무기한으로 시작한다 (종료는 폼 값에서 온다)", async () => {
    const user = setupUser();
    const dueAt = occurrenceIso(5);
    renderForm({ todo: makeTodo({ startAt: occurrenceIso(1), dueAt }) });

    await user.click(screen.getByText("더보기"));
    await user.click(screen.getByLabelText("이 할 일을 반복해요"));
    fireEvent.submit(screen.getByDisplayValue("기존 할 일").closest("form")!);

    expect(await screen.findByText("반복 설정 완료")).toBeInTheDocument();
    const payload = mockTodo.useCreateRecurringTodo.mutate.mock.calls[0][0] as Todo;
    expect(payload.recurrence).toEqual({
      type: "daily",
      endType: "indefinite",
      endDate: null,
    });
  });
});

describe("반복 종료 컨트롤과 만료일시 숨김", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 6, 10, 8, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const dueAtInput = () => document.querySelector('input[name="dueAt"]');

  const openNewWithDates = async (user: ReturnType<typeof setupUser>, due = "2026-07-05T09:00") => {
    renderForm();
    await user.type(screen.getByPlaceholderText("무엇을 해야 하나요?"), "반복 할 일");
    await user.click(screen.getByRole("button", { name: "더보기" }));
    fireEvent.change(document.querySelector('input[name="startAt"]')!, {
      target: { value: "2026-07-10T09:00" },
    });
    fireEvent.change(dueAtInput()!, { target: { value: due } });
  };

  it("새 반복을 켜면 만료일시 입력이 사라지고, 끄면 원래 값으로 다시 보인다", async () => {
    const user = setupUser();
    await openNewWithDates(user, "2026-07-20T18:00");
    expect((dueAtInput() as HTMLInputElement).value).toBe("2026-07-20T18:00");

    await user.click(screen.getByLabelText("이 할 일을 반복해요"));
    expect(dueAtInput()).toBeNull();
    expect(screen.queryByText("마감일시")).not.toBeInTheDocument();

    await user.click(screen.getByLabelText("이 할 일을 반복해요"));
    expect((dueAtInput() as HTMLInputElement).value).toBe("2026-07-20T18:00");
  });

  it("만료일시가 시작일시보다 앞서도 반복을 켜고 저장하면 무기한 반복으로 생성되고 날짜 오류 토스트는 없다", async () => {
    const user = setupUser();
    await openNewWithDates(user, "2026-07-05T09:00");
    await user.click(screen.getByLabelText("이 할 일을 반복해요"));
    fireEvent.submit(document.getElementById("todo-form")!);

    await vi.waitFor(() => expect(mockTodo.useCreateRecurringTodo.mutate).toHaveBeenCalled());
    const payload = mockTodo.useCreateRecurringTodo.mutate.mock.calls[0][0] as Todo;
    expect(payload.recurrence).toEqual({ type: "daily", endType: "indefinite", endDate: null });
    expect(screen.queryByText("시작일시는 마감일시보다 늦을 수 없어요")).not.toBeInTheDocument();
  });

  it("반복이 켜져 있으면 마감일시 없이도 마감 알림이 활성화되고 고른 값이 저장된다", async () => {
    const user = setupUser();
    await openNewWithDates(user, "");
    const select = screen.getByLabelText("알림");
    expect(select).toBeDisabled();
    expect(screen.queryByText("매 회차 시작 시각을 기준으로 알려요")).not.toBeInTheDocument();

    await user.click(screen.getByLabelText("이 할 일을 반복해요"));
    expect(select).not.toBeDisabled();
    expect(screen.queryByText("마감일시를 정하면 알림을 고를 수 있어요")).not.toBeInTheDocument();
    // 마감일시 칸이 사라지므로 알림 기준을 알린다.
    expect(select).toHaveAccessibleDescription("매 회차 시작 시각을 기준으로 알려요");
    await user.selectOptions(select, "60");
    fireEvent.submit(document.getElementById("todo-form")!);

    await vi.waitFor(() => expect(mockTodo.useCreateRecurringTodo.mutate).toHaveBeenCalled());
    const payload = mockTodo.useCreateRecurringTodo.mutate.mock.calls[0][0] as Todo;
    expect(payload.reminderOffsetMinutes).toBe(60);
  });

  it("반복 시작 시 알림 권한 안내를 시작일시 기준으로 띄운다", async () => {
    const user = setupUser();
    await openNewWithDates(user, "");
    await user.click(screen.getByLabelText("이 할 일을 반복해요"));
    fireEvent.submit(document.getElementById("todo-form")!);
    await vi.waitFor(() => expect(offerRemindersMock).toHaveBeenCalled());
  });

  describe("기존 시리즈 수정", () => {
    const series = (rule: Todo["recurrence"]) =>
      makeTodo({
        startAt: new Date(2026, 6, 11, 9, 0, 0).toISOString(),
        dueAt: new Date(2026, 6, 11, 9, 0, 0).toISOString(),
        recurrence: rule,
        recurrenceId: "series-1",
      });

    it("날짜 지정과 기존 종료일이 선택돼 있고, 제목만 바꿔 저장해도 종료일이 유지되며 만료일시는 보인다", async () => {
      const user = setupUser();
      renderForm({ todo: series({ type: "daily", endType: "untilDate", endDate: "2026-12-31" }) });
      await user.click(screen.getByText("더보기"));

      expect(screen.getByRole("tab", { name: "날짜 지정" })).toHaveAttribute("aria-selected", "true");
      expect((screen.getByLabelText("반복 종료일") as HTMLInputElement).value).toBe("2026-12-31");
      expect(dueAtInput()).not.toBeNull();

      const title = screen.getByDisplayValue("기존 할 일");
      await user.clear(title);
      await user.type(title, "바뀐 제목");
      fireEvent.submit(title.closest("form")!);
      await user.click(await screen.findByText("이후 일정에 적용"));

      const payload = mockTodo.useEditRecurringSeries.mutate.mock.calls[0][0] as Todo;
      expect(payload.recurrence).toMatchObject({ endType: "untilDate", endDate: "2026-12-31" });
    });

    it("종료일을 바꾸면 payload에 반영된다", async () => {
      const user = setupUser();
      renderForm({ todo: series({ type: "daily", endType: "untilDate", endDate: "2026-12-31" }) });
      await user.click(screen.getByText("더보기"));
      fireEvent.change(screen.getByLabelText("반복 종료일"), { target: { value: "2027-01-31" } });
      fireEvent.submit(screen.getByDisplayValue("기존 할 일").closest("form")!);
      await user.click(await screen.findByText("이후 일정에 적용"));

      const payload = mockTodo.useEditRecurringSeries.mutate.mock.calls[0][0] as Todo;
      expect(payload.recurrence).toMatchObject({ endType: "untilDate", endDate: "2027-01-31" });
    });

    it("endDate가 ISO 형식인 옛 시리즈는 날짜 지정 + 빈 날짜로 열리고 저장이 막힌다", async () => {
      const user = setupUser();
      renderForm({
        todo: series({
          type: "daily",
          endType: "untilDate",
          endDate: "2026-12-31T00:00:00.000Z",
        } as Todo["recurrence"]),
      });
      await user.click(screen.getByText("더보기"));

      expect(screen.getByRole("tab", { name: "날짜 지정" })).toHaveAttribute("aria-selected", "true");
      expect((screen.getByLabelText("반복 종료일") as HTMLInputElement).value).toBe("");

      fireEvent.submit(screen.getByDisplayValue("기존 할 일").closest("form")!);
      expect(await screen.findByText("종료일을 선택해주세요", { selector: "div,p,span" })).toBeInTheDocument();
      expect(screen.queryByText("이후 일정에 적용")).not.toBeInTheDocument();
      expect(mockTodo.useEditRecurringSeries.mutate).not.toHaveBeenCalled();
    });
  });
});

describe("창을 연 뒤 상태가 바뀐 할 일", () => {
  it("완료를 실행 취소한 뒤 저장해도 옛 완료 상태로 되돌리지 않는다", async () => {
    const opened = makeTodo({ status: "done", doneAt: "2026-06-14T01:00:00.000Z" });
    mockTodo.useGetTodos.data = [{ ...opened, status: "todo", doneAt: null }];
    renderForm({ todo: opened });

    fireEvent.submit(document.getElementById("todo-form")!);

    await waitFor(() => expect(mockTodo.useUpdateTodo.mutate).toHaveBeenCalled());
    expect(mockTodo.useUpdateTodo.mutate.mock.calls[0][0]).toMatchObject({ status: "todo", doneAt: null });
  });
});
