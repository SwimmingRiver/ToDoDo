import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { setupUser } from "@/test/setupUser";
import { parseLocalDateOnly } from "@/shared/utils/date";
import QuickAddInput from "../quickAddInput";

vi.mock("@/shared/lib/firebase", () => ({
  auth: { currentUser: null },
  googleProvider: {},
}));

vi.mock("@/shared/lib/firestore", () => ({
  db: {},
}));

type MutateOptions = { onSuccess?: () => void; onError?: () => void; onSettled?: () => void };

const { mutate, toastError } = vi.hoisted(() => ({ mutate: vi.fn(), toastError: vi.fn() }));

vi.mock("@/features/todo/hooks", () => ({
  useCreateTodo: () => ({ mutate, isPending: false }),
}));

vi.mock("@/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared")>()),
  useToast: () => ({ success: vi.fn(), error: toastError }),
}));

const DATE_KEY = "2026-12-06";

describe("QuickAddInput", () => {
  beforeEach(() => {
    mutate.mockReset();
    toastError.mockReset();
  });

  it("제목을 입력하고 Enter를 누르면 그 날짜 시작, 마감 없음, 보통 우선순위로 등록하고 칸을 비운 채 포커스를 유지한다", async () => {
    mutate.mockImplementation((_todo: unknown, options?: MutateOptions) => {
      options?.onSuccess?.();
      options?.onSettled?.();
    });
    const user = setupUser();
    render(<QuickAddInput dateKey={DATE_KEY} />);
    const input = screen.getByLabelText("빠른 할 일 추가");

    await user.type(input, " 장보기 {Enter}");

    expect(mutate).toHaveBeenCalledTimes(1);
    const payload = mutate.mock.calls[0][0];
    expect(payload.title).toBe("장보기");
    expect(payload.startAt).toBe(parseLocalDateOnly(DATE_KEY).toISOString());
    expect(payload.dueAt).toBeNull();
    expect(payload.priority).toBe("medium");
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
  });

  it("공백만 입력하고 Enter를 누르면 등록하지 않는다", async () => {
    const user = setupUser();
    render(<QuickAddInput dateKey={DATE_KEY} />);

    await user.type(screen.getByLabelText("빠른 할 일 추가"), "   {Enter}");

    expect(mutate).not.toHaveBeenCalled();
  });

  it("저장이 끝나기 전에 Enter를 두 번 눌러도 한 번만 등록한다", async () => {
    // 콜백을 부르지 않아 진행 중 상태로 둔다
    const user = setupUser();
    render(<QuickAddInput dateKey={DATE_KEY} />);

    await user.type(screen.getByLabelText("빠른 할 일 추가"), "장보기{Enter}{Enter}");

    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it("등록에 실패하면 제목을 남기고 실패 토스트를 띄운다", async () => {
    mutate.mockImplementation((_todo: unknown, options?: MutateOptions) => {
      options?.onError?.();
      options?.onSettled?.();
    });
    const user = setupUser();
    render(<QuickAddInput dateKey={DATE_KEY} />);
    const input = screen.getByLabelText("빠른 할 일 추가");

    await user.type(input, "장보기{Enter}");

    expect(input).toHaveValue("장보기");
    expect(toastError).toHaveBeenCalledWith("추가 실패", "할 일을 추가하지 못했어요. 다시 시도해 주세요");
  });

  it("저장 중에 다음 제목을 치기 시작했다면 성공해도 그 입력을 지우지 않는다", async () => {
    let options: MutateOptions | undefined;
    mutate.mockImplementation((_todo: unknown, o?: MutateOptions) => {
      options = o;
    });
    const user = setupUser();
    render(<QuickAddInput dateKey={DATE_KEY} />);
    const input = screen.getByLabelText("빠른 할 일 추가");

    await user.type(input, "장보기{Enter}");
    await user.clear(input);
    await user.type(input, "세탁");
    act(() => {
      options?.onSuccess?.();
      options?.onSettled?.();
    });

    expect(input).toHaveValue("세탁");
  });
});
