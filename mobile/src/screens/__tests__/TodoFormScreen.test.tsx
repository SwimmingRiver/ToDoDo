import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";
import { useSyncExternalStore, type ReactNode } from "react";
import type { ConfirmContextValue } from "../../shared/ui/confirm/ConfirmProvider";

const mockConfirm = jest.fn<ConfirmContextValue["show"]>();
jest.mock("../../shared/ui/confirm/ConfirmProvider", () => ({
  useConfirm: () => ({ show: (...args: Parameters<ConfirmContextValue["show"]>) => mockConfirm(...args) }),
}));

const mockMutateAsync = jest.fn<(input: unknown) => Promise<string>>();
// 실제 useMutation처럼 저장하는 동안만 isPending이 true다.
jest.mock("../../hooks/useCreateTodo", () => {
  const { useState } = require("react");
  return {
    useCreateTodo: () => {
      const [isPending, setPending] = useState(false);
      return {
        mutateAsync: async (input: unknown) => {
          setPending(true);
          try {
            return await mockMutateAsync(input);
          } finally {
            setPending(false);
          }
        },
        isPending,
      };
    },
  };
});

const mockCreateRecurring = jest.fn<(input: unknown) => Promise<unknown[]>>();
// 실제 useMutation처럼 mutateAsync 호출 시 isPending이 true로 바뀌어 리렌더되게 한다.
jest.mock("../../hooks/useCreateRecurringTodo", () => {
  const { useState } = require("react");
  return {
    useCreateRecurringTodo: () => {
      const [isPending, setPending] = useState(false);
      return {
        mutateAsync: (input: unknown) => {
          setPending(true);
          return mockCreateRecurring(input);
        },
        isPending,
      };
    },
  };
});

// 네이티브 피커 대신 값을 즉시 설정/해제하는 스텁 (startAt 제어용)
jest.mock("../../shared/ui/dateTimeField/DateTimeField", () => {
  const { Pressable, Text } = require("react-native");
  const { useState } = require("react");
  // 실제 컴포넌트처럼 피커가 열렸는지를 안에서 들고 있는다.
  const PickerState = ({ label }: { label: string }) => {
    const [open, setOpen] = useState(false);
    return (
      <Pressable onPress={() => setOpen(true)}>
        <Text>{open ? `${label} 피커 열림` : `${label} 피커 열기`}</Text>
      </Pressable>
    );
  };
  return {
    DateTimeField: ({
      label,
      value,
      onChange,
      timeUnset,
      hint,
    }: {
      label: string;
      value?: string | null;
      onChange: (v: string | null) => void;
      timeUnset?: boolean;
      hint?: string;
    }) => (
      <>
        <Text>{label}</Text>
        <PickerState label={label} />
        <Text>{`${label} 값: ${value ?? "없음"}`}</Text>
        {timeUnset && <Text>{`${label} 시각 비어 있음`}</Text>}
        {hint && <Text>{hint}</Text>}
        <Pressable onPress={() => onChange("2026-11-09T15:00:00.000Z")}>
          <Text>{`${label} 같은 값으로 설정`}</Text>
        </Pressable>
        <Pressable onPress={() => onChange("2026-11-10T01:00:00.000Z")}>
          <Text>{`${label} 설정`}</Text>
        </Pressable>
        <Pressable onPress={() => onChange(null)}>
          <Text>{`${label} 해제`}</Text>
        </Pressable>
      </>
    ),
  };
});

const mockUseTodos = jest.fn();
jest.mock("../../hooks/useTodos", () => ({
  useTodos: () => mockUseTodos(),
}));

const mockMaybePrompt = jest.fn();
jest.mock("../../reminders", () => ({
  useReminderDefault: () => ({ data: 30 }),
  useReminderPrompt: () => ({ maybePrompt: mockMaybePrompt }),
}));

