import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import TodayPage from '../todayPage'
import { useTodayTodos } from '../../hooks/useTodayTodos'
import { useGetTodos } from '@/features/todo/hooks'
import type { Todo } from '@/features/todo/types/todo.type'
import type { UseTodayTodosResult } from '../../hooks/useTodayTodos'

vi.mock('@/shared/lib/firebase', () => ({
  auth: { currentUser: null },
  googleProvider: {},
}))

vi.mock('@/shared/lib/firestore', () => ({
  db: {},
}))

vi.mock('../../hooks/useTodayTodos', () => ({
  useTodayTodos: vi.fn(),
}))

// 놓친 일 섹션의 옮기기 버튼이 쓰는 훅. 이 파일은 옮기기를 검증하지 않으므로 Firestore 쓰기 경로를 끊는다.
vi.mock('@/features/todo/hooks/useMoveTodosToToday', () => ({
  useMoveTodosToToday: () => ({ move: vi.fn(), isPending: false }),
}))

vi.mock('@/features/todo/hooks', () => ({
  useGetTodos: vi.fn(),
}))

vi.mock('@/features/todo/components/todoForm/todoForm', () => ({
  default: ({
    initialDueAt,
    initialStartDate,
    onClose,
  }: {
    initialDueAt?: string
    initialStartDate?: string
    onClose: () => void
  }) => (
    <div>
      <span>할 일 폼</span>
      <span>초기 마감일: {initialDueAt ?? '없음'}</span>
      <span>초기 시작일: {initialStartDate ?? '없음'}</span>
      <button onClick={onClose}>폼 닫기</button>
    </div>
  ),
}))

// 빠른 입력칸은 자체 테스트가 있으므로 여기서는 렌더 여부만 확인한다.
vi.mock('../../components/quickAddInput', () => ({
  default: ({ dateKey }: { dateKey: string }) => (
    <input aria-label="빠른 할 일 추가" data-date-key={dateKey} />
  ),
}))

// TodayItemSkeleton은 접근성 텍스트가 없는 순수 시각적 컴포넌트라
// 로딩 상태를 명확히 식별할 수 있도록 마커로 교체하고, 나머지 shared export는 실제 구현을 사용한다.
vi.mock('@/shared', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared')>()
  return {
    ...actual,
    TodayItemSkeleton: () => <div>로딩 스켈레톤</div>,
  }
})

const makeTodo = (overrides: Partial<Todo> = {}): Todo => ({
  id: 'todo-1',
  userId: 'user-1',
  title: '테스트 할 일',
  status: 'todo',
  priority: 'medium',
  startAt: null,
  dueAt: null,
  doneAt: null,
  parentId: null,
  order: 0,
  recurrence: null,
  recurrenceId: null,
  createdAt: '2026-07-31T00:00:00.000Z',
  updatedAt: '2026-07-31T00:00:00.000Z',
  ...overrides,
})

const makeTodayTodosResult = (
  overrides: Partial<UseTodayTodosResult> = {},
): UseTodayTodosResult => ({
  dateKind: 'today',
  missedTodos: [],
  inProgressTodos: [],
  doneTodos: [],
  doneCount: 0,
  totalCount: 0,
  markers: {},
  isLoading: false,
  isError: false,
  toggleDone: vi.fn(),
  ...overrides,
})

const refetch = vi.fn()

const renderPage = () => render(<MemoryRouter><TodayPage /></MemoryRouter>)

