import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "@/shared/ui/toast/toastContext";
import { setupUser } from "@/test/setupUser";
import ChildTodoCard from "../childTodoCard";
import type { Todo } from "../../types";

vi.mock("@/shared/lib/firebase", () => ({
  auth: { currentUser: null },
  googleProvider: {},
}));

vi.mock("@/shared/lib/firestore", () => ({
  db: {},
}));

const navigateSpy = vi.hoisted(() => vi.fn());
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => navigateSpy };
});

type MutateOptions = { onSuccess?: () => void; onError?: () => void };

const deleteMutate = vi.fn();
const updateMutate = vi.fn();

// childTodoCard는 리스트 행처럼 반복 렌더링되는 컴포넌트라, 실제로 쓰는 mutation만
// useDeleteTodo/useUpdateTodo로 독립적으로 호출한다 — 행 개수만큼 불필요한 mutation·쿼리
// 옵저버가 생기는 걸 막기 위함이다(CLAUDE.md 컨벤션).
vi.mock("../../hooks", () => ({
  useDeleteTodo: () => ({ mutate: deleteMutate }),
  useUpdateTodo: () => ({ mutate: updateMutate }),
}));

const makeTodo = (overrides: Partial<Todo> = {}): Todo => ({
  id: "child-1",
  userId: "user-1",
  title: "하위 할 일",
  status: "todo",
  priority: "medium",
  startAt: null,
  dueAt: null,
  doneAt: null,
  parentId: "parent-1",
  order: 0,
  recurrence: null,
  recurrenceId: null,
  createdAt: "2026-06-14T00:00:00.000Z",
  updatedAt: "2026-06-14T00:00:00.000Z",
  ...overrides,
});

const renderCard = (todo: Todo, onEdit = vi.fn()) =>
  render(
    <ToastProvider>
      <MemoryRouter>
        <ChildTodoCard todo={todo} onEdit={onEdit} />
      </MemoryRouter>
    </ToastProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  deleteMutate.mockImplementation((_id: string, options?: MutateOptions) => {
    options?.onSuccess?.();
  });
  updateMutate.mockImplementation(
    (_payload: Todo, options?: MutateOptions) => {
      options?.onSuccess?.();
    },
  );
});

describe("ChildTodoCard 기본 렌더링", () => {
  it("제목이 표시된다", () => {
    renderCard(makeTodo({ title: "장보기" }));
    expect(screen.getByText("장보기")).toBeInTheDocument();
  });

  it("제목을 클릭하면 상세 페이지로 이동한다", async () => {
    const user = setupUser();
    renderCard(makeTodo({ id: "child-42" }));

    await user.click(screen.getByText("하위 할 일"));

    expect(navigateSpy).toHaveBeenCalledWith("/todo/child-42", { state: { fromParent: true } });
  });

  it("제목은 type=button 버튼이라 키보드로 상세에 들어갈 수 있고 폼을 제출하지 않는다", async () => {
    const user = setupUser();
    renderCard(makeTodo({ id: "child-9", title: "키보드" }));

    const title = screen.getByRole("button", { name: "키보드" });
    expect(title).toHaveAttribute("type", "button");
    title.focus();
    await user.keyboard("{Enter}");

    expect(navigateSpy).toHaveBeenCalledWith("/todo/child-9", { state: { fromParent: true } });
  });

  it("완료한 하위 할 일은 제목에 취소선을 긋는다(색만으로 구분하지 않음)", () => {
    renderCard(makeTodo({ title: "끝낸 일", status: "done" }));
    expect(screen.getByRole("button", { name: "끝낸 일" })).toHaveStyle({
      textDecoration: "line-through",
    });
  });

  it("우선순위가 높으면 색 말고도 '우선순위 높음' 표식을 보여준다", () => {
    const { unmount } = renderCard(makeTodo({ priority: "high" }));
    expect(screen.getByLabelText("우선순위 높음")).toBeInTheDocument();
    unmount();

    renderCard(makeTodo({ priority: "medium" }));
    expect(screen.queryByLabelText("우선순위 높음")).not.toBeInTheDocument();
  });

  it("편집 버튼을 클릭하면 onEdit이 해당 todo와 함께 호출된다", async () => {
    const user = setupUser();
    const onEdit = vi.fn();
    const todo = makeTodo();
    renderCard(todo, onEdit);

    await user.click(screen.getByLabelText("할 일 편집"));

    expect(onEdit).toHaveBeenCalledWith(todo);
  });
});

describe("ChildTodoCard 삭제", () => {
  it("삭제 버튼을 누르면 확인 모달이 뜨고, 확인해야 실제로 삭제된다", async () => {
    const user = setupUser();
    renderCard(makeTodo({ title: "지울 항목" }));

    await user.click(screen.getByLabelText("할 일 삭제"));
    expect(
      screen.getByText('"지울 항목"을(를) 삭제할까요?'),
    ).toBeInTheDocument();
    expect(deleteMutate).not.toHaveBeenCalled();

    await user.click(screen.getByText("삭제"));

    expect(deleteMutate).toHaveBeenCalledWith("child-1", expect.any(Object));
    expect(await screen.findByText("삭제 완료")).toBeInTheDocument();
  });

  it("삭제가 실패하면 실패 토스트를 보여준다", async () => {
    deleteMutate.mockImplementation((_id: string, options?: MutateOptions) => {
      options?.onError?.();
    });
    const user = setupUser();
    renderCard(makeTodo());

    await user.click(screen.getByLabelText("할 일 삭제"));
    await user.click(screen.getByText("삭제"));

    expect(await screen.findByText("삭제 실패")).toBeInTheDocument();
  });
});

describe("ChildTodoCard 상태 변경", () => {
  it("상태 점을 클릭하면 인라인 상태 목록이 열린다", async () => {
    const user = setupUser();
    renderCard(makeTodo({ status: "todo" }));

    expect(screen.queryByText("진행 중")).not.toBeInTheDocument();

    await user.click(screen.getByLabelText("상태 변경"));

    expect(screen.getByText("진행 중")).toBeInTheDocument();
    expect(screen.getByText("완료")).toBeInTheDocument();
  });

  it("상태를 선택하면 updateTodo가 호출되고 성공 토스트가 뜬 뒤 목록이 닫힌다", async () => {
    const user = setupUser();
    renderCard(makeTodo({ status: "todo" }));

    await user.click(screen.getByLabelText("상태 변경"));
    await user.click(screen.getByText("완료"));

    expect(updateMutate).toHaveBeenCalledWith(
      expect.objectContaining({ status: "done" }),
      expect.any(Object),
    );
    expect(await screen.findByText("상태 변경")).toBeInTheDocument();
    expect(screen.queryByText("진행 중")).not.toBeInTheDocument();
  });

  it("상태 변경이 실패하면 실패 토스트를 보여준다", async () => {
    updateMutate.mockImplementation(
      (_payload: Todo, options?: MutateOptions) => {
        options?.onError?.();
      },
    );
    const user = setupUser();
    renderCard(makeTodo({ status: "todo" }));

    await user.click(screen.getByLabelText("상태 변경"));
    await user.click(screen.getByText("완료"));

    expect(await screen.findByText("변경 실패")).toBeInTheDocument();
  });
});
