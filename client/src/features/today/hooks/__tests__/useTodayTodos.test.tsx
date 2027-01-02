import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { ToastProvider } from '@/shared/ui/toast/toastContext'
import { useTodayTodos } from '../useTodayTodos'
import type { Todo } from '@/features/todo/types/todo.type'

// Firebase 모킹
vi.mock('@/shared/lib/firebase', () => ({
  auth: {
    currentUser: { uid: 'test-user-id' },
  },
  googleProvider: {},
}))

vi.mock('@/shared/lib/firestore', () => ({
  db: {},
}))

// todoApi 모킹
vi.mock('@/features/todo/api', () => ({
  getTodos: vi.fn(),
  getTodoDetail: vi.fn(),
  createTodo: vi.fn(),
  editTodo: vi.fn(),
  deleteTodo: vi.fn(),
  createChildTodo: vi.fn(),
}))

const makeTodo = (overrides: Partial<Todo> = {}): Todo => ({
  id: 'todo-1',
  userId: 'test-user-id',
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
  createdAt: '2026-06-14T00:00:00.000Z',
  updatedAt: '2026-06-14T00:00:00.000Z',
  ...overrides,
})

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
      },
      mutations: {
        retry: false,
      },
    },
  })

  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  )

  return Wrapper
}

// 로컬 타임존 기준 2026-06-15(월) 특정 시각의 ISO 문자열 생성
const localISO = (y: number, m: number, d: number, h = 9, min = 0): string =>
  new Date(y, m - 1, d, h, min).toISOString()

