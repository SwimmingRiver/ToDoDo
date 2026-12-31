import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { setupUser } from "@/test/setupUser";
import TodoListPage from "../todoListPage";
import { useGetTodos } from "@/features/todo/hooks";

vi.mock("@/shared/lib/firebase", () => ({
  auth: { currentUser: null },
  googleProvider: {},
}));

vi.mock("@/shared/lib/firestore", () => ({
  db: {},
}));

vi.mock("@/features/todo/hooks", () => ({
  useGetTodos: vi.fn(),
}));

vi.mock("@/features/todo/components/todoList", () => ({
  default: () => <div>목록</div>,
}));

const refetch = vi.fn();

describe("TodoListPage", () => {
  beforeEach(() => {
    refetch.mockReset();
  });

  it("불러오기에 실패하면 안내와 함께 '다시 시도' 버튼을 보여 주고, 누르면 다시 불러온다", async () => {
    vi.mocked(useGetTodos).mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch,
    } as unknown as ReturnType<typeof useGetTodos>);
    const user = setupUser();
    render(<TodoListPage />);

    expect(screen.getByText("데이터를 불러오지 못했어요")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "다시 시도" }));

    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("불러오는 동안의 골격도 목록과 같은 전체 폭으로 그려 로딩이 끝나도 폭이 튀지 않는다", () => {
    vi.mocked(useGetTodos).mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      refetch,
    } as unknown as ReturnType<typeof useGetTodos>);
    const { container } = render(<TodoListPage />);

    const skeleton = container.firstElementChild as HTMLElement;
    expect(skeleton).toBeInTheDocument();
    expect(getComputedStyle(skeleton).maxWidth).not.toMatch(/px$/);
  });

  it("정상이면 목록을 보여 주고 '다시 시도'는 없다", () => {
    vi.mocked(useGetTodos).mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      refetch,
    } as unknown as ReturnType<typeof useGetTodos>);
    render(<TodoListPage />);

    expect(screen.getByText("목록")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "다시 시도" })).not.toBeInTheDocument();
  });
});
