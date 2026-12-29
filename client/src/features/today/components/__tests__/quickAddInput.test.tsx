import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import { setupUser } from "@/test/setupUser";
import { parseLocalDateOnly, toDateKey } from "@/shared/utils/date";
import QuickAddInput from "../quickAddInput";

vi.mock("@/shared/lib/firebase", () => ({
  auth: { currentUser: null },
  googleProvider: {},
}));

vi.mock("@/shared/lib/firestore", () => ({
  db: {},
}));

type MutateOptions = { onSuccess?: (data?: unknown) => void; onError?: () => void; onSettled?: () => void };

const { mutate, mutateRecurring, toastError, toastSuccess } = vi.hoisted(() => ({
  mutate: vi.fn(),
  mutateRecurring: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@/features/todo/hooks", () => ({
  useCreateTodo: () => ({ mutate, isPending: false }),
  useCreateRecurringTodo: () => ({ mutate: mutateRecurring, isPending: false }),
}));

vi.mock("@/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared")>()),
  useToast: () => ({ success: toastSuccess, error: toastError }),
}));

const DATE_KEY = "2026-12-06";

describe("QuickAddInput", () => {
  beforeEach(() => {
    mutate.mockReset();
    mutateRecurring.mockReset();
    toastError.mockReset();
    toastSuccess.mockReset();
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

  it("인식되는 말이 없으면 성공해도 안내 토스트 없이 조용히 등록한다", async () => {
    mutate.mockImplementation((_todo: unknown, options?: MutateOptions) => {
      options?.onSuccess?.();
      options?.onSettled?.();
    });
    const user = setupUser();
    render(<QuickAddInput dateKey={DATE_KEY} />);

    await user.type(screen.getByLabelText("빠른 할 일 추가"), "장보기{Enter}");

    expect(mutate.mock.calls[0][0]).toEqual({
      title: "장보기",
      description: "",
      priority: "medium",
      startAt: parseLocalDateOnly(DATE_KEY).toISOString(),
      dueAt: null,
    });
    expect(mutateRecurring).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /인식 취소/ })).toBeNull();
  });
});

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
const formatLanding = (d: Date, suffix = "에 추가했어요") => `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAY[d.getDay()]})${suffix}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const atTime = (d: Date, h: number, m = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);

describe("QuickAddInput 빠른 입력 인식", () => {
  // 토요일 오전 10시로 고정한다. 기대값은 모두 이 시각에서 계산한다.
  const NOW = new Date(2026, 11, 19, 10, 0, 0);
  const today = () => parseLocalDateOnly(toDateKey(NOW));
  const TODAY_KEY = () => toDateKey(NOW);

  const succeed = (data?: unknown) => (_todo: unknown, options?: MutateOptions) => {
    options?.onSuccess?.(data);
    options?.onSettled?.();
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    mutate.mockReset();
    mutateRecurring.mockReset();
    toastError.mockReset();
    toastSuccess.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("'내일 오후 3시 보고서 제출'은 칩 2개를 보이고 입력창 글은 그대로, Enter면 제목 '보고서 제출'·내일 15:00으로 등록한다", async () => {
    mutate.mockImplementation(succeed());
    const user = setupUser();
    render(<QuickAddInput dateKey={TODAY_KEY()} />);
    const input = screen.getByLabelText("빠른 할 일 추가");

    await user.type(input, "내일 오후 3시 보고서 제출");

    expect(screen.getAllByRole("button", { name: /인식 취소/ })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "날짜 인식 취소" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "시간 인식 취소" })).toBeInTheDocument();
    expect(input).toHaveValue("내일 오후 3시 보고서 제출");

    await user.keyboard("{Enter}");

    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutateRecurring).not.toHaveBeenCalled();
    const payload = mutate.mock.calls[0][0];
    expect(payload.title).toBe("보고서 제출");
    expect(payload.startAt).toBe(atTime(addDays(today(), 1), 15).toISOString());
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
    expect(screen.queryByRole("button", { name: /인식 취소/ })).toBeNull();
  });

  it("날짜 칩 ×를 누르면 칩이 사라지고 제목에 날짜 글이 돌아오며, 글자를 더 치면 '되돌린 칩 다시 켜기'가 사라진다", async () => {
    const user = setupUser();
    const dateKey = TODAY_KEY();
    render(<QuickAddInput dateKey={dateKey} />);
    const input = screen.getByLabelText("빠른 할 일 추가");

    await user.type(input, "내일 보고서 제출");
    await user.click(screen.getByRole("button", { name: "날짜 인식 취소" }));

    expect(screen.queryByRole("button", { name: "날짜 인식 취소" })).toBeNull();
    expect(screen.getByRole("button", { name: "되돌린 칩 다시 켜기" })).toBeInTheDocument();
    expect(input).toHaveFocus();
    expect(input).toHaveValue("내일 보고서 제출");

    await user.keyboard("{Enter}");
    const payload = mutate.mock.calls[0][0];
    expect(payload.title).toBe("내일 보고서 제출");
    expect(payload.startAt).toBe(parseLocalDateOnly(dateKey).toISOString());
    expect(payload.dueAt).toBeNull();

    await user.type(input, "요");
    expect(screen.queryByRole("button", { name: "되돌린 칩 다시 켜기" })).toBeNull();
    expect(screen.getByRole("button", { name: "날짜 인식 취소" })).toBeInTheDocument();
  });

  it("'되돌린 칩 다시 켜기'를 누르면 끈 칩이 돌아오고 포커스는 입력창으로 간다", async () => {
    const user = setupUser();
    render(<QuickAddInput dateKey={TODAY_KEY()} />);
    const input = screen.getByLabelText("빠른 할 일 추가");

    await user.type(input, "내일 보고서 제출");
    await user.click(screen.getByRole("button", { name: "날짜 인식 취소" }));
    await user.click(screen.getByRole("button", { name: "되돌린 칩 다시 켜기" }));

    expect(screen.getByRole("button", { name: "날짜 인식 취소" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "되돌린 칩 다시 켜기" })).toBeNull();
    expect(input).toHaveFocus();
  });

  it("한글 조합 중에는 칩을 갱신하지 않고 Enter로 제출하지 않으며, 조합이 끝나면 한 번에 반영한다", async () => {
    const user = setupUser();
    render(<QuickAddInput dateKey={TODAY_KEY()} />);
    const input = screen.getByLabelText("빠른 할 일 추가");
    await user.click(input);

    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: "내일 회의" } });
    expect(input).toHaveValue("내일 회의");
    expect(screen.queryByRole("button", { name: "날짜 인식 취소" })).toBeNull();

    await user.keyboard("{Enter}");
    expect(mutate).not.toHaveBeenCalled();
    expect(mutateRecurring).not.toHaveBeenCalled();

    fireEvent.compositionEnd(input);
    expect(screen.getByRole("button", { name: "날짜 인식 취소" })).toBeInTheDocument();
  });

  it("시간만 있으면('오후 3시 보고서') 선택한 날짜의 그 시각으로 등록하고, 같은 날이라 안내 토스트는 없다", async () => {
    mutate.mockImplementation(succeed());
    const user = setupUser();
    const selected = addDays(today(), 3);
    render(<QuickAddInput dateKey={toDateKey(selected)} />);

    await user.type(screen.getByLabelText("빠른 할 일 추가"), "오후 3시 보고서{Enter}");

    const payload = mutate.mock.calls[0][0];
    expect(payload.title).toBe("보고서");
    expect(payload.startAt).toBe(atTime(selected, 15).toISOString());
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("시각 없는 반복은 저장하지 않고 글을 남긴 채 시각을 적어 달라고 알린다", async () => {
    const user = setupUser();
    render(<QuickAddInput dateKey={TODAY_KEY()} />);
    const input = screen.getByLabelText("빠른 할 일 추가");

    await user.type(input, "매일 운동{Enter}");

    expect(mutateRecurring).not.toHaveBeenCalled();
    expect(mutate).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledWith("추가 실패", "반복할 시각도 함께 적어 주세요. 예: 매일 오전 9시 운동");
    expect(input).toHaveValue("매일 운동");
  });

  it("'매주 월 오전 9시 회의'는 반복 저장(createRecurringTodo)으로 보내고 createTodo는 부르지 않는다", async () => {
    mutateRecurring.mockImplementation(succeed());
    const user = setupUser();
    const dateKey = TODAY_KEY();
    render(<QuickAddInput dateKey={dateKey} />);
    const input = screen.getByLabelText("빠른 할 일 추가");

    await user.type(input, "매주 월 오전 9시 회의{Enter}");

    expect(mutate).not.toHaveBeenCalled();
    expect(mutateRecurring).toHaveBeenCalledTimes(1);
    const payload = mutateRecurring.mock.calls[0][0];
    expect(payload.title).toBe("회의");
    expect(payload.startAt).toBe(atTime(today(), 9).toISOString());
    expect(payload.recurrence).toMatchObject({ type: "weekly", weekdays: [1] });
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
  });

  it("'매일 오전 9시 운동'은 반복 시작 시각에 9시를 싣는다", async () => {
    mutateRecurring.mockImplementation(succeed());
    const user = setupUser();
    const selected = addDays(today(), 2);
    render(<QuickAddInput dateKey={toDateKey(selected)} />);

    await user.type(screen.getByLabelText("빠른 할 일 추가"), "매일 오전 9시 운동{Enter}");

    const payload = mutateRecurring.mock.calls[0][0];
    expect(payload.title).toBe("운동");
    expect(payload.startAt).toBe(atTime(selected, 9).toISOString());
    expect(payload.recurrence).toMatchObject({ type: "daily" });
    expect(mutate).not.toHaveBeenCalled();
  });

  it("반복 저장에 실패하면 글을 남기고 기존과 같은 실패 토스트를 띄운다", async () => {
    mutateRecurring.mockImplementation((_todo: unknown, options?: MutateOptions) => {
      options?.onError?.();
      options?.onSettled?.();
    });
    const user = setupUser();
    render(<QuickAddInput dateKey={TODAY_KEY()} />);
    const input = screen.getByLabelText("빠른 할 일 추가");

    await user.type(input, "매주 월 오전 9시 회의{Enter}");

    expect(input).toHaveValue("매주 월 오전 9시 회의");
    expect(toastError).toHaveBeenCalledWith("추가 실패", "할 일을 추가하지 못했어요. 다시 시도해 주세요");
  });

  it("저장된 날짜가 선택한 날짜와 다르면 성공 후 그 날짜를 알려 준다", async () => {
    mutate.mockImplementation(succeed());
    const user = setupUser();
    render(<QuickAddInput dateKey={TODAY_KEY()} />);

    await user.type(screen.getByLabelText("빠른 할 일 추가"), "내일 장보기{Enter}");

    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledWith("추가 완료", formatLanding(addDays(today(), 1)));
  });

  it("반복의 첫 회차가 선택한 날짜가 아니면(토요일에 '매주 월') 첫 회차 날짜를 알려 준다", async () => {
    const firstMonday = addDays(today(), (1 - today().getDay() + 7) % 7 || 7);
    mutateRecurring.mockImplementation(succeed([{ startAt: firstMonday.toISOString() }]));
    const user = setupUser();
    render(<QuickAddInput dateKey={TODAY_KEY()} />);

    await user.type(screen.getByLabelText("빠른 할 일 추가"), "매주 월 오전 9시 회의{Enter}");

    expect(toastSuccess).toHaveBeenCalledWith("추가 완료", formatLanding(firstMonday, "부터 반복해요"));
  });

  it("반복의 첫 회차가 선택한 날짜면 안내 토스트를 띄우지 않는다", async () => {
    mutateRecurring.mockImplementation(succeed([{ startAt: today().toISOString() }]));
    const user = setupUser();
    render(<QuickAddInput dateKey={TODAY_KEY()} />);

    await user.type(screen.getByLabelText("빠른 할 일 추가"), "매일 오전 9시 운동{Enter}");

    expect(mutateRecurring).toHaveBeenCalledTimes(1);
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  describe("4주 안에 첫 회차가 없는 반복은 저장하지 않는다", () => {
    const NO_OCCURRENCE = "4주 안에 첫 일정이 없어서 반복을 만들 수 없어요. 날짜나 반복을 바꿔 주세요";

    const expectRejected = async (text: string) => {
      const user = setupUser();
      render(<QuickAddInput dateKey={TODAY_KEY()} />);
      const input = screen.getByLabelText("빠른 할 일 추가");

      await user.type(input, `${text}{Enter}`);

      expect(mutateRecurring).not.toHaveBeenCalled();
      expect(mutate).not.toHaveBeenCalled();
      expect(toastError).toHaveBeenCalledWith("추가 실패", NO_OCCURRENCE);
      expect(input).toHaveValue(text);
      return { user, input };
    };

    it("이미 지난 날짜의 매달 반복('매월 N일')은 다음 달로 밀려 4주를 넘는다", async () => {
      const passedDay = addDays(today(), -2).getDate();
      await expectRejected(`매월 ${passedDay}일 정산`);
    });

    it("토요일에 '매주 월 회의 내일까지'는 끝나는 일요일까지 월요일이 없다", async () => {
      expect(today().getDay()).toBe(6);
      await expectRejected("매주 월 회의 내일까지");
    });

    it("4주보다 뒤에 시작하는 반복('M월 D일 매일 운동')", async () => {
      const far = addDays(today(), 60);
      await expectRejected(`${far.getMonth() + 1}월 ${far.getDate()}일 매일 운동`);
    });

    it("거절된 뒤 글을 고쳐 다시 Enter하면 저장한다(진행 중 표시가 풀린다)", async () => {
      mutateRecurring.mockImplementation(succeed([{ startAt: today().toISOString() }]));
      const { user, input } = await expectRejected("매주 월 회의 내일까지");

      await user.clear(input);
      await user.type(input, "매주 월 오전 9시 회의{Enter}");

      expect(mutateRecurring).toHaveBeenCalledTimes(1);
    });
  });

  it("반복 저장 중에 새로 친 글은 성공해도 지우지 않고, 저장 중 Enter는 다시 등록하지 않는다", async () => {
    let options: MutateOptions | undefined;
    mutateRecurring.mockImplementation((_todo: unknown, o?: MutateOptions) => {
      options = o;
    });
    const user = setupUser();
    render(<QuickAddInput dateKey={TODAY_KEY()} />);
    const input = screen.getByLabelText("빠른 할 일 추가");

    await user.type(input, "매일 오전 9시 운동{Enter}");
    await user.clear(input);
    await user.type(input, "세탁{Enter}");
    expect(mutate).not.toHaveBeenCalled();
    expect(mutateRecurring).toHaveBeenCalledTimes(1);

    act(() => {
      options?.onSuccess?.([{ startAt: today().toISOString() }]);
      options?.onSettled?.();
    });

    expect(input).toHaveValue("세탁");
  });
});