const mockGoBack = jest.fn();
let mockRouteParams: { parentId?: string; dueAt?: string; startAt?: string } | undefined = undefined;
const mockDispatch = jest.fn();
// 화면이 setOptions로 넘긴 헤더 버튼을 HeaderHost가 실제 헤더처럼 그린다.
type HeaderOptions = { headerLeft?: () => ReactNode; headerRight?: () => ReactNode };
let mockHeaderOptions: HeaderOptions = {};
const mockHeaderListeners = new Set<() => void>();
// useNavigation이 렌더마다 같은 객체를 돌려줘야 effect가 다시 돌지 않는다(실제 react-navigation도 동일).
const mockNavigation = {
  goBack: mockGoBack,
  dispatch: mockDispatch,
  setOptions: (options: HeaderOptions) => {
    mockHeaderOptions = { ...mockHeaderOptions, ...options };
    mockHeaderListeners.forEach((listener) => listener());
  },
};
const HeaderHost = () => {
  const options = useSyncExternalStore(
    (listener) => {
      mockHeaderListeners.add(listener);
      return () => mockHeaderListeners.delete(listener);
    },
    () => mockHeaderOptions,
  );
  return (
    <>
      {options.headerLeft?.()}
      {options.headerRight?.()}
    </>
  );
};
// usePreventRemove(flag, cb)의 가장 최근 인자. 실제 훅은 flag가 true인 동안 항상 막는다.
type PreventCb = (o: { data: { action: unknown } }) => void;
let mockPreventFlag: boolean | undefined;
let mockPreventCb: PreventCb | undefined;
// 시트 위에 알림으로 상세가 열리면 false가 된다.
let mockIsFocused = true;
const mockFocusListeners = new Set<() => void>();
const setFocused = (focused: boolean) =>
  act(async () => {
    mockIsFocused = focused;
    mockFocusListeners.forEach((listener) => listener());
  });
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => mockNavigation,
  useRoute: () => ({ params: mockRouteParams }),
  useIsFocused: () =>
    require("react").useSyncExternalStore(
      (listener: () => void) => {
        mockFocusListeners.add(listener);
        return () => mockFocusListeners.delete(listener);
      },
      () => mockIsFocused,
    ),
  usePreventRemove: (flag: boolean, cb: PreventCb) => {
    mockPreventFlag = flag;
    mockPreventCb = cb;
  },
}));

