import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import koLocale from "@fullcalendar/core/locales/ko";
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useGetTodos, useUpdateTodoDueAt, TodoForm } from "@/features/todo";
import type { Todo } from "@/features/todo";
import type { EventInput, EventClickArg, EventContentArg, MoreLinkArg } from "@fullcalendar/core/index.js";
import type { DateClickArg } from "@fullcalendar/interaction";
import type { DatesSetArg, EventDropArg } from "@fullcalendar/core";
import {
  CalendarContainer,
  CalendarBody,
  DayDetailList,
  DayDetailItem,
  DayDetailButton,
  DayDetailBody,
  DayDetailStatic,
  DayDetailTitleRow,
  DayDetailTitle,
  DayDetailDate,
  DayDetailRecurrenceCaption,
  EventContentWrapper,
  EmptyMessage,
  ViewToggleRow,
  ViewSwitch,
  ViewButton,
  AddButton,
} from "./calendar.styles";
import { statusColors, type Status } from "../../../styles/statusColors";
import { BottomSheet, EmptyState, Modal, RecurrenceBadge, VisuallyHidden, useMediaQuery, useToast } from "@/shared";
import { AlertCircle, Plus, Repeat, CalendarDays, ChevronRight } from "lucide-react";
import styled, { keyframes } from "styled-components";
import * as Sentry from "@sentry/react";
import { colors } from "@/styles/colors";
import {
  isOverdue,
  getDropDates,
  readCalendarUrlState,
  writeCalendarUrlState,
  type CalendarView,
} from "../utils/calendarUtils";
import {
  filterUnsyncedEvents,
  formatGoogleEventTime,
  isDateInGoogleEventRange,
} from "@tododo/core/dist/calendarSync/index.js";
import { formatRecurrenceSummary } from "@/features/todo/utils/recurrenceSummary";
import { parseLocalDateOnly, toDateKey, toDateKeyFromISO } from "@/shared/utils/date";
import { isDateInTodoRange } from "@/shared/utils/dateRange";
import CalendarConnectionButton from "@/features/calendarIntegration/components/calendarConnectionButton";
import {
  useMarkCalendarConnected,
  useConfirmCalendarConnection,
  useGoogleCalendarEvents,
} from "@/features/calendarIntegration/hooks";
import type { CalendarVisibleRange } from "@/features/calendarIntegration/hooks";

const statusLabels: Record<Status, string> = {
  todo: "할 일",
  doing: "진행 중",
  done: "완료",
};

/**
 * 이벤트를 탭한 지점 아래의 날짜 칸(yyyy-MM-dd)을 찾는다.
 * 여러 날에 걸친 바는 시작일이 아니라 실제로 누른 칸이 사용자가 의도한 날짜다.
 *
 * - FC는 여러 날 바를 그 주 행에서 바가 시작하는 칸(td) 안에 그리므로, 그 시작 칸이
 *   조상으로서 elementsFromPoint 결과에 섞일 수 있다. 그래서 "첫 번째로 걸린 칸"이
 *   아니라 **탭 좌표를 실제 사각형으로 포함하는 칸**을 고른다.
 * - 키보드(Enter/Space)로 누르면 좌표가 0,0이라(detail === 0) 좌표 판정을 건너뛰고,
 *   이벤트 요소가 들어 있는 칸(그 주 행의 바 시작 칸)으로, 그것도 없으면 이벤트
 *   시작일로 대신한다. FC event.start는 로컬 게터로 읽어야 하므로 toDateKey를 쓴다.
 */
const DAY_CELL = ".fc-daygrid-day[data-date]";
const WEEKDAY_SHORT = ["일", "월", "화", "수", "목", "금", "토"] as const;
const getTappedDateKey = (info: EventClickArg): string => {
  const { clientX, clientY, detail } = info.jsEvent;
  const isPointerTap = detail > 0;
  const tappedCell =
    isPointerTap && typeof document.elementsFromPoint === "function"
      ? document.elementsFromPoint(clientX, clientY).find((el) => {
          if (!el.matches(DAY_CELL)) return false;
          const r = el.getBoundingClientRect();
          return clientX >= r.left && clientX < r.right && clientY >= r.top && clientY < r.bottom;
        })
      : undefined;
  const cell = tappedCell ?? info.el.closest(DAY_CELL);
  const dateKey = cell?.getAttribute("data-date");
  if (dateKey) return dateKey;
  return toDateKey(info.event.start ?? new Date());
};