describe('TodayPage 컴포넌트', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 6, 31, 9, 0))
    vi.mocked(useGetTodos).mockReturnValue({
      refetch,
    } as unknown as ReturnType<typeof useGetTodos>)
    refetch.mockClear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('로딩 중이면 스켈레톤을 표시하고 목록/빈 상태는 표시하지 않아야 한다', () => {
    vi.mocked(useTodayTodos).mockReturnValue(
      makeTodayTodosResult({ isLoading: true }),
    )

    renderPage()

    expect(screen.getByText('로딩 스켈레톤')).toBeInTheDocument()
    expect(screen.queryByText('오늘 할 일이 없어요')).not.toBeInTheDocument()
  })

  it('에러 상태이면 에러 안내와 다시 시도 버튼을 표시해야 한다', () => {
    vi.mocked(useTodayTodos).mockReturnValue(
      makeTodayTodosResult({ isError: true }),
    )

    renderPage()

    expect(screen.getByText('할 일을 불러오지 못했어요')).toBeInTheDocument()
    expect(screen.getByText('다시 시도')).toBeInTheDocument()
  })

  it('다시 시도 버튼 클릭 시 refetch가 호출되어야 한다', () => {
    vi.mocked(useTodayTodos).mockReturnValue(
      makeTodayTodosResult({ isError: true }),
    )

    renderPage()
    fireEvent.click(screen.getByText('다시 시도'))

    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it('할 일이 없으면 빈 상태 안내를 표시해야 한다', () => {
    vi.mocked(useTodayTodos).mockReturnValue(makeTodayTodosResult())

    renderPage()

    expect(screen.getByText('오늘 할 일이 없어요')).toBeInTheDocument()
  })

  it('할 일이 없을 때 EmptyState 자체에는 더 이상 액션 버튼이 없어야 한다', () => {
    vi.mocked(useTodayTodos).mockReturnValue(makeTodayTodosResult())

    renderPage()

    expect(screen.queryByText('새 할 일 추가')).not.toBeInTheDocument()
  })

  it('할 일이 없어도 하단 고정 추가 버튼은 노출되어야 한다', () => {
    vi.mocked(useTodayTodos).mockReturnValue(makeTodayTodosResult())

    renderPage()

    expect(screen.getByText('할 일 추가')).toBeInTheDocument()
  })

  it('할 일이 있어도 하단 고정 추가 버튼이 계속 노출되어야 한다', () => {
    const inProgress = makeTodo({ id: 'p1', title: '진행 중 할 일' })
    vi.mocked(useTodayTodos).mockReturnValue(
      makeTodayTodosResult({ inProgressTodos: [inProgress], totalCount: 1 }),
    )

    renderPage()

    expect(screen.getByText('진행 중 할 일')).toBeInTheDocument()
    expect(screen.getByText('할 일 추가')).toBeInTheDocument()
  })

  it('로딩 중에도 하단 고정 추가 버튼은 노출되어야 한다', () => {
    vi.mocked(useTodayTodos).mockReturnValue(
      makeTodayTodosResult({ isLoading: true }),
    )

    renderPage()

    expect(screen.getByText('할 일 추가')).toBeInTheDocument()
  })

  it('에러 상태에서도 하단 고정 추가 버튼은 노출되어야 한다', () => {
    vi.mocked(useTodayTodos).mockReturnValue(
      makeTodayTodosResult({ isError: true }),
    )

    renderPage()

    expect(screen.getByText('할 일 추가')).toBeInTheDocument()
  })

  it('하단 고정 추가 버튼 클릭 시 할 일 추가 모달이 열려야 한다', () => {
    vi.mocked(useTodayTodos).mockReturnValue(makeTodayTodosResult())

    renderPage()
    fireEvent.click(screen.getByText('할 일 추가'))

    expect(screen.getByText('할 일 폼')).toBeInTheDocument()
  })

  it('하단 고정 추가 버튼 클릭 시 선택된 날짜가 시작일로만 전달되고 마감일은 비어 있어야 한다', () => {
    vi.mocked(useTodayTodos).mockReturnValue(makeTodayTodosResult())

    renderPage()
    fireEvent.click(screen.getByText('할 일 추가'))

    expect(screen.getByText('초기 시작일: 2026-07-31')).toBeInTheDocument()
    expect(screen.getByText('초기 마감일: 없음')).toBeInTheDocument()
  })

  it('오늘과 미래 날짜에는 빠른 입력칸이 보이고 지난 날짜에는 숨겨야 한다', () => {
    vi.mocked(useTodayTodos).mockReturnValue(makeTodayTodosResult({ dateKind: 'today' }))
    const { unmount } = renderPage()
    expect(screen.getByLabelText('빠른 할 일 추가')).toBeInTheDocument()
    unmount()

    vi.mocked(useTodayTodos).mockReturnValue(makeTodayTodosResult({ dateKind: 'future' }))
    const future = renderPage()
    expect(screen.getByLabelText('빠른 할 일 추가')).toBeInTheDocument()
    future.unmount()

    vi.mocked(useTodayTodos).mockReturnValue(makeTodayTodosResult({ dateKind: 'past' }))
    renderPage()
    expect(screen.queryByLabelText('빠른 할 일 추가')).not.toBeInTheDocument()
  })

  it('날짜 셀 클릭 후 하단 추가 버튼을 누르면 새로 선택된 날짜가 시작일로 전달되어야 한다', () => {
    vi.mocked(useTodayTodos).mockReturnValue(makeTodayTodosResult())

    renderPage()
    fireEvent.click(screen.getByLabelText('8월 1일 토요일, 일정 없음'))
    fireEvent.click(screen.getByText('할 일 추가'))

    expect(screen.getByText('초기 시작일: 2026-08-01')).toBeInTheDocument()
  })

  it('모달의 닫기 콜백 호출 시 모달이 닫혀야 한다', () => {
    vi.mocked(useTodayTodos).mockReturnValue(makeTodayTodosResult())

    renderPage()
    fireEvent.click(screen.getByText('할 일 추가'))
    expect(screen.getByText('할 일 폼')).toBeInTheDocument()

    fireEvent.click(screen.getByText('폼 닫기'))
    expect(screen.queryByText('할 일 폼')).not.toBeInTheDocument()
  })

  it('진행 중인 할 일이 있으면 "남은 일" 섹션에 표시해야 한다', () => {
    const inProgress = makeTodo({ id: 'p1', title: '진행 중 할 일' })
    vi.mocked(useTodayTodos).mockReturnValue(
      makeTodayTodosResult({
        inProgressTodos: [inProgress],
        totalCount: 1,
      }),
    )

    renderPage()

    expect(screen.getByText('남은 일')).toBeInTheDocument()
    expect(screen.getByText('진행 중 할 일')).toBeInTheDocument()
    expect(screen.queryByText('완료')).not.toBeInTheDocument()
  })

  it('완료된 할 일이 있으면 "완료" 섹션에 표시해야 한다', () => {
    const done = makeTodo({ id: 'd1', title: '완료된 할 일', status: 'done' })
    vi.mocked(useTodayTodos).mockReturnValue(
      makeTodayTodosResult({
        doneTodos: [done],
        doneCount: 1,
        totalCount: 1,
      }),
    )

    renderPage()

    expect(screen.getByText('완료')).toBeInTheDocument()
    expect(screen.getByText('완료된 할 일')).toBeInTheDocument()
    expect(screen.queryByText('남은 일')).not.toBeInTheDocument()
  })

  it('진행 중/완료 할 일이 모두 있으면 두 섹션을 모두 표시해야 한다', () => {
    const inProgress = makeTodo({ id: 'p1', title: '진행 중 할 일' })
    const done = makeTodo({ id: 'd1', title: '완료된 할 일', status: 'done' })
    vi.mocked(useTodayTodos).mockReturnValue(
      makeTodayTodosResult({
        inProgressTodos: [inProgress],
        doneTodos: [done],
        doneCount: 1,
        totalCount: 2,
      }),
    )

    renderPage()

    expect(screen.getByText('남은 일')).toBeInTheDocument()
    expect(screen.getByText('완료')).toBeInTheDocument()
  })

  it('체크박스 클릭 시 toggleDone이 해당 todo와 함께 호출되어야 한다', () => {
    const toggleDone = vi.fn()
    const inProgress = makeTodo({ id: 'p1', title: '체크할 할 일' })
    vi.mocked(useTodayTodos).mockReturnValue(
      makeTodayTodosResult({
        inProgressTodos: [inProgress],
        totalCount: 1,
        toggleDone,
      }),
    )

    renderPage()
    fireEvent.click(screen.getByRole('checkbox', { name: '체크할 할 일 완료 처리' }))

    expect(toggleDone).toHaveBeenCalledWith(inProgress)
  })

  it('완료 진행률(DailyProgress)에 doneCount/totalCount를 전달해야 한다', () => {
    const inProgress = makeTodo({ id: 'p1', title: '할 일 A' })
    const done = makeTodo({ id: 'd1', title: '할 일 B', status: 'done' })
    vi.mocked(useTodayTodos).mockReturnValue(
      makeTodayTodosResult({
        inProgressTodos: [inProgress],
        doneTodos: [done],
        doneCount: 1,
        totalCount: 2,
      }),
    )

    renderPage()

    expect(screen.getByText('1 / 2 완료')).toBeInTheDocument()
  })

  it('날짜 셀 클릭 시 useTodayTodos가 새로운 selectedDate로 재호출되어야 한다', () => {
    vi.mocked(useTodayTodos).mockReturnValue(makeTodayTodosResult())

    renderPage()

    // 오늘(2026-07-31) 기준 주간 스트립에서 8/1 셀 클릭
    fireEvent.click(screen.getByLabelText('8월 1일 토요일, 일정 없음'))

    const lastCallArgs = vi.mocked(useTodayTodos).mock.calls.at(-1)
    expect(lastCallArgs?.[0]).toBe('2026-08-01')
  })

  it('다음 버튼 클릭 시 windowStart가 7일 뒤로 이동해야 한다', () => {
    vi.mocked(useTodayTodos).mockReturnValue(makeTodayTodosResult())

    renderPage()
    fireEvent.click(screen.getByLabelText('다음 날짜'))

    const lastCallArgs = vi.mocked(useTodayTodos).mock.calls.at(-1)
    expect(lastCallArgs?.[1]).toBe('2026-08-07')
  })

  it('오늘이면 "놓친 일"·"남은 일"·"완료" 섹션을 모두 표시해야 한다', () => {
    vi.mocked(useTodayTodos).mockReturnValue(
      makeTodayTodosResult({
        missedTodos: [makeTodo({ id: 'm1', title: '놓친 것', dueAt: new Date(2026, 6, 30, 12, 0).toISOString() })],
        inProgressTodos: [makeTodo({ id: 'p1', title: '남은 것' })],
        doneTodos: [makeTodo({ id: 'd1', title: '끝낸 것', status: 'done' })],
        totalCount: 3,
      }),
    )
    renderPage()
    expect(screen.getByRole('heading', { name: '놓친 일' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '남은 일' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '완료' })).toBeInTheDocument()
  })

  it('지난 날짜면 미완료 섹션 제목이 "못 한 일"이고 "놓친 일"은 없어야 한다', () => {
    vi.mocked(useTodayTodos).mockReturnValue(
      makeTodayTodosResult({
        dateKind: 'past',
        inProgressTodos: [makeTodo({ id: 'p1', title: '못 한 것' })],
        totalCount: 1,
      }),
    )
    renderPage()
    expect(screen.getByRole('heading', { name: '못 한 일' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '놓친 일' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '남은 일' })).not.toBeInTheDocument()
  })

  it('미래 날짜면 "남은 일"을 표시해야 한다', () => {
    vi.mocked(useTodayTodos).mockReturnValue(
      makeTodayTodosResult({
        dateKind: 'future',
        inProgressTodos: [makeTodo({ id: 'p1', title: '앞으로' })],
        totalCount: 1,
      }),
    )
    renderPage()
    expect(screen.getByRole('heading', { name: '남은 일' })).toBeInTheDocument()
  })

  it('놓친 일만 있고 나머지가 비어도 빈 상태 문구는 보이지 않아야 한다', () => {
    vi.mocked(useTodayTodos).mockReturnValue(
      makeTodayTodosResult({
        missedTodos: [makeTodo({ id: 'm1', title: '놓친 것', dueAt: new Date(2026, 6, 30, 12, 0).toISOString() })],
      }),
    )
    renderPage()
    expect(screen.queryByText('오늘 할 일이 없어요')).not.toBeInTheDocument()
    expect(screen.getByText('놓친 것')).toBeInTheDocument()
  })

  describe('자정을 넘긴 채 화면을 열어 둔 경우', () => {
    const goPastMidnight = (event: 'focus' | 'visibilitychange') => {
      act(() => {
        vi.setSystemTime(new Date(2026, 7, 1, 0, 5))
        if (event === 'focus') window.dispatchEvent(new Event('focus'))
        else document.dispatchEvent(new Event('visibilitychange'))
      })
    }
    const selected = () => screen.getByLabelText('빠른 할 일 추가').getAttribute('data-date-key')

    it.each(['focus', 'visibilitychange'] as const)(
      '오늘을 보고 있었다면 %s 때 새 오늘로 옮겨 간다',
      (event) => {
        vi.setSystemTime(new Date(2026, 6, 31, 23, 55))
        vi.mocked(useTodayTodos).mockReturnValue(makeTodayTodosResult())
        renderPage()
        expect(selected()).toBe('2026-07-31')

        goPastMidnight(event)

        expect(selected()).toBe('2026-08-01')
        expect(vi.mocked(useTodayTodos).mock.calls.at(-1)).toEqual(['2026-08-01', '2026-08-01'])
      },
    )

    it('다른 날짜를 골라 둔 상태면 자정을 넘겨도 그대로 둔다', () => {
      vi.setSystemTime(new Date(2026, 6, 31, 23, 55))
      vi.mocked(useTodayTodos).mockReturnValue(makeTodayTodosResult())
      renderPage()
      fireEvent.click(screen.getByLabelText('8월 2일 일요일, 일정 없음'))
      expect(selected()).toBe('2026-08-02')

      goPastMidnight('focus')

      expect(selected()).toBe('2026-08-02')
    })
  })
})
