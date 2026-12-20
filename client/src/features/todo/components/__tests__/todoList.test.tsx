import { describe, it, expect, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { getDocs } from 'firebase/firestore'
import { ToastProvider } from '@/shared/ui/toast/toastContext'
import { setupUser } from '@/test/setupUser'
import TodoList from '../todoList'
import type { Todo } from '../../types/todo.type'

/**
 * 검색 입력은 300ms 디바운스(todoSearch.tsx) 뒤에 적용된다. 평소엔 입력이 끝나고 결과가 반영되기까지 약 410ms인데,
 * 테스트 파일 여러 개가 병렬로 도는 pre-commit 훅·CI 부하에서는 타이머와 렌더가 밀려 waitFor/findBy 기본 예산(1초)을
 * 넘기는 간헐 실패가 있었다. 검색어를 입력한 직후의 첫 대기에만 넉넉한 예산을 준다(조건이 맞으면 바로 끝난다).
 */
const SEARCH_APPLIED = { timeout: 3000 }

vi.mock('@/features/aiPlan/components/aiPlanModal', () => ({
  default: ({ onClose }: { onClose: () => void }) => (
    <div role="dialog" aria-label="AI로 계획">
      <button onClick={onClose}>stub 닫기</button>
    </div>
  ),
}))

vi.mock('@/shared/lib/firebase', () => ({
  auth: { currentUser: { uid: 'user-1' } },
  googleProvider: {},
}))

vi.mock('@/shared/lib/firestore', () => ({
  db: {},
}))

// Firestore 읽기 횟수를 세는 지점. 검색·필터가 읽기를 늘리지 않는지 여기서 본다.
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => ({})),
  addDoc: vi.fn(),
  getDocs: vi.fn(async () => ({ docs: [] })),
  doc: vi.fn(() => ({})),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  getDoc: vi.fn(),
  writeBatch: vi.fn(),
}))

// 삭제 mutation만 스텁하고 나머지 훅(URL 필터 등)은 실제 구현을 쓴다.
vi.mock('../../hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../hooks')>()),
  useDeleteTodo: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteRecurringSeries: () => ({ mutate: vi.fn(), isPending: false }),
}))

// Modal을 열었을 때(할 일 추가) TodoForm까지 렌더되면 그 자체의 훅 의존성이
// 딸려오므로, 이 테스트가 보려는 것(부모 리렌더 시 ChecklistRow로 내려가는 핸들러
// prop의 참조 안정성)과 무관한 실패 지점을 늘린다. 최소 스텁으로 대체한다.
vi.mock('../todoForm/todoForm', () => ({
  default: () => null,
}))

const moveMock = vi.fn()
vi.mock('../../hooks/useMoveTodosToToday', () => ({
  useMoveTodosToToday: () => ({ move: moveMock, isPending: false }),
}))

const rowCalls: Array<Record<string, unknown>> = []
vi.mock('../checklistRow', () => ({
  default: (props: Record<string, unknown>) => {
    rowCalls.push(props)
    return null
  },
}))