describe('useTodayTodos 훅', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // waitFor가 내부적으로 실제 타이머에 의존하므로 shouldAdvanceTime으로
    // 가짜 타이머와 호환시킨다. 2026-06-15 (월요일) 09:00 기준 고정.
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 5, 15, 9, 0))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('selectedDate의 dueAt과 일치하는 todo만 골라 진행중/완료로 분리해야 한다', async () => {
    const { getTodos } = await import('@/features/todo/api')
    const mockTodos: Todo[] = [
      makeTodo({ id: '1', title: '오늘 할 일 1', dueAt: localISO(2026, 6, 15, 14) }),
      makeTodo({
        id: '2',
        title: '오늘 완료된 일',
        status: 'done',
        dueAt: localISO(2026, 6, 15, 10),
        doneAt: localISO(2026, 6, 15, 11),
      }),
      makeTodo({ id: '3', title: '내일 할 일', dueAt: localISO(2026, 6, 16, 9) }),
      makeTodo({ id: '4', title: '마감 없음', dueAt: null }),
    ]
    vi.mocked(getTodos).mockResolvedValue(mockTodos)

    const { result } = renderHook(() => useTodayTodos('2026-06-15', '2026-06-15'), {
      wrapper: createWrapper(),
    })

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    expect(result.current.inProgressTodos).toHaveLength(1)
    expect(result.current.inProgressTodos[0].id).toBe('1')
    expect(result.current.doneTodos).toHaveLength(1)
    expect(result.current.doneTodos[0].id).toBe('2')
    expect(result.current.totalCount).toBe(2)
    expect(result.current.doneCount).toBe(1)
  })

  // 기간(startAt~dueAt) 항목은 캘린더 화면과 동일하게 시작일~마감일 매일 노출되도록
  // 필터가 dueAt 단독 비교에서 range 포함 판정(`isDateInTodoRange`)으로 바뀌었다.
  describe('기간(startAt~dueAt) 항목 노출', () => {
    it('기간 중간 날짜에도 노출되어야 한다', async () => {
      const { getTodos } = await import('@/features/todo/api')
      const mockTodos: Todo[] = [
        makeTodo({
          id: 'period-1',
          title: '3일짜리 작업',
          startAt: localISO(2026, 6, 14, 9),
          dueAt: localISO(2026, 6, 16, 18),
        }),
      ]
      vi.mocked(getTodos).mockResolvedValue(mockTodos)

      const { result } = renderHook(() => useTodayTodos('2026-06-15', '2026-06-15'), {
        wrapper: createWrapper(),
      })

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false)
      })

      // 2026-06-15는 시작일(06-14)과 마감일(06-16) 사이의 중간 날짜
      expect(result.current.inProgressTodos.map((t) => t.id)).toContain('period-1')
    })

    it('기간의 시작일과 마감일 당일에도 노출되어야 한다', async () => {
      const { getTodos } = await import('@/features/todo/api')
      const mockTodos: Todo[] = [
        makeTodo({
          id: 'period-1',
          startAt: localISO(2026, 6, 14, 9),
          dueAt: localISO(2026, 6, 16, 18),
        }),
      ]
      vi.mocked(getTodos).mockResolvedValue(mockTodos)

      const startResult = renderHook(() => useTodayTodos('2026-06-14', '2026-06-14'), {
        wrapper: createWrapper(),
      })
      await waitFor(() => expect(startResult.result.current.isLoading).toBe(false))
      expect(startResult.result.current.inProgressTodos.map((t) => t.id)).toContain('period-1')

      const endResult = renderHook(() => useTodayTodos('2026-06-16', '2026-06-16'), {
        wrapper: createWrapper(),
      })
      await waitFor(() => expect(endResult.result.current.isLoading).toBe(false))
      expect(endResult.result.current.inProgressTodos.map((t) => t.id)).toContain('period-1')
    })

    it('기간 범위 밖 날짜에는 노출되지 않아야 한다', async () => {
      const { getTodos } = await import('@/features/todo/api')
      const mockTodos: Todo[] = [
        makeTodo({
          id: 'period-1',
          startAt: localISO(2026, 6, 14, 9),
          dueAt: localISO(2026, 6, 16, 18),
        }),
      ]
      vi.mocked(getTodos).mockResolvedValue(mockTodos)

      const { result } = renderHook(() => useTodayTodos('2026-06-17', '2026-06-17'), {
        wrapper: createWrapper(),
      })

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false)
      })

      expect(result.current.inProgressTodos.map((t) => t.id)).not.toContain('period-1')
      expect(result.current.totalCount).toBe(0)
    })

    it('startAt만 있고 dueAt이 없으면 시작일에만 노출되어야 한다(캘린더와 동일 정책)', async () => {
      const { getTodos } = await import('@/features/todo/api')
      const mockTodos: Todo[] = [
        makeTodo({ id: 'start-only', startAt: localISO(2026, 6, 15, 9), dueAt: null }),
      ]
      vi.mocked(getTodos).mockResolvedValue(mockTodos)

      const onDate = renderHook(() => useTodayTodos('2026-06-15', '2026-06-15'), {
        wrapper: createWrapper(),
      })
      await waitFor(() => expect(onDate.result.current.isLoading).toBe(false))
      expect(onDate.result.current.inProgressTodos.map((t) => t.id)).toContain('start-only')

      const otherDate = renderHook(() => useTodayTodos('2026-06-16', '2026-06-16'), {
        wrapper: createWrapper(),
      })
      await waitFor(() => expect(otherDate.result.current.isLoading).toBe(false))
      expect(otherDate.result.current.inProgressTodos.map((t) => t.id)).not.toContain('start-only')
    })

    it('dueAt만 있고 startAt이 없으면 마감일에만 노출되어야 한다(단일 마감일 항목, 기존 동작)', async () => {
      const { getTodos } = await import('@/features/todo/api')
      const mockTodos: Todo[] = [
        makeTodo({ id: 'due-only', startAt: null, dueAt: localISO(2026, 6, 15, 9) }),
      ]
      vi.mocked(getTodos).mockResolvedValue(mockTodos)

      const onDate = renderHook(() => useTodayTodos('2026-06-15', '2026-06-15'), {
        wrapper: createWrapper(),
      })
      await waitFor(() => expect(onDate.result.current.isLoading).toBe(false))
      expect(onDate.result.current.inProgressTodos.map((t) => t.id)).toContain('due-only')

      const otherDate = renderHook(() => useTodayTodos('2026-06-14', '2026-06-14'), {
        wrapper: createWrapper(),
      })
      await waitFor(() => expect(otherDate.result.current.isLoading).toBe(false))
      expect(otherDate.result.current.inProgressTodos.map((t) => t.id)).not.toContain('due-only')
    })

    it('startAt/dueAt이 모두 없으면 어떤 날짜에도 노출되지 않아야 한다', async () => {
      const { getTodos } = await import('@/features/todo/api')
      const mockTodos: Todo[] = [makeTodo({ id: 'no-date', startAt: null, dueAt: null })]
      vi.mocked(getTodos).mockResolvedValue(mockTodos)

      const { result } = renderHook(() => useTodayTodos('2026-06-15', '2026-06-15'), {
        wrapper: createWrapper(),
      })

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false)
      })

      expect(result.current.totalCount).toBe(0)
    })
  })

  it('완료 목록은 doneAt 기준 내림차순으로 정렬되어야 한다', async () => {
    const { getTodos } = await import('@/features/todo/api')
    const mockTodos: Todo[] = [
      makeTodo({
        id: 'older',
        status: 'done',
        dueAt: localISO(2026, 6, 15, 10),
        doneAt: localISO(2026, 6, 15, 9),
      }),
      makeTodo({
        id: 'newer',
        status: 'done',
        dueAt: localISO(2026, 6, 15, 10),
        doneAt: localISO(2026, 6, 15, 12),
      }),
    ]
    vi.mocked(getTodos).mockResolvedValue(mockTodos)

    const { result } = renderHook(() => useTodayTodos('2026-06-15', '2026-06-15'), {
      wrapper: createWrapper(),
    })

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    expect(result.current.doneTodos.map((t) => t.id)).toEqual(['newer', 'older'])
  })

  it('해당 날짜에 todo가 없으면 markers는 "none"이어야 한다', async () => {
    const { getTodos } = await import('@/features/todo/api')
    vi.mocked(getTodos).mockResolvedValue([])

    const { result } = renderHook(() => useTodayTodos('2026-06-15', '2026-06-15'), {
      wrapper: createWrapper(),
    })

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    expect(result.current.markers['2026-06-15']).toBe('none')
    // 일~토 7일 모두 키가 존재해야 한다
    expect(Object.keys(result.current.markers)).toHaveLength(7)
  })

  it('마감일이 있고 초과되지 않았으면 markers는 "normal"이어야 한다', async () => {
    const { getTodos } = await import('@/features/todo/api')
    const mockTodos: Todo[] = [
      makeTodo({ id: '1', dueAt: localISO(2026, 6, 17, 14) }), // 화 다음날(수), 2일 후
    ]
    vi.mocked(getTodos).mockResolvedValue(mockTodos)

    const { result } = renderHook(() => useTodayTodos('2026-06-15', '2026-06-15'), {
      wrapper: createWrapper(),
    })

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    expect(result.current.markers['2026-06-17']).toBe('normal')
  })

  it('마감 초과(getDaysLeft <= 0)인 todo가 있으면 markers는 "danger"여야 한다', async () => {
    const { getTodos } = await import('@/features/todo/api')
    const mockTodos: Todo[] = [
      makeTodo({ id: '1', dueAt: localISO(2026, 6, 15, 8) }), // 오늘 08:00, 현재(09:00) 기준 이미 지남
    ]
    vi.mocked(getTodos).mockResolvedValue(mockTodos)

    const { result } = renderHook(() => useTodayTodos('2026-06-15', '2026-06-15'), {
      wrapper: createWrapper(),
    })

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    expect(result.current.markers['2026-06-15']).toBe('danger')
  })

  it('마커는 windowStart 기준 7일 범위만 포함해야 한다', async () => {
    const { getTodos } = await import('@/features/todo/api')
    vi.mocked(getTodos).mockResolvedValue([])

    const { result } = renderHook(() => useTodayTodos('2026-06-15', '2026-06-15'), {
      wrapper: createWrapper(),
    })

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    const keys = Object.keys(result.current.markers).sort()
    expect(keys).toEqual([
      '2026-06-15',
      '2026-06-16',
      '2026-06-17',
      '2026-06-18',
      '2026-06-19',
      '2026-06-20',
      '2026-06-21',
    ])
  })

  it('windowStart와 selectedDate가 다를 때 markers는 windowStart 기준으로 계산되어야 한다', async () => {
    const { getTodos } = await import('@/features/todo/api')
    const mockTodos: Todo[] = [
      makeTodo({ id: '1', dueAt: localISO(2026, 6, 22, 10) }), // 2026-06-22, windowStart 범위 내
      makeTodo({ id: '2', dueAt: localISO(2026, 6, 15, 10) }), // 2026-06-15, selectedDate이지만 windowStart 범위 밖
    ]
    vi.mocked(getTodos).mockResolvedValue(mockTodos)

    const { result } = renderHook(
      () => useTodayTodos('2026-06-15', '2026-06-22'),
      { wrapper: createWrapper() },
    )

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    const keys = Object.keys(result.current.markers).sort()
    // windowStart(2026-06-22)부터 7일: 06-22 ~ 06-28
    expect(keys).toEqual([
      '2026-06-22',
      '2026-06-23',
      '2026-06-24',
      '2026-06-25',
      '2026-06-26',
      '2026-06-27',
      '2026-06-28',
    ])
    expect(result.current.markers['2026-06-22']).toBe('normal')
    // selectedDate(06-15)는 범위 밖이므로 markers에 없음
    expect(result.current.markers['2026-06-15']).toBeUndefined()
  })

  it('toggleDone 호출 시 미완료 todo를 done으로 변경하고 doneAt을 세팅해야 한다', async () => {
    const { getTodos, editTodo } = await import('@/features/todo/api')
    const todo = makeTodo({ id: '1', status: 'todo', dueAt: localISO(2026, 6, 15, 14) })
    vi.mocked(getTodos).mockResolvedValue([todo])
    vi.mocked(editTodo).mockResolvedValue(todo)

    const { result } = renderHook(() => useTodayTodos('2026-06-15', '2026-06-15'), {
      wrapper: createWrapper(),
    })

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    act(() => {
      result.current.toggleDone(todo)
    })

    await waitFor(() => {
      expect(vi.mocked(editTodo)).toHaveBeenCalled()
    })

    const [calledTodo] = vi.mocked(editTodo).mock.calls[0]
    expect(calledTodo.status).toBe('done')
    expect(calledTodo.doneAt).not.toBeNull()
  })

  it('toggleDone 호출 시 완료된 todo를 todo로 되돌리고 doneAt을 null로 세팅해야 한다', async () => {
    const { getTodos, editTodo } = await import('@/features/todo/api')
    const todo = makeTodo({
      id: '1',
      status: 'done',
      dueAt: localISO(2026, 6, 15, 14),
      doneAt: localISO(2026, 6, 15, 15),
    })
    vi.mocked(getTodos).mockResolvedValue([todo])
    vi.mocked(editTodo).mockResolvedValue(todo)

    const { result } = renderHook(() => useTodayTodos('2026-06-15', '2026-06-15'), {
      wrapper: createWrapper(),
    })

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })

    act(() => {
      result.current.toggleDone(todo)
    })

    await waitFor(() => {
      expect(vi.mocked(editTodo)).toHaveBeenCalled()
    })

    const [calledTodo] = vi.mocked(editTodo).mock.calls[0]
    expect(calledTodo.status).toBe('todo')
    expect(calledTodo.doneAt).toBeNull()
  })

  // 놓친 일: 오늘 화면에서만 계산하고, 오늘 끝낸 놓친 일은 완료·진행률에 합산한다.
  describe('놓친 일 / 오늘 끝낸 놓친 일', () => {
    const load = async (todos: Todo[], selected: string) => {
      const { getTodos } = await import('@/features/todo/api')
      vi.mocked(getTodos).mockResolvedValue(todos)
      const hook = renderHook(() => useTodayTodos(selected, selected), {
        wrapper: createWrapper(),
      })
      await waitFor(() => expect(hook.result.current.isLoading).toBe(false))
      return hook
    }

    it('오늘: 마감이 어제인 미완료는 missedTodos에만 있고 진행 목록·totalCount에는 없다', async () => {
      const { result } = await load(
        [makeTodo({ id: 'm1', dueAt: localISO(2026, 6, 14, 18) })],
        '2026-06-15',
      )
      expect(result.current.dateKind).toBe('today')
      expect(result.current.missedTodos.map((t) => t.id)).toEqual(['m1'])
      expect(result.current.inProgressTodos).toHaveLength(0)
      expect(result.current.totalCount).toBe(0)
    })

    it('오늘: 놓친 일은 기준 날짜 내림차순(최근 것부터)이다', async () => {
      const { result } = await load(
        [
          makeTodo({ id: 'old', dueAt: localISO(2026, 6, 10, 18) }),
          makeTodo({ id: 'recent', dueAt: localISO(2026, 6, 14, 18) }),
        ],
        '2026-06-15',
      )
      expect(result.current.missedTodos.map((t) => t.id)).toEqual(['recent', 'old'])
    })

    it('오늘: 어제 시작해 오늘 걸친 기간 일정은 범위 안이므로 놓친 일이 아니다', async () => {
      const { result } = await load(
        [
          makeTodo({
            id: 'p',
            startAt: localISO(2026, 6, 14, 9),
            dueAt: localISO(2026, 6, 16, 18),
          }),
        ],
        '2026-06-15',
      )
      expect(result.current.missedTodos).toHaveLength(0)
      expect(result.current.inProgressTodos.map((t) => t.id)).toEqual(['p'])
    })

    it('오늘: 오늘 끝낸 놓친 일은 doneTodos에 들어가고 doneCount·totalCount가 각각 +1이다', async () => {
      const { result } = await load(
        [
          makeTodo({
            id: 'd1',
            status: 'done',
            dueAt: localISO(2026, 6, 14, 18),
            doneAt: localISO(2026, 6, 15, 8),
          }),
        ],
        '2026-06-15',
      )
      expect(result.current.doneTodos.map((t) => t.id)).toEqual(['d1'])
      expect(result.current.doneCount).toBe(1)
      expect(result.current.totalCount).toBe(1)
      expect(result.current.missedTodos).toHaveLength(0)
    })

    it('오늘: 오늘 끝낸 지난 반복 회차는 완료·진행률에 합치지 않는다', async () => {
      const { result } = await load(
        [
          makeTodo({
            id: 'r1',
            status: 'done',
            recurrenceId: 'series-1',
            dueAt: localISO(2026, 6, 14, 18),
            doneAt: localISO(2026, 6, 15, 8),
          }),
        ],
        '2026-06-15',
      )
      expect(result.current.doneTodos).toHaveLength(0)
      expect(result.current.doneCount).toBe(0)
      expect(result.current.totalCount).toBe(0)
    })

    it('오늘: doneAt이 어제인 놓친 일은 doneTodos에 없다', async () => {
      const { result } = await load(
        [
          makeTodo({
            id: 'd2',
            status: 'done',
            dueAt: localISO(2026, 6, 13, 18),
            doneAt: localISO(2026, 6, 14, 20),
          }),
        ],
        '2026-06-15',
      )
      expect(result.current.doneTodos).toHaveLength(0)
      expect(result.current.doneCount).toBe(0)
      expect(result.current.totalCount).toBe(0)
    })

    it('오늘: 보관(overdueArchived)된 완료 항목은 합치지 않는다', async () => {
      const { result } = await load(
        [
          makeTodo({
            id: 'arch',
            status: 'done',
            overdueArchived: true,
            dueAt: localISO(2026, 6, 14, 18),
            doneAt: localISO(2026, 6, 15, 8),
          }),
        ],
        '2026-06-15',
      )
      expect(result.current.doneTodos).toHaveLength(0)
    })

    it('오늘: 오늘 끝낸 놓친 일은 범위 항목과 합쳐 doneAt 내림차순이다', async () => {
      const { result } = await load(
        [
          makeTodo({
            id: 'in-range',
            status: 'done',
            dueAt: localISO(2026, 6, 15, 10),
            doneAt: localISO(2026, 6, 15, 7),
          }),
          makeTodo({
            id: 'missed-done',
            status: 'done',
            dueAt: localISO(2026, 6, 14, 10),
            doneAt: localISO(2026, 6, 15, 8),
          }),
        ],
        '2026-06-15',
      )
      expect(result.current.doneTodos.map((t) => t.id)).toEqual(['missed-done', 'in-range'])
      expect(result.current.totalCount).toBe(2)
    })

    it('놓친 일을 체크했다가 풀면(done→todo, doneAt null) 다시 놓친 일로 돌아온다', async () => {
      const done = makeTodo({
        id: 'u',
        status: 'done',
        dueAt: localISO(2026, 6, 14, 18),
        doneAt: localISO(2026, 6, 15, 8),
      })
      const { getTodos } = await import('@/features/todo/api')
      vi.mocked(getTodos).mockResolvedValue([done])
      const hook = renderHook(() => useTodayTodos('2026-06-15', '2026-06-15'), {
        wrapper: createWrapper(),
      })
      await waitFor(() => expect(hook.result.current.doneTodos).toHaveLength(1))

      const { editTodo } = await import('@/features/todo/api')
      vi.mocked(editTodo).mockResolvedValue(done)
      vi.mocked(getTodos).mockResolvedValue([{ ...done, status: 'todo', doneAt: null }])
      act(() => hook.result.current.toggleDone(done))
      await waitFor(() => expect(hook.result.current.missedTodos.map((t) => t.id)).toEqual(['u']))
      expect(hook.result.current.doneTodos).toHaveLength(0)
    })

    it('어제를 선택하면 dateKind는 past이고 missedTodos는 비어 있다', async () => {
      const { result } = await load(
        [makeTodo({ id: 'm1', dueAt: localISO(2026, 6, 13, 18) })],
        '2026-06-14',
      )
      expect(result.current.dateKind).toBe('past')
      expect(result.current.missedTodos).toEqual([])
    })

    it('내일을 선택하면 dateKind는 future이다', async () => {
      const { result } = await load([], '2026-06-16')
      expect(result.current.dateKind).toBe('future')
      expect(result.current.missedTodos).toEqual([])
    })

    it('자정을 넘겨 다시 렌더하면 전날 시작만 있던 미완료가 놓친 일로 들어온다', async () => {
      // selectedDate는 '내일' 키로 고정한 채 시계만 자정 너머로 옮긴다. 호출부가 날짜를
      // 바꾸지 않아도 훅이 새 오늘 키로 판정을 다시 해야 한다.
      vi.setSystemTime(new Date(2026, 5, 15, 23, 55))
      const { getTodos } = await import('@/features/todo/api')
      vi.mocked(getTodos).mockResolvedValue([
        makeTodo({ id: 'mid', startAt: localISO(2026, 6, 15, 0, 0), dueAt: null }),
      ])
      const hook = renderHook(() => useTodayTodos('2026-06-16', '2026-06-16'), {
        wrapper: createWrapper(),
      })
      await waitFor(() => expect(hook.result.current.isLoading).toBe(false))
      expect(hook.result.current.dateKind).toBe('future')
      expect(hook.result.current.missedTodos).toHaveLength(0)

      vi.setSystemTime(new Date(2026, 5, 16, 0, 5))
      hook.rerender()
      expect(hook.result.current.dateKind).toBe('today')
      expect(hook.result.current.missedTodos.map((t) => t.id)).toEqual(['mid'])
    })

    it.each(['2026-06-14', '2026-06-16'])(
      '오늘이 아닌 날짜(%s)에서는 오늘 끝낸 놓친 일을 완료·진행률에 합치지 않는다',
      async (selected) => {
        const { result } = await load(
          [
            makeTodo({
              id: 'dm',
              status: 'done',
              dueAt: localISO(2026, 6, 13, 18),
              doneAt: localISO(2026, 6, 15, 8),
            }),
          ],
          selected,
        )
        expect(result.current.doneTodos).toHaveLength(0)
        expect(result.current.doneCount).toBe(0)
        expect(result.current.totalCount).toBe(0)
      },
    )
  })

  it('API 호출 실패 시 isError가 true여야 한다', async () => {
    const { getTodos } = await import('@/features/todo/api')
    vi.mocked(getTodos).mockRejectedValueOnce(new Error('Firestore 오류'))

    const { result } = renderHook(() => useTodayTodos('2026-06-15', '2026-06-15'), {
      wrapper: createWrapper(),
    })

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })
  })
})