const Calendar = () => {
  const calendarRef = useRef<FullCalendar>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const updateTodoDueAt = useUpdateTodoDueAt();
  const { data: todos, isLoading, isError } = useGetTodos();
  // FullCalendar가 datesSet으로 알려주는 실제 표시 범위. 구글 이벤트 오버레이가
  // 이 범위를 따라가야 지난달/다음달로 이동해도 구글 일정이 보인다.
  const [visibleRange, setVisibleRange] = useState<CalendarVisibleRange | null>(null);
  const { data: googleEvents } = useGoogleCalendarEvents(visibleRange);
  const [searchParams, setSearchParams] = useSearchParams();
  // 상세(/todo/:id)로 갔다가 뒤로 오면 다시 마운트된다 — 보던 기간·뷰·열린 시트를
  // URL에서 복원한다. 초기값으로만 읽고, 이후 변경은 아래 동기화 이펙트가 URL에 쓴다.
  const [initialUrlState] = useState(() => readCalendarUrlState(searchParams));
  const [selectedDate, setSelectedDate] = useState<string | null>(initialUrlState.sheetDate);
  const [isBottomSheetOpen, setIsBottomSheetOpen] = useState(initialUrlState.sheetDate != null);
  const [calendarView, setCalendarView] = useState<CalendarView>(initialUrlState.view);
  // 보던 기간의 시작일. 오늘이 들어 있는 기간이면 null(기본값이라 URL에 남기지 않는다)
  const [anchorDate, setAnchorDate] = useState<string | null>(initialUrlState.anchorDate);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isCreateSubmitting, setIsCreateSubmitting] = useState(false);
  const toast = useToast();
  // 이벤트 바가 제목 없는 6px 막대로 줄어드는 기준(calendar.styles의 media.mobile)과
  // 같아야 한다 — 제목이 보이는 너비에서까지 상세 이동을 막으면 안 된다.
  const isNarrowGrid = useMediaQuery("mobile");

  // setSearchParams(fn)의 prev는 렌더 시점 클로저의 값이라, 내비게이션이 반영되기 전에
  // 두 번 쓰면(예: OAuth 파라미터 삭제 직후 캘린더 상태 쓰기) 뒤의 쓰기가 앞의 변경을
  // 되돌린다. 마지막으로 쓴 값을 ref에 들고 그 위에 이어 쓴다.
  const latestParamsRef = useRef(searchParams);
  useEffect(() => {
    latestParamsRef.current = searchParams;
  }, [searchParams]);
  // 모든 쓰기는 replace — 달을 넘기거나 시트를 여닫을 때마다 히스토리가 쌓이면
  // 뒤로가기 한 번에 이전 페이지로 돌아가지 못한다.
  const updateSearchParams = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const next = new URLSearchParams(latestParamsRef.current);
      mutate(next);
      if (next.toString() === latestParamsRef.current.toString()) return;
      latestParamsRef.current = next;
      setSearchParams(next, { replace: true });
    },
    [setSearchParams],
  );
  const { markConnected } = useMarkCalendarConnected();
  const { confirm: confirmConnection } = useConfirmCalendarConnection();
  // setSearchParams로 파라미터를 지워도 라우터 내비게이션이라 비동기다 —
  // StrictMode 이중 실행이나 리마운트 시 같은 클로저의 searchParams를 다시
  // 읽어 토스트가 두 번 뜨므로, ref로 1회 처리를 보장한다(ref는 StrictMode
  // 이중 실행 사이에도 유지된다).
  const oauthCallbackHandledRef = useRef(false);

  useEffect(() => {
    if (oauthCallbackHandledRef.current) return;
    // calendarConfirm: 확인 단계 흐름(F-1). calendarConnected는 옛 즉시 저장 흐름으로 시작한
    // 연동(배포 전후에 걸친 경우)을 위해 남겨 둔다.
    const confirmCode = searchParams.get("calendarConfirm");
    const connected = searchParams.get("calendarConnected") === "1";
    const failed = searchParams.get("calendarError") === "1";
    if (!confirmCode && !connected && !failed) return;
    oauthCallbackHandledRef.current = true;

    // replace가 아니면 히스토리에 ?calendarConnected=1 항목이 남아, 뒤로가기 후
    // 새로고침하면 콜백 처리가 다시 실행된다.
    updateSearchParams((params) => {
      params.delete("calendarConfirm");
      params.delete("calendarConnected");
      params.delete("calendarError");
    });

    if (failed) {
      toast.error("연동 실패", "구글 캘린더 연동 중 오류가 생겼어요");
      return;
    }

    // OAuth 자체는 성공했어도 Firestore에 연동 상태를 못 쓰면 동기화가 시작되지
    // 않는다 — 그 상태에서 성공 토스트를 띄우면 사용자는 "됐다"고 믿게 되므로
    // 쓰기 성공을 확인한 뒤에만 띄운다.
    (async () => {
      if (confirmCode) {
        // 토큰은 Worker가 이 확인을 받아야 저장한다 — 확인 전에 연동 상태를 쓰면 토큰 없이
        // "연동됨"으로 보인다.
        let result: Awaited<ReturnType<typeof confirmConnection>>;
        try {
          result = await confirmConnection(confirmCode);
        } catch (error) {
          console.error("캘린더 연동 확인 실패:", error);
          Sentry.captureException(error);
          toast.error("연동 실패", "구글 캘린더 연동 중 오류가 생겼어요");
          return;
        }
        if (result === "mismatch") {
          toast.error("연동하지 않았어요", "다른 계정에서 시작한 연동 요청이에요. 이 계정에서 다시 연결해 주세요");
          return;
        }
        if (result === "expired") {
          toast.error("연동 실패", "연동 시간이 지났어요. 다시 연결해 주세요");
          return;
        }
      }
      try {
        await markConnected();
        // ToDoDo가 알림을 보내는 일정은 구글 기본 알림을 끈다(calendar-proxy toGoogleEventBody)
        // — 두 번 오지 않게. 구글 알림에 기대던 사용자가 놓치지 않도록 여기서 알린다. 알림
        // 권한을 막은 경우까지 "보낸다"고 단정하지 않게 "설정대로"라고 쓴다.
        toast.success("연동 완료", "할 일이 구글 캘린더에도 보여요. 알림은 ToDoDo 알림 설정대로 받아요");
      } catch (error) {
        console.error("캘린더 연동 상태 저장 실패:", error);
        Sentry.captureException(error);
        toast.error("연동 상태 저장 실패", "구글 캘린더를 다시 연결해주세요");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 읽기 전용으로 겹쳐 보여줄 구글 이벤트. ToDoDo가 이미 만든(googleEventId로
  // 링크된) 이벤트는 같은 Todo가 두 번 보이지 않도록 뺀다. 격자와 날짜 바텀시트가
  // 같은 목록을 써야 칸에 보이는 것과 시트 목록이 어긋나지 않는다.
  const overlayGoogleEvents = useMemo(() => {
    return filterUnsyncedEvents(googleEvents ?? [], todos ?? []);
  }, [todos, googleEvents]);

  const events = useMemo(() => {
    const todoEvents = todos
      ?.filter((todo: Todo) => !!todo.startAt || !!todo.dueAt)
      .map((todo: Todo) => {
        const overdue = isOverdue(todo);

        // FullCalendar all-day 형식 (date-only 문자열)
        // end는 배타적이므로 dueAt 다음 날로 설정해야 dueAt 당일이 표시됨
        // 구버전 생성 경로가 시작일 미입력을 null이 아닌 ""로 저장한 문서가 있어
        // ??(null만 거름) 대신 ||로 falsy를 함께 걸러야 한다. ""가 시작일로
        // 넘어가면 FC가 이벤트를 통째로 버려 캘린더에서 사라진다.
        const startSrc = todo.startAt || todo.dueAt || null;
        const startDate = startSrc ? toDateKeyFromISO(startSrc) : null;
        let endDate: string | null = null;
        if (todo.startAt && todo.dueAt) {
          const [y, mo, d] = toDateKeyFromISO(todo.dueAt).split("-").map(Number);
          endDate = toDateKey(new Date(y, mo - 1, d + 1));
        }

        return {
          id: todo.id,
          title: todo.title,
          start: startDate,
          end: endDate,
          // danger.main 위의 흰 글자는 3.9:1이라 읽기 어렵다. 삭제 버튼과 같은 진한 빨강을 쓴다.
          color: overdue
            ? colors.danger.text
            : (statusColors[todo.status as Status]?.main ?? statusColors.todo.main),
          // 반복 인스턴스는 드래그로 dueAt을 바꾸면 "시리즈 전체 수정" 정책(확인 모달,
          // 날짜 중복 방지)을 모두 우회해 단일 문서만 어긋나게 되므로 드래그를 막는다.
          // 날짜를 바꾸려면 반드시 폼을 통한 시리즈 수정 플로우를 거쳐야 한다.
          editable: todo.recurrenceId == null,
          extendedProps: {
            status: todo.status,
            overdue,
            isRecurring: todo.recurrenceId != null,
            source: "todo" as const,
          },
        };
      }) ?? [];

    const googleOnlyEvents = overlayGoogleEvents.map((event) => ({
        id: `google-${event.id}`,
        title: event.title,
        start: event.start,
        end: event.end,
        color: colors.text.secondary,
        editable: false,
        extendedProps: {
          status: "todo" as const,
          overdue: false,
          isRecurring: false,
          source: "google" as const,
        },
      }));

    return [...todoEvents, ...googleOnlyEvents];
  }, [todos, overlayGoogleEvents]);

  const renderEventContent = useCallback((arg: EventContentArg) => (
    <EventContentWrapper>
      {arg.event.extendedProps.source === "google" ? (
        <CalendarDays size={10} color={colors.brand.onStrong} aria-hidden="true" />
      ) : (
        arg.event.extendedProps.isRecurring && (
          <Repeat size={10} color={colors.brand.onStrong} aria-hidden="true" />
        )
      )}
      <span>{arg.event.title}</span>
    </EventContentWrapper>
  ), []);

  const selectedDateTodos = useMemo(() => {
    if (!selectedDate || !todos) return [];

    // selectedDate는 "YYYY-MM-DD" — 격자(events)와 동일한 range 포함 판정
    // (`isDateInTodoRange`, today 화면과 공유)을 써야 셀에 보이는 항목과 바텀시트
    // 목록이 어긋나지 않는다.
    return todos.filter((todo: Todo) => isDateInTodoRange(selectedDate, todo));
  }, [selectedDate, todos]);

  // 격자에는 회색 바로 보이는데 시트에서 빠지면 그 바를 눌렀을 때 "할 일이 없습니다"가
  // 뜬다. 읽기 전용 표시만 하고 할 일로 가져오지는 않는다(양방향 연동은 하지 않기로 결정).
  const selectedDateGoogleEvents = useMemo(() => {
    if (!selectedDate) return [];
    return overlayGoogleEvents.filter((event) => isDateInGoogleEventRange(selectedDate, event));
  }, [selectedDate, overlayGoogleEvents]);

  // 날짜 바텀시트의 진입점은 셋(빈 칸 클릭, +N개, 좁은 화면의 이벤트 탭)이다 —
  // 여는 방식을 한 곳에 둬야 진입점마다 동작이 갈라지지 않는다.
  const openDaySheet = useCallback((dateKey: string) => {
    setSelectedDate(dateKey);
    setIsBottomSheetOpen(true);
  }, []);

  const handleDateClick = useCallback((info: DateClickArg) => {
    openDaySheet(info.dateStr);
  }, [openDaySheet]);

  const handleMoreLinkClick = useCallback((info: MoreLinkArg) => {
    // FC 마커 날짜는 UTC 필드에 달력 날짜를 담고 있으므로 UTC로 읽어야
    // 사용자 타임존과 무관하게 올바른 날짜가 된다
    openDaySheet(info.date.toISOString().slice(0, 10));
    // void 반환 시 FC 기본 팝오버가, 뷰 이름 문자열 반환 시 뷰 전환(zoomTo)이
    // 일어난다. 둘 다 막는 공식 반환값이 없어 truthy 비문자열을 반환한다
    return true as unknown as string;
  }, [openDaySheet]);

  const handleEventClick = useCallback((info: EventClickArg) => {
    // 모바일 격자의 이벤트 바는 제목이 보이지 않아 무엇을 누르는지 알 수 없다 —
    // 상세로 바로 보내지 않고 그 날짜 바텀시트를 띄워 목록에서 고르게 한다.
    // 구글 이벤트도 같은 칸을 누른 것이므로 동일하게 시트를 연다.
    if (isNarrowGrid) {
      openDaySheet(getTappedDateKey(info));
      return;
    }
    if (info.event.extendedProps.source === "google") return;
    navigate(`/todo/${info.event.id}`);
  }, [navigate, isNarrowGrid, openDaySheet]);

  const handleEventDrop = useCallback((info: EventDropArg) => {
    if (info.event.extendedProps.source === "google") {
      info.revert();
      return;
    }

    const todo = todos?.find((t: Todo) => t.id === info.event.id);
    if (!todo) {
      info.revert();
      return;
    }

    // 이벤트 자체에 editable: false를 부여해 두었지만, 방어적으로 한 번 더 막는다.
    // 반복 인스턴스는 단일 문서 드래그로 dueAt을 바꾸면 시리즈 수정 정책(확인 모달,
    // 날짜 중복 방지)을 우회하게 된다.
    if (todo.recurrenceId) {
      info.revert();
      toast.error(
        "변경 불가",
        "반복 할 일의 날짜는 드래그로 바꿀 수 없어요. 수정 화면에서 변경해주세요",
      );
      return;
    }

    const { newDueAt, newStartAt } = getDropDates(
      info.event.start,
      info.event.end,
      todo.startAt,
    );

    updateTodoDueAt.mutate(
      { id: todo.id, dueAt: newDueAt, startAt: newStartAt },
      {
        onError: () => {
          info.revert();
          toast.error("저장 실패", "할 일 날짜 변경 중 오류가 생겼어요");
        },
      }
    );
  }, [todos, updateTodoDueAt, toast]);

  useEffect(() => {
    if (calendarRef.current) {
      calendarRef.current.getApi().changeView(calendarView);
    }
  }, [calendarView]);

  // FC view.currentStart/End는 로컬 자정 Date라 로컬 게터(toDateKey)로 읽는다.
  // 오늘이 들어 있는 기간은 기본값이므로 URL에 남기지 않는다.
  const handleDatesSet = useCallback((arg: DatesSetArg) => {
    setVisibleRange({ start: arg.start.toISOString(), end: arg.end.toISOString() });
    const start = toDateKey(arg.view.currentStart);
    const end = toDateKey(arg.view.currentEnd);
    const today = toDateKey(new Date());
    setAnchorDate(today >= start && today < end ? null : start);
  }, []);

  // URL 쓰기는 FC 콜백(datesSet은 FC 마운트 중에도 불린다) 안이 아니라 이펙트에서 한다 —
  // 라우터는 마운트가 끝나기 전의 navigate를 경고와 함께 무시한다. 마운트 시 한 번
  // 돌면서 잘못된 URL 값(없는 날짜·뷰)도 기본값으로 정리된다.
  useEffect(() => {
    updateSearchParams((params) =>
      writeCalendarUrlState(params, {
        anchorDate,
        view: calendarView,
        sheetDate: isBottomSheetOpen ? selectedDate : null,
      }),
    );
  }, [anchorDate, calendarView, isBottomSheetOpen, selectedDate, updateSearchParams]);

  useEffect(() => {
    if (!containerRef.current) return;

    const resizeObserver = new ResizeObserver(() => {
      if (calendarRef.current) {
        const calendarApi = calendarRef.current.getApi();
        calendarApi.updateSize();
      }
    });

    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
    };
  }, []);

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "";
    return new Date(dateStr).toLocaleDateString("ko-KR", {
      month: "short",
      day: "numeric",
    });
  };

  if (isLoading) {
    return (
      <LoadingWrapper>
        <Spinner />
      </LoadingWrapper>
    );
  }

  if (isError) {
    return (
      <EmptyState
        icon={AlertCircle}
        title="캘린더 데이터를 불러오지 못했어요"
        description="네트워크 연결을 확인하고 다시 시도해주세요"
      />
    );
  }

  return (
    <>
      <CalendarContainer ref={containerRef}>
        <ViewToggleRow role="group" aria-label="캘린더 뷰 전환">
          <ViewSwitch>
            <ViewButton
              onClick={() => setCalendarView("dayGridMonth")}
              aria-pressed={calendarView === "dayGridMonth"}
            >
              월간
            </ViewButton>
            <ViewButton
              onClick={() => setCalendarView("dayGridWeek")}
              aria-pressed={calendarView === "dayGridWeek"}
            >
              주간
            </ViewButton>
          </ViewSwitch>
          <CalendarConnectionButton />
        </ViewToggleRow>
        <CalendarBody>
          <FullCalendar
            ref={calendarRef}
            plugins={[dayGridPlugin, interactionPlugin]}
            /* 기본(en)이면 제목·요일·"today"·화면낭독 이름이 영어로 나온다(<html lang="ko">) */
            locale={koLocale}
            /* ko 로캘은 칸마다 "15일"을 붙인다 — 격자에선 숫자만으로 충분하고 모바일 칸이 좁다 */
            dayCellContent={(arg) => arg.dayNumberText.replace("일", "")}
            /* ko 로캘은 주간 보기에서도 "이전달/다음달"이라 읽힌다 — 보는 단위에 맞춘다 */
            buttonHints={{
              prev: (_text: string, unit: string) => (unit === "week" ? "이전 주" : "이전 달"),
              next: (_text: string, unit: string) => (unit === "week" ? "다음 주" : "다음 달"),
              today: (_text: string, unit: string) => (unit === "week" ? "이번 주" : "이번 달"),
            }}
            initialView={calendarView}
            /* 보던 기간이 기본값(null)이면 FC 기본(오늘)이 곧 그 기간이다 */
            initialDate={initialUrlState.anchorDate ?? undefined}
            events={events as EventInput[]}
            height="100%"
            displayEventTime={false}
            /* 기본(auto)이면 시각이 있는 하루짜리 일정(구글)만 배경 없는 "점+글자"로 그려져,
               모바일 6px 바에서 글자가 잘려 보이고 흰 아이콘도 묻힌다. 모두 바로 통일한다. */
            eventDisplay="block"
            dateClick={handleDateClick}
            datesSet={handleDatesSet}
            eventClick={handleEventClick}
            /* 높이 기반 자동(true)은 이벤트 바가 압축된 이 앱(특히 모바일 6px 바)에서는
               현실적인 건수(3~6건)로 임계치에 닿지 않아 +N개가 표시되지 않는다.
               디자인 스펙(최대 3개 + +N)대로 고정 상한을 사용한다.
               주간 뷰는 세로 공간이 충분하므로 높이 기반 자동을 유지한다. */
            dayMaxEvents={3}
            views={{
              dayGridWeek: {
                dayMaxEvents: true,
                /* ko 기본("12. 13. (일)")은 모바일 칸(약 54px)에서 세 줄로 꺾인다 — 요일과 날짜만 */
                dayHeaderContent: (arg) => `${WEEKDAY_SHORT[arg.date.getDay()]} ${arg.date.getDate()}`,
              },
            }}
            /* 기본 정렬(긴 이벤트 우선)은 기간 바가 상단 3개 슬롯을 독점해
               마감일만 있는 단일일 할 일이 전부 +N개 뒤로 숨는다.
               짧은 이벤트 우선으로 마감일 항목이 항상 해당 날짜에 노출되게 한다. */
            eventOrder="duration,start,title"
            moreLinkContent={(arg) => `+${arg.num}개`}
            moreLinkClick={handleMoreLinkClick}
            moreLinkHint={(num) => `할 일 ${num}개 더 보기`}
            eventContent={renderEventContent}
            editable={true}
            eventDrop={handleEventDrop}
            longPressDelay={1000}
          />
        </CalendarBody>
      </CalendarContainer>

      <BottomSheet
        isOpen={isBottomSheetOpen}
        onClose={() => setIsBottomSheetOpen(false)}
        title={selectedDate ? parseLocalDateOnly(selectedDate).toLocaleDateString("ko-KR", {
          year: "numeric",
          month: "long",
          day: "numeric",
        }) : ""}
      >
        {selectedDateTodos.length > 0 || selectedDateGoogleEvents.length > 0 ? (
          <DayDetailList>
            {selectedDateTodos.map((todo: Todo) => (
              <DayDetailItem
                key={todo.id}
                $color={isOverdue(todo) ? colors.danger.main : (statusColors[todo.status as Status]?.main ?? statusColors.todo.main)}
                $overdue={isOverdue(todo)}
              >
                {/* aria-label을 쓰면 상태·마감·반복 정보가 접근 이름에서 사라진다 —
                    보이는 텍스트를 이름으로 두고 "상세 보기"만 숨김 텍스트로 덧붙인다. */}
                <DayDetailButton
                  type="button"
                  $overdue={isOverdue(todo)}
                  onClick={() => navigate(`/todo/${todo.id}`)}
                >
                  <DayDetailBody>
                    <DayDetailTitleRow>
                      <DayDetailTitle>{todo.title}</DayDetailTitle>
                      {todo.recurrenceId != null && <RecurrenceBadge />}
                    </DayDetailTitleRow>
                    <DayDetailDate>
                      {statusLabels[todo.status as Status]}
                      {todo.startAt && ` · 시작: ${formatDate(todo.startAt)}`}
                      {todo.dueAt && ` · 마감: ${formatDate(todo.dueAt)}`}
                    </DayDetailDate>
                    {todo.recurrenceId != null && todo.recurrence && (
                      <DayDetailRecurrenceCaption>
                        {formatRecurrenceSummary(todo.recurrence, todo.dueAt)}
                      </DayDetailRecurrenceCaption>
                    )}
                    <VisuallyHidden> 상세 보기</VisuallyHidden>
                  </DayDetailBody>
                  <ChevronRight size={16} color={colors.text.secondary} aria-hidden="true" />
                </DayDetailButton>
              </DayDetailItem>
            ))}
            {/* 구글 이벤트는 읽기 전용 — 눌러도 이동하지 않으므로 버튼이 아닌 정적 행 */}
            {selectedDateGoogleEvents.map((event) => (
              <DayDetailItem key={`google-${event.id}`} $color={colors.text.secondary}>
                <DayDetailStatic>
                  <DayDetailBody>
                    <DayDetailTitleRow>
                      <DayDetailTitle>{event.title}</DayDetailTitle>
                      <CalendarDays size={14} color={colors.text.secondary} aria-hidden="true" />
                    </DayDetailTitleRow>
                    <DayDetailDate>구글 캘린더 · {formatGoogleEventTime(event.start, selectedDate ?? "")}</DayDetailDate>
                  </DayDetailBody>
                </DayDetailStatic>
              </DayDetailItem>
            ))}
          </DayDetailList>
        ) : (
          <EmptyMessage>이 날짜에 할 일이 없어요</EmptyMessage>
        )}
        <AddButton
          onClick={() => setIsCreateModalOpen(true)}
          aria-label={`${selectedDate ?? ""} 날짜에 새 할 일 추가`}
        >
          <Plus size={16} />
          이 날짜에 할 일 추가
        </AddButton>
      </BottomSheet>

      <Modal title="할 일 추가" isOpen={isCreateModalOpen} setIsOpen={setIsCreateModalOpen} disabled={isCreateSubmitting} submitLabel="추가">
        <TodoForm
          initialStartDate={selectedDate ?? undefined}
          onClose={() => setIsCreateModalOpen(false)}
          onSubmittingChange={setIsCreateSubmitting}
        />
      </Modal>
    </>
  );
};

const spin = keyframes`
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
`;

const LoadingWrapper = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  min-height: 200px;
`;

const Spinner = styled.div`
  width: 36px;
  height: 36px;
  border: 3px solid ${colors.border.tertiary};
  border-top-color: ${colors.brand.fill};
  border-radius: 50%;
  animation: ${spin} 0.8s linear infinite;
  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

export default Calendar;