const makeTodo = (overrides: Partial<Todo> = {}): Todo => ({
  id: 'todo-1',
  userId: 'user-1',
  title: '프로젝트',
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

const renderTodoList = (todos: Todo[], initialEntry = '/') =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <TodoList todos={todos} />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )

const lastCallFor = (id: string) =>
  [...rowCalls]
    .reverse()
    .find((call) => (call.data as { todo: Todo }).todo.id === id)

// 마지막 렌더에서 화면에 나온 카드 id 목록
const lastRenderedIds = (count: number) =>
  rowCalls
    .slice(-count)
    .map((call) => (call.data as { todo: Todo }).todo.id)

describe('TodoList', () => {
  it('행 컴포넌트로 내려가는 핸들러 prop은 무관한 상태 변경(리렌더) 후에도 참조가 유지되어야 한다 (React.memo가 실제로 작동하려면 필요)', async () => {
    rowCalls.length = 0
    const user = setupUser()
    renderTodoList([makeTodo()])

    expect(rowCalls).toHaveLength(1)
    const before = rowCalls[0]

    // "할 일 추가"는 projectCards(따라서 행 목록)와는 무관한
    // 모달 오픈 상태(isOpen)만 바꾼다 — 이 리렌더에서도 핸들러 참조가 안 바뀌어야
    // memo가 불필요한 행 리렌더를 실제로 걸러낸다.
    await user.click(screen.getByRole('button', { name: '할 일 추가' }))

    expect(rowCalls.length).toBeGreaterThanOrEqual(2)
    const after = rowCalls[rowCalls.length - 1]

    expect(after.onOpen).toBe(before.onOpen)
    expect(after.onToggleExpand).toBe(before.onToggleExpand)
    expect(after.onEdit).toBe(before.onEdit)
    expect(after.onDelete).toBe(before.onDelete)
    expect(after.onAddChild).toBe(before.onAddChild)
  })

  it('하위 할 일이 있는 프로젝트를 삭제하려 하면 하위 할 일도 함께 삭제되고 되돌릴 수 없다고 알린다', async () => {
    rowCalls.length = 0
    renderTodoList([
      makeTodo({ id: 'todo-b', title: '이사 준비' }),
      makeTodo({ id: 'child-b1', title: '전입 신고', parentId: 'todo-b' }),
      makeTodo({ id: 'child-b2', title: '짐 싸기', parentId: 'todo-b' }),
    ])

    const { onDelete } = rowCalls[rowCalls.length - 1] as { onDelete: (id: string) => void }
    act(() => onDelete('todo-b'))

    expect(await screen.findByText(/하위 할 일 2개도 함께 삭제되고, 되돌릴 수 없어요/)).toBeInTheDocument()
  })

  it('한 프로젝트를 펼쳐도 다른 프로젝트의 data prop 참조는 바뀌지 않아야 한다 (memo가 실제로 걸러내려면 필요)', () => {
    rowCalls.length = 0
    const todoA = makeTodo({ id: 'todo-a', title: '프로젝트 A' })
    const todoB = makeTodo({ id: 'todo-b', title: '프로젝트 B' })
    renderTodoList([todoA, todoB])

    const findCall = (id: string) =>
      [...rowCalls]
        .reverse()
        .find((call) => (call.data as { todo: Todo }).todo.id === id)!

    const beforeA = findCall('todo-a')
    const beforeB = findCall('todo-b')
    expect(beforeA.isExpanded).toBe(false)
    expect(beforeB.isExpanded).toBe(false)

    const callCountBeforeToggle = rowCalls.length

    // 프로젝트 A의 펼치기 버튼을 누른 것과 동일한 효과 — ChecklistRow는
    // 스텁이라 실제 아이콘 클릭이 불가능하므로 캡처해둔 onToggleExpand를
    // 직접 호출해 재현한다.
    act(() => {
      ;(beforeA.onToggleExpand as (id: string) => void)('todo-a')
    })

    expect(rowCalls.length).toBeGreaterThan(callCountBeforeToggle)

    const afterA = findCall('todo-a')
    const afterB = findCall('todo-b')

    expect(afterA.isExpanded).toBe(true)
    expect(afterA.data).toBe(beforeA.data)

    expect(afterB.isExpanded).toBe(false)
    expect(afterB.data).toBe(beforeB.data)
  })

  describe('오늘로 옮기기 버튼', () => {
    const setup = () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0))
      moveMock.mockReset()
      rowCalls.length = 0
      const late1 = makeTodo({ id: 'late1', title: '지난 일 1', dueAt: new Date(2026, 11, 1, 9, 0).toISOString() })
      const late2 = makeTodo({ id: 'late2', title: '지난 일 2', dueAt: new Date(2026, 11, 2, 9, 0).toISOString() })
      const now = makeTodo({ id: 'now', title: '오늘 일', dueAt: new Date(2026, 11, 3, 18, 0).toISOString() })
      renderTodoList([late1, late2, now])
      return { late1, late2, now }
    }
    const rowAction = (id: string) =>
      (lastCallFor(id)!.rowAction as (t: Todo) => React.ReactNode)

    it('기한 지남 행에만 rowAction 버튼이 있고 누르면 그 할 일만 넘긴다', async () => {
      const { late1, now } = setup()
      try {
        expect(rowAction('now')(now)).toBeNull()
        render(<>{rowAction('late1')(late1)}</>)
        fireEvent.click(screen.getByRole('button', { name: '지난 일 1 오늘로 옮기기' }))
        expect(moveMock).toHaveBeenCalledWith([late1])
      } finally {
        vi.useRealTimers()
      }
    })

    it('구간 머리 버튼은 기한 지남 구간 전체를 넘기고 다른 구간 머리에는 없다', () => {
      const { late1, late2 } = setup()
      try {
        const buttons = screen.getAllByRole('button', { name: '모두 오늘로 옮기기' })
        expect(buttons).toHaveLength(1)
        // 버튼이 기한 지남 구간 머리에 붙어 있는지도 확인한다.
        const heading = screen.getByRole('heading', { level: 2, name: /기한 지남/ })
        expect(heading.parentElement).toContainElement(buttons[0])
        fireEvent.click(buttons[0])
        const passed = moveMock.mock.calls[0][0] as Todo[]
        expect(passed.map((t) => t.id).sort()).toEqual([late1.id, late2.id])
      } finally {
        vi.useRealTimers()
      }
    })

    it('검색어가 있으면 구간 머리 버튼은 숨기고 행 버튼은 그대로 둔다', async () => {
      const { late1 } = setup()
      try {
        expect(screen.getAllByRole('button', { name: '모두 오늘로 옮기기' })).toHaveLength(1)
        await setupUser().type(screen.getByPlaceholderText('할 일 검색...'), '지난 일 1')
        await waitFor(() => expect(document.body.textContent).toContain('검색 결과'), SEARCH_APPLIED)
        expect(screen.queryByRole('button', { name: '모두 오늘로 옮기기' })).toBeNull()
        render(<>{rowAction('late1')(late1)}</>)
        expect(screen.getByRole('button', { name: '지난 일 1 오늘로 옮기기' })).toBeInTheDocument()
      } finally {
        vi.useRealTimers()
      }
    })

    it('기한 지남이 없으면 버튼이 없다', () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0))
      try {
        renderTodoList([makeTodo({ id: 'now', dueAt: new Date(2026, 11, 3, 18, 0).toISOString() })])
        expect(screen.queryByRole('button', { name: '모두 오늘로 옮기기' })).toBeNull()
      } finally {
        vi.useRealTimers()
      }
    })
  })

  it('할 일을 시간 구간 머리 아래로 묶어 보여준다 (빈 구간은 없다)', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 3, 12, 0, 0))
    try {
      renderTodoList([
        makeTodo({ id: 'late', title: '지난 일', dueAt: new Date(2026, 11, 1, 9, 0).toISOString() }),
        makeTodo({ id: 'now', title: '오늘 일', dueAt: new Date(2026, 11, 3, 18, 0).toISOString() }),
        makeTodo({ id: 'none', title: '날짜 없는 일' }),
      ])
      const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
      expect(headings).toEqual(['기한 지남1', '오늘1', '날짜 없음1'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('화면을 연 채 자정을 넘기고 창에 돌아오면 구간을 다시 계산한다', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 3, 23, 50, 0))
    try {
      renderTodoList([
        makeTodo({ id: 'today', title: '오늘 일', dueAt: new Date(2026, 11, 3, 23, 55).toISOString() }),
      ])
      expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['오늘1'])

      vi.setSystemTime(new Date(2026, 11, 4, 0, 10, 0))
      act(() => {
        window.dispatchEvent(new Event('focus'))
      })
      expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['기한 지남1'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('AI로 계획 버튼을 누르면 AI 플랜 모달이 열리고 닫힌다', async () => {
    renderTodoList([makeTodo()])

    fireEvent.click(screen.getByRole('button', { name: 'AI로 계획' }))
    expect(await screen.findByRole('dialog', { name: 'AI로 계획' })).toBeInTheDocument()
    fireEvent.click(screen.getByText('stub 닫기'))
    expect(screen.queryByRole('dialog', { name: 'AI로 계획' })).not.toBeInTheDocument()
  })

  describe('검색·우선순위 필터 (받아온 todos를 거른다)', () => {
    const searchTodos = () => [
      makeTodo({ id: 'todo-a', title: '장보기', priority: 'high', order: 0 }),
      makeTodo({ id: 'todo-b', title: '이사 준비', order: 1 }),
      makeTodo({ id: 'child-b1', title: '전입 신고', parentId: 'todo-b' }),
      makeTodo({ id: 'child-b2', title: '짐 싸기', parentId: 'todo-b' }),
      makeTodo({ id: 'todo-c', title: '회의', description: '전입 서류 챙기기', order: 2 }),
    ]

    it('검색어를 입력해도 Firestore 읽기(getDocs)가 늘지 않는다', async () => {
      vi.mocked(getDocs).mockClear()
      const user = setupUser()
      renderTodoList(searchTodos())

      await user.type(screen.getByPlaceholderText('할 일 검색...'), '전입')
      // 디바운스(300ms)가 지나 검색이 실제로 적용될 때까지 기다린다
      await waitFor(() => expect(document.body.textContent).toContain('검색 결과'), SEARCH_APPLIED)
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50))
      })
      expect(getDocs).not.toHaveBeenCalled()
      expect(document.body.textContent).toContain('검색 결과 2건')
    })

    it('결과 수는 카드 수 기준이고, 하위만 걸린 카드는 자동 펼침되며 안 걸린 하위를 흐릴 수 있게 Set을 넘긴다', async () => {
      rowCalls.length = 0
      const user = setupUser()
      renderTodoList(searchTodos())

      await user.type(screen.getByPlaceholderText('할 일 검색...'), '전입')
      // 부모 todo-b(하위 매치) + todo-c(설명 매치) = 카드 2장. 하위 단독 카드는 없다.
      await waitFor(() =>
        expect(document.body.textContent).toContain('검색 결과 2건'),
      SEARCH_APPLIED)
      expect(lastRenderedIds(2)).toEqual(['todo-b', 'todo-c'])

      const b = lastCallFor('todo-b')!
      expect(b.isExpanded).toBe(true)
      const highlighted = b.highlightedChildIds as ReadonlySet<string>
      expect(highlighted.has('child-b1')).toBe(true)
      expect(highlighted.has('child-b2')).toBe(false)
      // 루트가 직접 걸린 카드는 자동으로 펼치지 않는다
      expect(lastCallFor('todo-c')!.isExpanded).toBe(false)
    })

    it('필터가 없으면 highlightedChildIds를 넘기지 않는다(아무것도 흐리지 않음)', () => {
      rowCalls.length = 0
      renderTodoList(searchTodos())
      expect(lastCallFor('todo-b')!.highlightedChildIds).toBeUndefined()
    })

    it('우선순위 칩을 누르면 그 우선순위 카드만 남는다', async () => {
      rowCalls.length = 0
      const user = setupUser()
      renderTodoList(searchTodos())

      await user.click(screen.getByRole('button', { name: '높음' }))
      expect(document.body.textContent).toContain('검색 결과 1건')
      expect(lastRenderedIds(1)).toEqual(['todo-a'])
    })

    it('URL에 있던 검색어로 처음부터 걸러지고, 마운트 때 지워지지 않는다', async () => {
      rowCalls.length = 0
      renderTodoList(searchTodos(), '/?q=%EC%A0%84%EC%9E%85')

      expect(screen.getByPlaceholderText('할 일 검색...')).toHaveValue('전입')
      await waitFor(() =>
        expect(document.body.textContent).toContain('검색 결과 2건'),
      )
    })

    it('결과가 없으면 검색 빈 상태를 보여준다', async () => {
      const user = setupUser()
      renderTodoList(searchTodos())

      await user.type(screen.getByPlaceholderText('할 일 검색...'), '없는검색어')
      expect(await screen.findByText('검색 결과가 없어요', undefined, SEARCH_APPLIED)).toBeInTheDocument()
    })

    it('직접 펼친 카드 A는 검색을 지운 뒤에도 펼쳐져 있고, 검색으로 자동 펼쳐진 카드 B는 접힌다', async () => {
      rowCalls.length = 0
      const user = setupUser()
      renderTodoList(searchTodos())

      act(() => {
        ;(lastCallFor('todo-a')!.onToggleExpand as (id: string) => void)('todo-a')
      })
      expect(lastCallFor('todo-a')!.isExpanded).toBe(true)

      const input = screen.getByPlaceholderText('할 일 검색...')
      await user.type(input, '전입')
      await waitFor(() => expect(lastCallFor('todo-b')!.isExpanded).toBe(true), SEARCH_APPLIED)

      await user.clear(input)
      await waitFor(() =>
        expect(document.body.textContent).not.toContain('검색 결과'),
      )
      expect(lastCallFor('todo-a')!.isExpanded).toBe(true)
      expect(lastCallFor('todo-b')!.isExpanded).toBe(false)
    })

    it('자동 펼쳐진 카드를 누르면 접히고, 다시 누르면 펼쳐진다', async () => {
      rowCalls.length = 0
      const user = setupUser()
      renderTodoList(searchTodos())

      await user.type(screen.getByPlaceholderText('할 일 검색...'), '전입')
      await waitFor(() => expect(lastCallFor('todo-b')!.isExpanded).toBe(true), SEARCH_APPLIED)
      // ChecklistRow 목은 렌더 중에 props를 기록하므로, 커밋 전에 버려질 수 있는
      // 렌더(URL 갱신은 startTransition)도 잡힌다. 토글 핸들러는 커밋 후 effect로
      // 갱신되는 ref를 읽으므로, 검색 결과가 실제 DOM에 반영될 때까지 기다린 뒤 누른다.
      // (CI 부하에서 커밋 전 렌더만 보고 눌러 펼침 판정이 어긋났던 간헐 실패)
      await waitFor(() => expect(document.body.textContent).toContain('검색 결과'))

      const toggle = () =>
        act(() => {
          ;(lastCallFor('todo-b')!.onToggleExpand as (id: string) => void)('todo-b')
        })
      toggle()
      expect(lastCallFor('todo-b')!.isExpanded).toBe(false)
      toggle()
      expect(lastCallFor('todo-b')!.isExpanded).toBe(true)
    })

    it('빈 결과의 "검색 취소"를 누르면 입력이 비고 목록이 돌아온다(디바운스 후에도 검색이 되살아나지 않음)', async () => {
      rowCalls.length = 0
      const user = setupUser()
      renderTodoList(searchTodos())

      const input = screen.getByPlaceholderText('할 일 검색...')
      await user.type(input, '없는검색어')
      const emptyTitle = await screen.findByText('검색 결과가 없어요', undefined, SEARCH_APPLIED)
      // 검색칸 자체의 "검색 취소"가 아니라 빈 상태 안의 버튼을 누른다
      const emptyState = emptyTitle.parentElement as HTMLElement
      await user.click(within(emptyState).getByRole('button', { name: '검색 취소' }))

      // 디바운스(300ms)보다 충분히 기다려도 옛 검색어가 다시 적용되지 않아야 한다
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 600))
      })
      expect(screen.getByPlaceholderText('할 일 검색...')).toHaveValue('')
      expect(screen.queryByText('검색 결과가 없어요')).not.toBeInTheDocument()
      expect(document.body.textContent).not.toContain('검색 결과')
      expect(lastRenderedIds(3)).toEqual(['todo-a', 'todo-b', 'todo-c'])
    })

    it('검색칸의 "검색 취소"를 누르면 입력이 비고 목록이 돌아온다', async () => {
      rowCalls.length = 0
      const user = setupUser()
      renderTodoList(searchTodos())

      await user.type(screen.getByPlaceholderText('할 일 검색...'), '전입')
      await waitFor(() =>
        expect(document.body.textContent).toContain('검색 결과 2건'),
      SEARCH_APPLIED)
      const [searchBoxCancel] = screen.getAllByRole('button', { name: '검색 취소' })
      await user.click(searchBoxCancel)

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 600))
      })
      expect(screen.getByPlaceholderText('할 일 검색...')).toHaveValue('')
      expect(document.body.textContent).not.toContain('검색 결과')
      expect(lastRenderedIds(3)).toEqual(['todo-a', 'todo-b', 'todo-c'])
    })
  })
  describe('칩만 켠 상태의 필터 해제', () => {
    const chipTodos = () => [
      makeTodo({ id: 'todo-a', title: '장보기', priority: 'high', order: 0 }),
      makeTodo({ id: 'todo-b', title: '이사 준비', priority: 'medium', order: 1 }),
    ]
    const wait = (ms: number) =>
      act(async () => {
        await new Promise((resolve) => setTimeout(resolve, ms))
      })

    it('칩만 켜져 있으면 검색칸 버튼이 "필터 해제"이고, 누르면 칩이 꺼지고 목록이 돌아온다', async () => {
      rowCalls.length = 0
      const user = setupUser()
      renderTodoList(chipTodos())

      await user.click(screen.getByRole('button', { name: '높음' }))
      expect(document.body.textContent).toContain('검색 결과 1건')
      expect(screen.queryByRole('button', { name: '검색 취소' })).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: '필터 해제' }))
      await wait(400)

      expect(document.body.textContent).not.toContain('검색 결과')
      expect(screen.getByRole('button', { name: '높음' })).toHaveAttribute('aria-pressed', 'false')
      expect(lastRenderedIds(2)).toEqual(['todo-a', 'todo-b'])
    })

    it('검색어와 칩이 함께 있으면 "필터 해제"가 둘 다 지운다', async () => {
      rowCalls.length = 0
      const user = setupUser()
      renderTodoList(chipTodos())

      await user.type(screen.getByPlaceholderText('할 일 검색...'), '장보기')
      await user.click(screen.getByRole('button', { name: '높음' }))
      await waitFor(() => expect(document.body.textContent).toContain('검색 결과 1건'), SEARCH_APPLIED)

      expect(screen.queryByRole('button', { name: '검색 취소' })).not.toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: '필터 해제' }))
      await wait(400)

      expect(screen.getByPlaceholderText('할 일 검색...')).toHaveValue('')
      expect(document.body.textContent).not.toContain('검색 결과')
      expect(screen.getByRole('button', { name: '높음' })).toHaveAttribute('aria-pressed', 'false')
      expect(lastRenderedIds(2)).toEqual(['todo-a', 'todo-b'])
    })

    it('칩만으로 결과가 없으면 빈 상태에도 "필터 해제"가 있고 누르면 목록이 돌아온다', async () => {
      rowCalls.length = 0
      const user = setupUser()
      renderTodoList(chipTodos())

      await user.click(screen.getByRole('button', { name: '낮음' }))
      const emptyTitle = await screen.findByText('검색 결과가 없어요')
      const emptyState = emptyTitle.parentElement as HTMLElement
      await user.click(within(emptyState).getByRole('button', { name: '필터 해제' }))
      await wait(400)

      expect(screen.queryByText('검색 결과가 없어요')).not.toBeInTheDocument()
      expect(document.body.textContent).not.toContain('검색 결과')
      expect(lastRenderedIds(2)).toEqual(['todo-a', 'todo-b'])
    })

    it('완료 탭에서도 칩만으로 결과가 없으면 빈 상태의 "필터 해제"로 되돌린다', async () => {
      const doneAt = new Date(2026, 10, 20, 12).toISOString()
      const user = setupUser()
      render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <ToastProvider>
            <MemoryRouter initialEntries={['/?tab=done&p=low']}>
              <TodoList
                todos={[makeTodo({ id: 'd1', title: '보고서', status: 'done', priority: 'medium', doneAt, updatedAt: doneAt })]}
              />
            </MemoryRouter>
          </ToastProvider>
        </QueryClientProvider>,
      )

      const emptyTitle = await screen.findByText('검색 결과가 없어요')
      const emptyState = emptyTitle.parentElement as HTMLElement
      await user.click(within(emptyState).getByRole('button', { name: '필터 해제' }))

      expect(await screen.findByText('보고서')).toBeInTheDocument()
      expect(screen.getByRole('tab', { name: '완료' })).toHaveAttribute('aria-selected', 'true')
    })
  })
  describe('남은 일 | 완료 탭', () => {
    const renderWithClient = (todos: Todo[], initialEntry = '/') => {
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      const utils = render(
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <MemoryRouter initialEntries={[initialEntry]}>
              <TodoList todos={todos} />
            </MemoryRouter>
          </ToastProvider>
        </QueryClientProvider>,
      )
      return { ...utils, queryClient }
    }

    it('탭 목록이 있고 처음엔 남은 일 탭이 선택돼 있다', () => {
      renderWithClient([makeTodo()])
      const tablist = screen.getByRole('tablist')
      expect(within(tablist).getByRole('tab', { name: '남은 일' })).toHaveAttribute('aria-selected', 'true')
      expect(within(tablist).getByRole('tab', { name: '완료' })).toHaveAttribute('aria-selected', 'false')
    })

    it('탭과 목록 패널이 aria-controls·aria-labelledby로 서로 연결된다', async () => {
      const user = setupUser()
      renderWithClient([makeTodo()])

      const panel = screen.getByRole('tabpanel')
      const active = screen.getByRole('tab', { name: '남은 일' })
      expect(active).toHaveAttribute('aria-controls', panel.id)
      expect(panel).toHaveAttribute('aria-labelledby', active.id)
      expect(screen.getByRole('tabpanel', { name: '남은 일' })).toBe(panel)

      await user.click(screen.getByRole('tab', { name: '완료' }))
      expect(screen.getByRole('tabpanel', { name: '완료' })).toBeInTheDocument()
    })

    it('보관분은 완료 탭을 처음 열 때 1회만 읽고, ["todos"]를 무효화한 뒤 다시 열어도 다시 읽지 않는다', async () => {
      vi.mocked(getDocs).mockClear()
      const user = setupUser()
      const { queryClient } = renderWithClient([makeTodo()])

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20))
      })
      expect(getDocs).toHaveBeenCalledTimes(0)

      await user.click(screen.getByRole('tab', { name: '완료' }))
      await waitFor(() => expect(getDocs).toHaveBeenCalledTimes(1))

      await user.click(screen.getByRole('tab', { name: '남은 일' }))
      await act(async () => {
        await queryClient.invalidateQueries({ queryKey: ['todos'] })
      })
      await user.click(screen.getByRole('tab', { name: '완료' }))
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20))
      })
      expect(getDocs).toHaveBeenCalledTimes(1)
    })

    it('하단 버튼은 앱과 같은 순서다: AI로 계획(보조) 다음에 할 일 추가(주 동작)', () => {
      renderWithClient([makeTodo()])
      const ai = screen.getByRole('button', { name: 'AI로 계획' })
      const add = screen.getByRole('button', { name: '할 일 추가' })
      expect(ai.compareDocumentPosition(add) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('완료 탭에서는 새 할 일·AI 버튼이 없고 검색창·칩은 그대로 있다', async () => {
      const user = setupUser()
      renderWithClient([makeTodo()])
      expect(screen.getByRole('button', { name: '할 일 추가' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'AI로 계획' })).toBeInTheDocument()

      await user.click(screen.getByRole('tab', { name: '완료' }))

      expect(screen.getByRole('tab', { name: '완료' })).toHaveAttribute('aria-selected', 'true')
      expect(screen.queryByRole('button', { name: '할 일 추가' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'AI로 계획' })).not.toBeInTheDocument()
      expect(screen.getByPlaceholderText('할 일 검색...')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '높음' })).toBeInTheDocument()
      expect(await screen.findByText('완료한 할 일이 아직 없어요')).toBeInTheDocument()
    })

    it('URL의 tab=done이면 완료 탭으로 시작하고 완료 카드 수를 결과 수로 보여준다', async () => {
      const doneAt = new Date(2026, 10, 20, 12).toISOString()
      renderWithClient(
        [
          makeTodo({ id: 'd1', title: '보고서', status: 'done', doneAt, updatedAt: doneAt }),
          makeTodo({ id: 'd2', title: '발표', status: 'done', doneAt, updatedAt: doneAt }),
          makeTodo({ id: 'a1', title: '보고서 초안', status: 'todo' }),
        ],
        '/?tab=done&q=%EB%B3%B4%EA%B3%A0%EC%84%9C',
      )
      expect(screen.getByRole('tab', { name: '완료' })).toHaveAttribute('aria-selected', 'true')
      await waitFor(() => expect(document.body.textContent).toContain('검색 결과 1건'))
    })
  })
})