describe("TodoFormScreen", () => {
  beforeEach(() => {
    mockMutateAsync.mockReset();
    mockCreateRecurring.mockReset();
    mockGoBack.mockReset();
    mockUseTodos.mockReturnValue({ data: [] });
    mockRouteParams = undefined;
    mockMaybePrompt.mockReset();
    mockDispatch.mockReset();
    mockHeaderOptions = {};
    mockPreventFlag = undefined;
    mockPreventCb = undefined;
    mockIsFocused = true;
  });

  it("제목이 공백뿐이면 생성 요청을 보내지 않는다", async () => {
    const { TodoFormScreen } = await import("../TodoFormScreen");
    await render(<><HeaderHost /><TodoFormScreen /></>);

    fireEvent.changeText(screen.getByPlaceholderText("할 일 제목"), "   ");
    // changeText로 예약된 상태 갱신이 커밋된 뒤에 눌러야 press가 최신 title을
    // 반영한 handleSubmit을 호출한다 (아래 두 번째 테스트의 주석 참고).
    await screen.findByDisplayValue("   ");

    await act(async () => {
      fireEvent.press(screen.getByText("추가"));
    });

    expect(mockMutateAsync).not.toHaveBeenCalled();
  });

  it("생성에 실패하면 에러 메시지를 보여주고 이전 화면으로 돌아가지 않는다", async () => {
    mockMutateAsync.mockRejectedValue(new Error("Missing or insufficient permissions."));

    const { TodoFormScreen } = await import("../TodoFormScreen");
    await render(<><HeaderHost /><TodoFormScreen /></>);

    fireEvent.changeText(screen.getByPlaceholderText("할 일 제목"), "새 할 일");
    // changeText로 예약된 setTitle 상태 갱신이 실제로 반영된 뒤에 제출해야 한다.
    // 그렇지 않으면 press가 title="" 상태를 캡처한 이전 렌더의 handleSubmit을
    // 호출해 빈 제목 가드에 걸려 조용히 아무 일도 일어나지 않는다.
    await screen.findByDisplayValue("새 할 일");

    await act(async () => {
      fireEvent.press(screen.getByText("추가"));
    });

    // 오류 원문(영문)은 보이지 않고 사용자 문구만 보인다.
    expect(await screen.findByText("할 일을 추가하지 못했어요. 다시 시도해주세요")).toBeTruthy();
    expect(screen.queryByText("Missing or insufficient permissions.")).toBeNull();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  // design/spec.md "TodoFormScreen — 펼침(더보기)" 절: "더보기"를 누르면
  // 설명/우선순위가 나타난다(날짜 필드는 더보기와 무관하게 항상 보인다, 아래 별도 테스트).
  it("더보기를 누르면 설명/우선순위 필드가 나타난다", async () => {
    const { TodoFormScreen } = await import("../TodoFormScreen");
    await render(<><HeaderHost /><TodoFormScreen /></>);

    expect(screen.queryByPlaceholderText("상세 설명을 입력하세요")).toBeNull();

    // ScrollView 하위에서의 상태 갱신은 act(async)로 감싸야 다음 조회에 반영된다
    // (RN Modal과 마찬가지로 이 테스트 환경의 act() 플러시 타이밍 특성).
    await act(async () => {
      fireEvent.press(screen.getByText("더보기"));
    });

    expect(screen.getByPlaceholderText("상세 설명을 입력하세요")).toBeTruthy();
    expect(screen.getByText("낮음")).toBeTruthy();
    expect(screen.getByText("보통")).toBeTruthy();
    expect(screen.getByText("높음")).toBeTruthy();
  });

  // 의사결정 확정 1번(design/spec.md): <select> 대신 3-세그먼트 칩.
  it("우선순위 칩을 선택하면 선택 상태가 바뀐다", async () => {
    const { TodoFormScreen } = await import("../TodoFormScreen");
    await render(<><HeaderHost /><TodoFormScreen /></>);

    await act(async () => {
      fireEvent.press(screen.getByText("더보기"));
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText("우선순위 높음"));
    });

    expect(screen.getByLabelText("우선순위 높음").props.accessibilityState.selected).toBe(true);
    expect(screen.getByLabelText("우선순위 보통").props.accessibilityState.selected).toBe(false);
  });

  it("route.params.parentId가 있으면 그 부모 밑에 생성 요청을 보낸다", async () => {
    mockRouteParams = { parentId: "root-1" };

    const { TodoFormScreen } = await import("../TodoFormScreen");
    await render(<><HeaderHost /><TodoFormScreen /></>);

    fireEvent.changeText(screen.getByPlaceholderText("할 일 제목"), "하위 할 일");
    await screen.findByDisplayValue("하위 할 일");

    await act(async () => {
      fireEvent.press(screen.getByText("추가"));
    });

    expect(mockMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ parentId: "root-1" }),
    );
  });

  it("route.params.dueAt이 있으면 그 값을 dueAt으로 채워 생성 요청을 보낸다", async () => {
    mockRouteParams = { dueAt: "2026-06-18T00:00:00.000Z" };

    const { TodoFormScreen } = await import("../TodoFormScreen");
    await render(<><HeaderHost /><TodoFormScreen /></>);

    // 날짜 필드는 "더보기"를 누르지 않아도 바로 보여야 한다.
    expect(screen.getByText("마감일시")).toBeTruthy();

    fireEvent.changeText(screen.getByPlaceholderText("할 일 제목"), "프리필 할 일");
    await screen.findByDisplayValue("프리필 할 일");

    await act(async () => {
      fireEvent.press(screen.getByText("추가"));
    });

    expect(mockMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ dueAt: "2026-06-18T00:00:00.000Z" }),
    );
  });

  it("더보기를 누르지 않아도 시작일시·마감일시가 보인다", async () => {
    const { TodoFormScreen } = await import("../TodoFormScreen");
    await render(<><HeaderHost /><TodoFormScreen /></>);

    expect(screen.getByText("시작일시")).toBeTruthy();
    expect(screen.getByText("마감일시")).toBeTruthy();
    expect(screen.queryByPlaceholderText("상세 설명을 입력하세요")).toBeNull();
    expect(screen.queryByText("만료일시")).toBeNull();
  });

  it("route.params.startAt만 있으면 startAt을 채우고 dueAt은 null로 생성 요청을 보낸다", async () => {
    mockRouteParams = { startAt: "2026-11-09T15:00:00.000Z" };
    const { TodoFormScreen } = await import("../TodoFormScreen");
    await render(<><HeaderHost /><TodoFormScreen /></>);

    fireEvent.changeText(screen.getByPlaceholderText("할 일 제목"), "오늘 할 일");
    await screen.findByDisplayValue("오늘 할 일");
    await act(async () => {
      fireEvent.press(screen.getByText("추가"));
    });

    expect(mockMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ startAt: "2026-11-09T15:00:00.000Z", dueAt: null }),
    );
  });

  describe("반복 설정", () => {
    const openAndSetStart = async () => {
      const { TodoFormScreen } = await import("../TodoFormScreen");
      await render(<><HeaderHost /><TodoFormScreen /></>);
      await fireEvent.changeText(screen.getByPlaceholderText("할 일 제목"), "반복 할 일");
      await screen.findByDisplayValue("반복 할 일");
      await fireEvent.press(screen.getByText("더보기"));
      await fireEvent.press(screen.getByText("시작일시 설정"));
    };
    const toggleRecurrence = async () => {
      await fireEvent(screen.getByLabelText("이 할 일을 반복해요"), "valueChange", true);
    };

    describe("시작일 프리필 + 반복", () => {
      const openPrefilled = async () => {
        mockRouteParams = { startAt: "2026-11-09T15:00:00.000Z" };
        mockCreateRecurring.mockResolvedValue([]);
        const { TodoFormScreen } = await import("../TodoFormScreen");
        await render(<><HeaderHost /><TodoFormScreen /></>);
        await fireEvent.changeText(screen.getByPlaceholderText("할 일 제목"), "반복 할 일");
        await screen.findByDisplayValue("반복 할 일");
        await fireEvent.press(screen.getByText("더보기"));
        await fireEvent(screen.getByLabelText("이 할 일을 반복해요"), "valueChange", true);
      };

      it("미리 채운 시작일은 시각이 비어 있는 것으로 보인다", async () => {
        await openPrefilled();

        expect(screen.getByText("시작일시 시각 비어 있음")).toBeTruthy();
      });

      it("시각을 고르지 않고 반복을 켜면 시작일시 칸에 안내하고, 저장하면 막는다", async () => {
        await openPrefilled();
        expect(screen.getByText("반복하려면 시작 시각을 정해 주세요")).toBeTruthy();

        await fireEvent.press(screen.getByText("추가"));

        expect(screen.getByText("반복할 시각을 정해 주세요")).toBeTruthy();
        expect(mockCreateRecurring).not.toHaveBeenCalled();
        expect(mockMutateAsync).not.toHaveBeenCalled();
      });

      it("미리 채운 값과 같은 시각(00:00)을 직접 골라도 정한 것으로 보고 통과한다", async () => {
        await openPrefilled();
        await fireEvent.press(screen.getByText("시작일시 같은 값으로 설정"));

        expect(screen.queryByText("시작일시 시각 비어 있음")).toBeNull();
        expect(screen.queryByText("반복하려면 시작 시각을 정해 주세요")).toBeNull();
        await fireEvent.press(screen.getByText("추가"));

        expect(screen.queryByText("반복할 시각을 정해 주세요")).toBeNull();
        expect(mockCreateRecurring).toHaveBeenCalledWith(
          expect.objectContaining({ startAt: "2026-11-09T15:00:00.000Z" }),
        );
      });
    });

    it("parentId가 있으면 반복 섹션을 렌더링하지 않는다", async () => {
      mockRouteParams = { parentId: "root-1" };
      const { TodoFormScreen } = await import("../TodoFormScreen");
      await render(<><HeaderHost /><TodoFormScreen /></>);
      await fireEvent.press(screen.getByText("더보기"));

      expect(screen.queryByText("이 할 일을 반복해요")).toBeNull();
    });

    it("반복을 켜면 알림이 매 회차 시작 시각 기준이라고 안내한다", async () => {
      await openAndSetStart();
      expect(screen.queryByText("매 회차 시작 시각을 기준으로 알려요")).toBeNull();
      await toggleRecurrence();
      expect(screen.getByText("매 회차 시작 시각을 기준으로 알려요")).toBeTruthy();
      expect(screen.getByLabelText("알림 10분 전").props.accessibilityState.disabled).toBe(false);
    });

    it("시작일시를 정하고 반복을 켜서 저장하면 createRecurringTodo만 호출한다", async () => {
      mockCreateRecurring.mockResolvedValue([]);
      await openAndSetStart();
      await toggleRecurrence();
      await fireEvent.press(screen.getByText("추가"));

      expect(mockCreateRecurring).toHaveBeenCalledTimes(1);
      expect(mockCreateRecurring).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "반복 할 일",
          startAt: "2026-11-10T01:00:00.000Z",
          parentId: null,
          recurrence: { type: "daily", endType: "indefinite", endDate: null },
        }),
      );
      expect(mockMutateAsync).not.toHaveBeenCalled();
    });

    it("오늘 탭이 마감일시를 자정으로 채워도 반복을 켜 저장하면 날짜 검증 오류 없이 무기한으로 생성된다", async () => {
      // 시작(11/10 10:00 KST)보다 앞선 마감(11/10 00:00 KST). 숨긴 값이라 검증하지 않는다.
      mockRouteParams = { dueAt: "2026-11-09T15:00:00.000Z" };
      mockCreateRecurring.mockResolvedValue([]);
      const { TodoFormScreen } = await import("../TodoFormScreen");
      await render(<><HeaderHost /><TodoFormScreen /></>);
      await fireEvent.changeText(screen.getByPlaceholderText("할 일 제목"), "반복 할 일");
      await screen.findByDisplayValue("반복 할 일");
      await fireEvent.press(screen.getByText("시작일시 설정"));
      await fireEvent.press(screen.getByText("더보기"));
      await toggleRecurrence();
      await fireEvent.press(screen.getByText("추가"));

      expect(screen.queryByText("시작일시는 마감일시보다 늦을 수 없어요")).toBeNull();
      expect(mockCreateRecurring).toHaveBeenCalledTimes(1);
      expect(mockCreateRecurring).toHaveBeenCalledWith(
        expect.objectContaining({ recurrence: { type: "daily", endType: "indefinite", endDate: null } }),
      );
    });

    it("반복을 켜면 마감일시 필드가 숨고, 끄면 프리필 값 그대로 다시 보인다", async () => {
      mockRouteParams = { dueAt: "2026-11-09T15:00:00.000Z" };
      const { TodoFormScreen } = await import("../TodoFormScreen");
      await render(<><HeaderHost /><TodoFormScreen /></>);
      await fireEvent.press(screen.getByText("시작일시 설정"));
      await fireEvent.press(screen.getByText("더보기"));
      expect(screen.getByText("마감일시 값: 2026-11-09T15:00:00.000Z")).toBeTruthy();

      await toggleRecurrence();
      expect(screen.queryByText("마감일시")).toBeNull();

      await fireEvent(screen.getByLabelText("이 할 일을 반복해요"), "valueChange", false);
      expect(screen.getByText("마감일시")).toBeTruthy();
      expect(screen.getByText("마감일시 값: 2026-11-09T15:00:00.000Z")).toBeTruthy();
    });

    it("날짜 지정을 고르고 종료일을 비운 채 저장하면 '종료일을 선택해주세요'로 막힌다", async () => {
      await openAndSetStart();
      await toggleRecurrence();
      await fireEvent.press(screen.getByRole("radio", { name: "반복 종료 날짜 지정" }));
      await fireEvent.press(screen.getByText("추가"));

      expect((await screen.findAllByText("종료일을 선택해주세요")).length).toBeGreaterThan(0);
      expect(mockCreateRecurring).not.toHaveBeenCalled();
    });

    it("반복을 켠 뒤 시작일시를 지우면 일반 createTodo 경로로 저장한다", async () => {
      mockMutateAsync.mockResolvedValue("id");
      await openAndSetStart();
      await toggleRecurrence();
      await fireEvent.press(screen.getByText("시작일시 해제"));
      await fireEvent.press(screen.getByText("추가"));

      expect(mockMutateAsync).toHaveBeenCalledTimes(1);
      expect(mockCreateRecurring).not.toHaveBeenCalled();
    });

    it("매주 반복에 요일이 없으면 에러를 보여 주고 아무 mutation도 호출하지 않는다", async () => {
      await openAndSetStart();
      await toggleRecurrence();
      await fireEvent.press(screen.getByLabelText("반복 주기 매주"));
      await fireEvent.press(screen.getByText("추가"));

      expect((await screen.findAllByText("요일을 하나 이상 선택해주세요")).length).toBeGreaterThan(0);
      expect(mockCreateRecurring).not.toHaveBeenCalled();
      expect(mockMutateAsync).not.toHaveBeenCalled();
    });

    it("반복 저장 중에는 저장을 두 번 눌러도 한 번만 호출한다", async () => {
      mockCreateRecurring.mockReturnValue(new Promise(() => {}));
      await openAndSetStart();
      await toggleRecurrence();
      // 끝나지 않는 mutation을 시작하는 press는 handler 완료를 기다리면 멈추므로
      // act 안에서 시작만 하고 pending 리렌더가 반영된 뒤 두 번째 press를 보낸다.
      await act(async () => {
        void fireEvent.press(screen.getByText("추가"));
      });
      await act(async () => {
        void fireEvent.press(screen.getByLabelText("추가 중..."));
      });

      expect(mockCreateRecurring).toHaveBeenCalledTimes(1);
    });

    it("반복 추가를 같은 틱에 두 번 눌러도 createRecurringTodo는 한 번만 호출된다", async () => {
      mockCreateRecurring.mockReturnValue(new Promise(() => {}));
      await openAndSetStart();
      await toggleRecurrence();
      const button = screen.getByText("추가");
      await act(async () => {
        void fireEvent.press(button);
        void fireEvent.press(button);
      });

      expect(mockCreateRecurring).toHaveBeenCalledTimes(1);
      expect(mockMutateAsync).not.toHaveBeenCalled();
    });

    it("반복 경로에는 order를 넘기지 않는다(core가 루트 order를 직접 계산)", async () => {
      mockUseTodos.mockReturnValue({ data: [{ id: "a", parentId: null, order: 3 }] });
      mockCreateRecurring.mockResolvedValue([]);
      await openAndSetStart();
      await toggleRecurrence();
      await fireEvent.press(screen.getByText("추가"));

      expect(mockCreateRecurring).toHaveBeenCalledTimes(1);
      expect(mockCreateRecurring.mock.calls[0][0]).not.toHaveProperty("order");
    });
  });

  it("추가를 같은 틱에 두 번 눌러도 createTodo는 한 번만 호출된다", async () => {
    mockMutateAsync.mockReturnValue(new Promise(() => {}));
    const { TodoFormScreen } = await import("../TodoFormScreen");
    await render(<><HeaderHost /><TodoFormScreen /></>);
    await fireEvent.changeText(screen.getByPlaceholderText("할 일 제목"), "일반 할 일");
    await screen.findByDisplayValue("일반 할 일");
    const button = screen.getByText("추가");
    await act(async () => {
      void fireEvent.press(button);
      void fireEvent.press(button);
    });

    expect(mockMutateAsync).toHaveBeenCalledTimes(1);
  });
  describe("마감 알림", () => {
    const DUE = "2026-11-10T01:00:00.000Z";
    const renderWithTitle = async (title = "알림 할 일") => {
      const { TodoFormScreen } = await import("../TodoFormScreen");
      await render(<><HeaderHost /><TodoFormScreen /></>);
      await fireEvent.changeText(screen.getByPlaceholderText("할 일 제목"), title);
      await screen.findByDisplayValue(title);
      await fireEvent.press(screen.getByText("더보기"));
    };

    it("disables reminder field with a hint without dueAt", async () => {
      await renderWithTitle();
      expect(screen.getByText("알림")).toBeTruthy();
      expect(screen.getByLabelText("알림 10분 전").props.accessibilityState.disabled).toBe(true);
      expect(screen.getByText("마감일시를 정하면 알림을 고를 수 있어요")).toBeTruthy();

      await fireEvent.press(screen.getByText("마감일시 설정"));
      expect(screen.getByLabelText("알림 10분 전").props.accessibilityState.disabled).toBe(false);
      expect(screen.queryByText("마감일시를 정하면 알림을 고를 수 있어요")).toBeNull();
      expect(screen.getByLabelText("알림 기본값(30분 전)").props.accessibilityState.selected).toBe(true);
    });

    it("saves reminderOffsetMinutes 10 when chosen", async () => {
      mockMutateAsync.mockResolvedValue("id");
      await renderWithTitle();
      await fireEvent.press(screen.getByText("마감일시 설정"));
      await fireEvent.press(screen.getByLabelText("알림 10분 전"));
      await fireEvent.press(screen.getByText("추가"));

      expect(mockMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ dueAt: DUE, reminderOffsetMinutes: 10 }),
      );
    });

    it("saves null for default choice", async () => {
      mockMutateAsync.mockResolvedValue("id");
      await renderWithTitle();
      await fireEvent.press(screen.getByText("마감일시 설정"));
      await fireEvent.press(screen.getByText("추가"));

      expect(mockMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ dueAt: DUE, reminderOffsetMinutes: null }),
      );
    });

    it("saves null when the deadline is cleared after choosing", async () => {
      mockMutateAsync.mockResolvedValue("id");
      await renderWithTitle();
      await fireEvent.press(screen.getByText("마감일시 설정"));
      await fireEvent.press(screen.getByLabelText("알림 10분 전"));
      await fireEvent.press(screen.getByText("마감일시 해제"));
      await fireEvent.press(screen.getByText("추가"));

      expect(mockMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ dueAt: null, reminderOffsetMinutes: null }),
      );
      expect(mockMaybePrompt).not.toHaveBeenCalled();
    });

    it("saves 120 for a custom 2-hour reminder", async () => {
      mockMutateAsync.mockResolvedValue("id");
      await renderWithTitle();
      await fireEvent.press(screen.getByText("마감일시 설정"));
      await fireEvent.press(screen.getByLabelText("알림 직접 입력"));
      await fireEvent.changeText(screen.getByLabelText("알림 시점 숫자"), "2");
      await fireEvent.press(screen.getByLabelText("알림 시점 단위 시간"));
      await fireEvent.press(screen.getByText("추가"));

      expect(mockMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ dueAt: DUE, reminderOffsetMinutes: 120 }),
      );
    });

    it("keeps only digits in the custom input and has no placeholder", async () => {
      await renderWithTitle();
      await fireEvent.press(screen.getByText("마감일시 설정"));
      await fireEvent.press(screen.getByLabelText("알림 직접 입력"));
      const input = screen.getByLabelText("알림 시점 숫자");
      expect(input.props.placeholder).toBeUndefined();
      await fireEvent.changeText(input, "1a.2-e");
      expect(screen.getByLabelText("알림 시점 숫자").props.value).toBe("12");
    });

    it("shows an error and does not create when custom input is empty", async () => {
      await renderWithTitle();
      await fireEvent.press(screen.getByText("마감일시 설정"));
      await fireEvent.press(screen.getByLabelText("알림 직접 입력"));
      await fireEvent.press(screen.getByText("추가"));

      expect(screen.getByText("알림 시점은 1분 전부터 7일 전 사이로 입력해 주세요")).toBeTruthy();
      expect(mockMutateAsync).not.toHaveBeenCalled();
    });

    it("saves the preset when switching back from custom", async () => {
      mockMutateAsync.mockResolvedValue("id");
      await renderWithTitle();
      await fireEvent.press(screen.getByText("마감일시 설정"));
      await fireEvent.press(screen.getByLabelText("알림 직접 입력"));
      await fireEvent.changeText(screen.getByLabelText("알림 시점 숫자"), "5");
      await fireEvent.press(screen.getByLabelText("알림 1시간 전"));
      await fireEvent.press(screen.getByText("추가"));

      expect(mockMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ dueAt: DUE, reminderOffsetMinutes: 60 }),
      );
    });

    it("saves null without error when custom is empty and the deadline is cleared", async () => {
      mockMutateAsync.mockResolvedValue("id");
      await renderWithTitle();
      await fireEvent.press(screen.getByText("마감일시 설정"));
      await fireEvent.press(screen.getByLabelText("알림 직접 입력"));
      await fireEvent.press(screen.getByText("마감일시 해제"));
      await fireEvent.press(screen.getByText("추가"));

      expect(mockMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({ dueAt: null, reminderOffsetMinutes: null }),
      );
    });

    it("recurring create passes reminderOffsetMinutes", async () => {
      mockCreateRecurring.mockResolvedValue([]);
      await renderWithTitle();
      await fireEvent.press(screen.getByText("시작일시 설정"));
      expect(screen.getByLabelText("알림 알림 없음").props.accessibilityState.disabled).toBe(true);
      await fireEvent(screen.getByLabelText("이 할 일을 반복해요"), "valueChange", true);
      await fireEvent.press(screen.getByLabelText("알림 알림 없음"));
      await fireEvent.press(screen.getByText("추가"));

      expect(mockCreateRecurring).toHaveBeenCalledWith(
        expect.objectContaining({ reminderOffsetMinutes: "off" }),
      );
      expect(mockMaybePrompt).toHaveBeenCalledTimes(1);
    });

    it("calls maybePrompt after save with dueAt", async () => {
      mockMutateAsync.mockResolvedValue("id");
      await renderWithTitle();
      await fireEvent.press(screen.getByText("마감일시 설정"));
      await fireEvent.press(screen.getByText("추가"));

      expect(mockMaybePrompt).toHaveBeenCalledTimes(1);
      expect(mockGoBack).toHaveBeenCalled();
    });

    it("does not call maybePrompt when saving without dueAt or when save fails", async () => {
      mockMutateAsync.mockResolvedValueOnce("id");
      await renderWithTitle();
      await fireEvent.press(screen.getByText("추가"));
      expect(mockMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ reminderOffsetMinutes: null }));
      expect(mockMaybePrompt).not.toHaveBeenCalled();

      mockMutateAsync.mockRejectedValueOnce(new Error("실패"));
      await fireEvent.press(screen.getByText("마감일시 설정"));
      await fireEvent.press(screen.getByText("추가"));
      expect(mockMaybePrompt).not.toHaveBeenCalled();
    });
  });

  describe("시트 닫기와 헤더 버튼", () => {
    const action = { type: "GO_BACK" };
    const alertButtons = () =>
      mockConfirm.mock.calls.at(-1)?.[2] ?? [];
    const renderForm = async () => {
      const { TodoFormScreen } = await import("../TodoFormScreen");
      await render(<><HeaderHost /><TodoFormScreen /></>);
    };
    const typeTitle = async (value: string) => {
      await fireEvent.changeText(screen.getByPlaceholderText("할 일 제목"), value);
      await screen.findByDisplayValue(value);
    };

    beforeEach(() => {
      mockConfirm.mockClear();
    });

    it("제목이 비어 있으면 추가를 누를 수 없고, 쓰면 누를 수 있다", async () => {
      await renderForm();
      expect(screen.getByLabelText("추가").props.accessibilityState.disabled).toBe(true);
      await typeTitle("새 할 일");
      expect(screen.getByLabelText("추가").props.accessibilityState.disabled).toBe(false);
    });

    it("입력한 게 없으면 취소로 바로 닫힌다(미리 채운 날짜는 입력으로 보지 않는다)", async () => {
      mockRouteParams = { startAt: "2026-11-09T15:00:00.000Z" };
      await renderForm();
      expect(mockPreventFlag).toBe(false);
      await fireEvent.press(screen.getByLabelText("취소"));
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });

    it("제목을 쓰면 닫기를 막고, 버리기를 누르면 막았던 이동을 이어 간다", async () => {
      await renderForm();
      await typeTitle("쓰던 할 일");
      expect(mockPreventFlag).toBe(true);
      await act(async () => mockPreventCb?.({ data: { action } }));
      expect(mockConfirm).toHaveBeenCalledWith("작성 중인 내용을 버릴까요?", undefined, expect.any(Array));
      expect(mockDispatch).not.toHaveBeenCalled();

      await act(async () => alertButtons().find((b) => b.text === "버리기")?.onPress?.());
      expect(mockPreventFlag).toBe(false);
      expect(mockDispatch).toHaveBeenCalledWith(action);
    });

    it("날짜만 바꿔도, 더보기 안의 값만 바꿔도 닫기를 막는다", async () => {
      await renderForm();
      await fireEvent.press(screen.getByText("마감일시 설정"));
      expect(mockPreventFlag).toBe(true);
      await fireEvent.press(screen.getByText("마감일시 해제"));
      expect(mockPreventFlag).toBe(false);
      await fireEvent.press(screen.getByText("더보기"));
      await fireEvent.press(screen.getByLabelText("우선순위 높음"));
      expect(mockPreventFlag).toBe(true);
    });

    it("저장 중에는 묻지 않고 닫기를 막으며 취소도 누를 수 없다", async () => {
      mockMutateAsync.mockReturnValue(new Promise(() => {}));
      await renderForm();
      await typeTitle("저장 중 할 일");
      await act(async () => {
        void fireEvent.press(screen.getByText("추가"));
      });
      expect(mockPreventFlag).toBe(true);
      await act(async () => mockPreventCb?.({ data: { action } }));
      expect(mockConfirm).not.toHaveBeenCalled();
      expect(screen.getByLabelText("취소").props.accessibilityState.disabled).toBe(true);
    });

    it("저장이 5초를 넘기면 확인을 받고 닫을 수 있다(오프라인에서 갇히지 않게)", async () => {
      mockMutateAsync.mockReturnValue(new Promise(() => {}));
      await renderForm();
      await typeTitle("오프라인 할 일");
      jest.useFakeTimers();
      try {
        await act(async () => {
          void fireEvent.press(screen.getByText("추가"));
        });
        await act(async () => {
          jest.advanceTimersByTime(5000);
        });
        expect(screen.getByLabelText("취소").props.accessibilityState.disabled).toBe(false);
        await act(async () => mockPreventCb?.({ data: { action } }));
        expect(mockConfirm).toHaveBeenCalledWith("아직 저장하고 있어요", expect.any(String), expect.any(Array));
        await act(async () => alertButtons().find((b) => b.text === "닫기")?.onPress?.());
        expect(mockDispatch).toHaveBeenCalledWith(action);
      } finally {
        jest.useRealTimers();
      }
    });

    it("저장 중 시트 위에 다른 화면이 열렸으면, 그 화면을 닫고 돌아왔을 때 시트를 닫는다", async () => {
      let finishSave: (id: string) => void = () => {};
      mockMutateAsync.mockReturnValue(new Promise((resolve) => (finishSave = resolve)));
      await renderForm();
      await typeTitle("저장 중 할 일");
      await act(async () => {
        void fireEvent.press(screen.getByText("추가"));
      });
      await setFocused(false);
      await act(async () => finishSave("id"));
      // goBack은 맨 위 화면(상세)을 닫으므로 아직 부르면 안 되고, 다시 추가할 수도 없어야 한다.
      expect(mockGoBack).not.toHaveBeenCalled();
      expect(screen.getByLabelText("추가").props.accessibilityState.disabled).toBe(true);

      await setFocused(true);
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(mockMutateAsync).toHaveBeenCalledTimes(1);
    });

    it("버리기를 눌렀을 때 위에 다른 화면이 있으면 돌아온 뒤에 닫는다", async () => {
      await renderForm();
      await typeTitle("쓰던 할 일");
      await act(async () => mockPreventCb?.({ data: { action } }));
      await setFocused(false);
      await act(async () => alertButtons().find((b) => b.text === "버리기")?.onPress?.());
      expect(mockDispatch).not.toHaveBeenCalled();
      await setFocused(true);
      expect(mockDispatch).toHaveBeenCalledWith(action);
    });

    it("시트 위에 다른 화면이 열리면 날짜 피커를 닫고, 쓴 값은 남긴다", async () => {
      await renderForm();
      await typeTitle("쓰던 할 일");
      await fireEvent.press(screen.getByText("마감일시 설정"));
      await fireEvent.press(screen.getByText("마감일시 피커 열기"));
      expect(screen.getByText("마감일시 피커 열림")).toBeTruthy();
      await setFocused(false);
      await setFocused(true);
      expect(screen.getByText("마감일시 피커 열기")).toBeTruthy();
      expect(screen.getByText("마감일시 값: 2026-11-10T01:00:00.000Z")).toBeTruthy();
      expect(screen.getByDisplayValue("쓰던 할 일")).toBeTruthy();
    });

    it("저장에 성공하면 막기를 푼 뒤에 닫는다", async () => {
      mockMutateAsync.mockResolvedValue("id");
      let flagAtGoBack: boolean | undefined;
      mockGoBack.mockImplementation(() => {
        flagAtGoBack = mockPreventFlag;
      });
      await renderForm();
      await typeTitle("저장할 할 일");
      await fireEvent.press(screen.getByText("추가"));
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(flagAtGoBack).toBe(false);
    });
  });
});
