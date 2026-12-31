import { createContext, useContext, useState } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider, useNavigate, type InitialEntry } from 'react-router-dom'
import TodoDetail from '../todoDetail'
import type { Todo } from '../../../types/todo.type'
import { ToastProvider } from '@/shared/ui/toast/toastContext'
import { setupUser } from '@/test/setupUser'
import { REMINDER_DISABLED_HINT } from '@/features/reminders'

vi.mock('@/shared/lib/firebase', () => ({
  auth: { currentUser: null },
  googleProvider: {},
}))

vi.mock('@/shared/lib/firestore', () => ({
  db: {},
}))

// 상세는 컴포넌트가 많아, 새 스타일이 처음 들어오는 테스트마다 jsdom이 쌓인 스타일시트를 다시
// 읽느라 단독 실행에도 수 초가 걸린다. 병렬 실행에서 기본 5초를 넘겨 파일 전체를 15초로 둔다.
vi.setConfig({ testTimeout: 15_000 })

const makeTodo = (overrides: Partial<Todo> = {}): Todo => ({
  id: 'todo-1',
  userId: 'user-1',
  title: '테스트 할 일',
  description: '기존 설명 텍스트',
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

const { offerRemindersMock } = vi.hoisted(() => ({ offerRemindersMock: vi.fn() }))
vi.mock('@/features/reminders', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/reminders')>()),
  useReminderDefault: () => ({ data: 30 }),
  useReminderPrompt: () => ({ offerReminders: offerRemindersMock }),
}))

/**
 * 고정 객체를 반환하면 "서버 데이터가 갱신되는" 상황 자체를 재현할 수 없다.
 * useTodoDetail이 매 렌더 읽어가는 가변 홀더로 두어 refetch를 흉내낸다.
 */
const mockState = vi.hoisted(() => ({
  todo: null as unknown,
  isMissing: false,
  isError: false,
  refetch: vi.fn(),
  deleteTodo: vi.fn(),
  editRecurringSeries: vi.fn(),
  /** 약속(promise)으로 기다리는 쪽. 기본은 바로 성공. */
  createRecurringTodoAsync: vi.fn(),
  deleteTodoAsync: vi.fn(),
  /** true면 요청받은 id에 맞는 todo를 만들어 반환한다(다른 todo로 이동하는 시나리오용). */
  byId: false,
  /** useGetTodos가 돌려줄 전체 목록(하위 할 일 렌더용). */
  allTodos: [] as unknown[],
  updateTodo: vi.fn(),
  updatePending: false,
}))

/** 콜백을 받는 가짜 mutate를 mutateAsync로 쓴다. 콜백을 부르지 않으면 계속 저장 중인 상태다. */
const { asAsync } = vi.hoisted(() => ({
  asAsync: (mutate: (...args: unknown[]) => unknown) => (value: unknown) =>
    new Promise<void>((resolve, reject) => {
      mutate(value, { onSuccess: () => resolve(), onError: () => reject(new Error('실패')) })
    }),
}))

vi.mock('../../../hooks', () => ({
  useTodoDetail: ({ id }: { id: string }) => ({
    todo: mockState.byId
      ? {
          id,
          userId: 'user-1',
          title: `${id} 제목`,
          description: `${id} 설명`,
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
        }
      : mockState.todo,
    isMissing: mockState.isMissing,
    isError: mockState.isError,
    refetch: mockState.refetch,
  }),
  useUpdateTodo: () => ({
    mutate: mockState.updateTodo,
    mutateAsync: asAsync(mockState.updateTodo),
    isPending: mockState.updatePending,
  }),
  useCreateRecurringTodo: () => ({ mutateAsync: mockState.createRecurringTodoAsync, isPending: false }),
  useEditRecurringSeries: () => ({ mutateAsync: asAsync(mockState.editRecurringSeries), isPending: false }),
  useDeleteTodo: () => ({ mutate: mockState.deleteTodo, mutateAsync: mockState.deleteTodoAsync, isPending: false }),
  useDeleteRecurringSeries: () => ({ mutate: vi.fn(), isPending: false }),
  useGetTodos: () => ({ data: mockState.allTodos }),
  // 하위 카드 "편집"이 여는 TodoForm 모달용
  useCreateTodo: () => ({ mutate: vi.fn(), isPending: false }),
  useCreateChildTodo: () => ({ mutate: vi.fn(), isPending: false }),
}))

const TestNavigation = () => {
  const navigate = useNavigate()
  return (
    <>
      <button type="button" onClick={() => navigate('/todo/B')}>
        B로 이동
      </button>
      <button type="button" onClick={() => navigate(-1)}>
        뒤로
      </button>
    </>
  )
}

/**
 * 이동 차단(useBlocker)은 data router에서만 동작하므로 실제 앱과 같은 종류의 라우터를 쓴다.
 * 라우터는 한 번만 만들어 rerender 뒤에도 이동 기록과 폼 상태가 유지된다. 대신 라우트
 * 엘리먼트는 부모가 다시 렌더돼도 그대로라, 값이 매번 바뀌는 컨텍스트로 갱신을 전달한다.
 */
const RefreshContext = createContext({})
const DetailRoute = () => {
  useContext(RefreshContext)
  return (
    <>
      <TestNavigation />
      <TodoDetail />
    </>
  )
}
const DetailRouter = ({ entries }: { entries: InitialEntry[] }) => {
  const [router] = useState(() =>
    createMemoryRouter(
      [
        { path: '/today', element: <p>오늘 화면</p> },
        { path: '/todo', element: <p>목록 화면</p> },
        { path: '/todo/:id', element: <DetailRoute /> },
      ],
      { initialEntries: entries },
    ),
  )
  return (
    <RefreshContext.Provider value={{}}>
      <RouterProvider router={router} />
    </RefreshContext.Provider>
  )
}
const detailUi = (entries: InitialEntry[] = ['/todo/todo-1']) => (
  <ToastProvider>
    <DetailRouter entries={entries} />
  </ToastProvider>
)

const renderDetail = () => render(detailUi())

beforeEach(() => {
  mockState.todo = makeTodo()
  mockState.isMissing = false
  mockState.isError = false
  mockState.refetch.mockReset()
  mockState.deleteTodo.mockReset()
  mockState.byId = false
  mockState.allTodos = []
  mockState.updateTodo.mockReset()
  mockState.updatePending = false
  offerRemindersMock.mockReset()
  mockState.editRecurringSeries.mockReset()
  mockState.createRecurringTodoAsync.mockReset().mockResolvedValue(undefined)
  mockState.deleteTodoAsync.mockReset().mockResolvedValue(undefined)
})

describe('TodoDetail 컴포넌트', () => {
  it('기존 description이 설명 textarea에 표시되어야 한다', () => {
    renderDetail()

    const descInput = screen.getByPlaceholderText('상세 설명을 입력하세요') as HTMLTextAreaElement
    expect(descInput.value).toBe('기존 설명 텍스트')
  })

  it('제목도 description과 함께 정상 표시되어야 한다', () => {
    renderDetail()

    expect(screen.getByPlaceholderText('할 일 제목')).toHaveValue('테스트 할 일')
  })

  describe('서버 데이터 갱신 중 편집 내용 보존', () => {
    /**
     * useForm이 defaultValues가 아닌 values prop 기반이라, 넘긴 객체가 달라지면
     * 폼 전체가 리셋된다. 그런데 리셋을 유발하는 기능이 이 패널 안에 있다 —
     * 하위 할 일을 추가하면 createChildTodo가 부모 status/doneAt을 재계산하고
     * ["todoDetail"]을 무효화하므로, refetch된 status가 values를 바꾼다.
     * resetOptions.keepDirtyValues가 없으면 여기서 입력 중이던 설명이 사라진다.
     */
    it('편집 중인 설명은 서버 데이터가 바뀌어도 유지된다', async () => {
      const user = setupUser()
      const { rerender } = renderDetail()

      const desc = screen.getByPlaceholderText('상세 설명을 입력하세요')
      await user.clear(desc)
      await user.type(desc, '작성 중인 새 설명')

      // 하위 할 일 추가로 부모 status가 서버에서 바뀐 상황
      mockState.todo = makeTodo({ status: 'doing' })
      rerender(detailUi())

      expect(desc).toHaveValue('작성 중인 새 설명')
    })

    it('건드리지 않은 필드는 서버 값으로 갱신된다', async () => {
      // keepDirtyValues를 "values 동기화를 통째로 끄는" 식으로 잘못 고치면 이 테스트가 깨진다.
      const user = setupUser()
      const { rerender } = renderDetail()

      const desc = screen.getByPlaceholderText('상세 설명을 입력하세요')
      await user.type(desc, ' 추가분')

      mockState.todo = makeTodo({ title: '서버에서 바뀐 제목' })
      rerender(detailUi())

      expect(screen.getByPlaceholderText('할 일 제목')).toHaveValue('서버에서 바뀐 제목')
    })

    /**
     * keepDirtyValues는 "같은 todo를 보는 동안"만 유효해야 한다. 라우트 파라미터만
     * 바뀌면 React Router가 컴포넌트를 재마운트하지 않으므로(하위 할 일 카드 클릭이
     * 이 경로다), key를 주지 않으면 A에서 편집하던 값이 B로 넘어가고 저장 시
     * B의 설명을 A의 내용으로 덮어쓴다.
     */
    it('다른 todo로 이동하면 이전 편집 내용을 가져가지 않는다', async () => {
      mockState.byId = true
      const user = setupUser()
      render(detailUi(['/todo/A']))

      const desc = screen.getByPlaceholderText('상세 설명을 입력하세요')
      await user.clear(desc)
      await user.type(desc, 'A에서 작성중')

      await user.click(screen.getByRole('button', { name: 'B로 이동' }))
      await user.click(screen.getByRole('button', { name: '저장하지 않고 나가기' }))

      expect(screen.getByPlaceholderText('할 일 제목')).toHaveValue('B 제목')
      expect(screen.getByPlaceholderText('상세 설명을 입력하세요')).toHaveValue('B 설명')
    })
  })
})

describe('반복 회차 수정 시 시리즈 종료 조건', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 6, 10, 8, 0, 0))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  /** 실제 회차처럼 startAt=dueAt=그 회차일(로컬 09:00)을 UTC Z 문자열로 둔다. */
  const occurrenceIso = (offsetDays: number) => {
    const now = new Date()
    return new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + offsetDays,
      9,
      0,
      0,
    ).toISOString()
  }

  it('무기한 시리즈의 회차 제목만 바꿔 저장하면 시리즈 수정 payload의 종료 조건이 무기한으로 유지된다', async () => {
    const user = setupUser()
    mockState.todo = makeTodo({
      startAt: occurrenceIso(1),
      dueAt: occurrenceIso(1),
      recurrence: { type: 'daily', endType: 'indefinite', endDate: null },
      recurrenceId: 'series-1',
    })
    renderDetail()

    const title = screen.getByPlaceholderText('할 일 제목')
    await user.clear(title)
    await user.type(title, '바뀐 제목')
    fireEvent.submit(title.closest('form')!)

    expect(await screen.findByText('반복 일정 수정')).toBeInTheDocument()
    // 시리즈 수정은 이 회차와 이후 회차에만 적용된다(core editRecurringSeries 계약과 같은 안내).
    expect(
      screen.getByText('이 변경은 이 일정과 이후 일정에 적용돼요.', { exact: false }),
    ).toHaveTextContent('이전 일정과 이미 완료됐거나 진행 중인 회차는 그대로 둬요.')
    await user.click(screen.getByText('이후 일정에 적용'))

    expect(mockState.editRecurringSeries).toHaveBeenCalledTimes(1)
    const payload = mockState.editRecurringSeries.mock.calls[0][0] as Todo
    expect(payload.title).toBe('바뀐 제목')
    expect(payload.recurrence).toEqual({ type: 'daily', endType: 'indefinite', endDate: null })
  })

  it('기한 있는 시리즈는 회차 날짜가 아니라 기존 종료일을 유지한다', async () => {
    const user = setupUser()
    mockState.todo = makeTodo({
      startAt: occurrenceIso(1),
      dueAt: occurrenceIso(1),
      recurrence: { type: 'daily', endType: 'untilDate', endDate: '2026-12-31' },
      recurrenceId: 'series-1',
    })
    renderDetail()

    fireEvent.submit(screen.getByPlaceholderText('할 일 제목').closest('form')!)
    await user.click(await screen.findByText('이후 일정에 적용'))

    const payload = mockState.editRecurringSeries.mock.calls[0][0] as Todo
    expect(payload.recurrence).toEqual({ type: 'daily', endType: 'untilDate', endDate: '2026-12-31' })
  })

  it('수정 모드의 반복 범위 안내는 회차 dueAt이 아니라 기존 규칙(폼 값)을 보여준다', () => {
    mockState.todo = makeTodo({
      startAt: occurrenceIso(1),
      dueAt: occurrenceIso(1),
      recurrence: { type: 'daily', endType: 'indefinite', endDate: null },
      recurrenceId: 'series-1',
    })
    renderDetail()

    expect(screen.getByText('계속 반복돼요')).toBeInTheDocument()
  })

  it('비반복 할 일을 반복으로 전환하면 dueAt이 있어도 무기한으로 시작한다 (종료는 폼 값에서 온다)', async () => {
    const user = setupUser()
    const dueAt = occurrenceIso(5)
    mockState.todo = makeTodo({ startAt: occurrenceIso(1), dueAt })
    renderDetail()

    await user.click(screen.getByLabelText('이 할 일을 반복해요'))
    fireEvent.submit(screen.getByPlaceholderText('할 일 제목').closest('form')!)

    await waitFor(() => expect(mockState.createRecurringTodoAsync).toHaveBeenCalledTimes(1))
    const payload = mockState.createRecurringTodoAsync.mock.calls[0][0] as Todo
    expect(payload.recurrence).toEqual({ type: 'daily', endType: 'indefinite', endDate: null })
  })
})

describe('반복 종료 컨트롤과 마감일시 숨김', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 6, 10, 8, 0, 0))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const iso = (day: number) => new Date(2026, 6, day, 9, 0, 0).toISOString()
  const dueAtInput = () => document.querySelector('input[name="dueAt"]')

  it('새로 반복을 켜면 마감일시 입력이 사라지고 끄면 다시 보인다', async () => {
    const user = setupUser()
    mockState.todo = makeTodo({ startAt: iso(11), dueAt: iso(20) })
    renderDetail()
    expect(dueAtInput()).not.toBeNull()

    await user.click(screen.getByLabelText('이 할 일을 반복해요'))
    expect(dueAtInput()).toBeNull()

    await user.click(screen.getByLabelText('이 할 일을 반복해요'))
    expect(dueAtInput()).not.toBeNull()
  })

  it('기존 시리즈는 날짜 지정과 종료일이 선택돼 있고 마감일시가 계속 보이며, 종료일 변경이 payload에 반영된다', async () => {
    const user = setupUser()
    mockState.todo = makeTodo({
      startAt: iso(11),
      dueAt: iso(11),
      recurrence: { type: 'daily', endType: 'untilDate', endDate: '2026-12-31' },
      recurrenceId: 'series-1',
    })
    renderDetail()

    expect(screen.getByRole('tab', { name: '날짜 지정' })).toHaveAttribute('aria-selected', 'true')
    expect((screen.getByLabelText('반복 종료일') as HTMLInputElement).value).toBe('2026-12-31')
    expect(dueAtInput()).not.toBeNull()

    fireEvent.submit(screen.getByPlaceholderText('할 일 제목').closest('form')!)
    await user.click(await screen.findByText('이후 일정에 적용'))
    const payload = mockState.editRecurringSeries.mock.calls[0][0] as Todo
    expect(payload.recurrence).toMatchObject({ endType: 'untilDate', endDate: '2026-12-31' })
  })

  it('종료일을 바꾸면 payload에 반영된다', async () => {
    const user = setupUser()
    mockState.todo = makeTodo({
      startAt: iso(11),
      dueAt: iso(11),
      recurrence: { type: 'daily', endType: 'untilDate', endDate: '2026-12-31' },
      recurrenceId: 'series-1',
    })
    renderDetail()
    fireEvent.change(screen.getByLabelText('반복 종료일'), { target: { value: '2027-01-31' } })
    fireEvent.submit(screen.getByPlaceholderText('할 일 제목').closest('form')!)
    await user.click(await screen.findByText('이후 일정에 적용'))
    const payload = mockState.editRecurringSeries.mock.calls[0][0] as Todo
    expect(payload.recurrence).toMatchObject({ endType: 'untilDate', endDate: '2027-01-31' })
  })

  it('endDate가 ISO 형식인 옛 시리즈는 빈 날짜로 열리고 저장하면 막힌다', async () => {
    mockState.todo = makeTodo({
      startAt: iso(11),
      dueAt: iso(11),
      recurrence: {
        type: 'daily',
        endType: 'untilDate',
        endDate: '2026-12-31T00:00:00.000Z',
      } as Todo['recurrence'],
      recurrenceId: 'series-1',
    })
    renderDetail()
    expect((screen.getByLabelText('반복 종료일') as HTMLInputElement).value).toBe('')

    fireEvent.submit(screen.getByPlaceholderText('할 일 제목').closest('form')!)
    expect(await screen.findByText('입력 확인')).toBeInTheDocument()
    expect(screen.queryByText('이후 일정에 적용')).not.toBeInTheDocument()
    expect(mockState.editRecurringSeries).not.toHaveBeenCalled()
  })
})

describe('하위 할 일 카드의 버튼은 상세 폼을 제출하지 않는다', () => {
  // 하위 카드는 상세 <form> 안에 렌더된다. 카드 버튼에 type이 없으면 기본값 submit이라
  // 상태 배지 클릭이 곧 상위 할 일 "저장"이 되던 버그의 회귀 테스트.
  beforeEach(() => {
    mockState.allTodos = [
      makeTodo({ id: 'child-1', title: '하위 할 일', parentId: 'todo-1', description: '' }),
    ]
  })

  // 하위 카드 "편집"이 여는 TodoForm이 React Query 훅(알림 기본값)을 쓴다.
  const renderWithQuery = () =>
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        {detailUi()}
      </QueryClientProvider>,
    )

  const watchSubmit = () => {
    const form = screen.getByPlaceholderText('할 일 제목').closest('form')!
    const onSubmit = vi.fn((e: Event) => e.preventDefault())
    form.addEventListener('submit', onSubmit)
    return onSubmit
  }

  it('상태 배지를 눌러 상태를 바꾸면 폼은 제출되지 않고 하위 할 일만 바뀐다', async () => {
    const user = setupUser()
    renderWithQuery()
    const onSubmit = watchSubmit()

    await user.click(screen.getByRole('button', { name: '상태 변경' }))
    expect(onSubmit).not.toHaveBeenCalled()

    // 상세의 상태 버튼에도 "진행 중"이 있다. 시트는 body 끝에 포털로 붙어 마지막에 온다.
    await user.click(screen.getAllByRole('button', { name: /진행 중/ }).at(-1)!)
    expect(onSubmit).not.toHaveBeenCalled()
    expect(mockState.updateTodo).toHaveBeenCalledTimes(1)
    expect(mockState.updateTodo.mock.calls[0][0]).toMatchObject({ id: 'child-1', status: 'doing' })
  })

  it('편집·삭제 버튼도 폼을 제출하지 않는다', async () => {
    const user = setupUser()
    renderWithQuery()
    const onSubmit = watchSubmit()

    // 푸터의 "할 일 삭제"(폼 밖)와 구분하려고 폼 안으로 범위를 좁힌다.
    const form = within(screen.getByPlaceholderText('할 일 제목').closest('form')!)
    await user.click(form.getByRole('button', { name: '할 일 편집' }))
    await user.click(form.getByRole('button', { name: '할 일 삭제' }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(mockState.updateTodo).not.toHaveBeenCalled()
  })

  it('하위 할 일 삭제를 확인해도 상위 할 일은 저장되지 않는다', async () => {
    const user = setupUser()
    renderWithQuery()
    const onSubmit = watchSubmit()

    const form = within(screen.getByPlaceholderText('할 일 제목').closest('form')!)
    await user.click(form.getByRole('button', { name: '할 일 삭제' }))
    await user.click(screen.getByRole('button', { name: '삭제' }))
    expect(mockState.deleteTodo).toHaveBeenCalledTimes(1)
    expect(onSubmit).not.toHaveBeenCalled()
  })
})

describe('상태 버튼', () => {
  const statusGroup = () => within(screen.getByRole('group', { name: '상태' }))

  it('지금 상태의 버튼만 눌린 상태로 보인다', () => {
    mockState.todo = makeTodo({ status: 'doing' })
    renderDetail()

    expect(statusGroup().getByRole('button', { name: '진행 중' })).toHaveAttribute('aria-pressed', 'true')
    expect(statusGroup().getByRole('button', { name: '할 일' })).toHaveAttribute('aria-pressed', 'false')
    expect(statusGroup().getByRole('button', { name: '완료' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('누르면 저장 버튼 없이 상태만 바로 저장하고, 작성 중인 제목은 저장하지 않고 남긴다', async () => {
    const user = setupUser()
    renderDetail()
    const title = screen.getByPlaceholderText('할 일 제목')
    await user.type(title, ' 수정 중')

    await user.click(statusGroup().getByRole('button', { name: '완료' }))

    expect(mockState.updateTodo).toHaveBeenCalledTimes(1)
    expect(mockState.updateTodo.mock.calls[0][0]).toMatchObject({ id: 'todo-1', status: 'done', title: '테스트 할 일' })
    expect(title).toHaveValue('테스트 할 일 수정 중')
  })

  it('이미 선택된 상태나 저장 중에는 다시 저장하지 않는다', async () => {
    const user = setupUser()
    const { rerender } = renderDetail()
    await user.click(statusGroup().getByRole('button', { name: '할 일' }))

    mockState.updatePending = true
    rerender(detailUi())
    await user.click(statusGroup().getByRole('button', { name: '완료' }))

    expect(mockState.updateTodo).not.toHaveBeenCalled()
  })

  it('저장에 실패하면 알려 준다', async () => {
    mockState.updateTodo.mockImplementation((_todo, options) => options.onError())
    const user = setupUser()
    renderDetail()
    await user.click(statusGroup().getByRole('button', { name: '완료' }))
    expect(await screen.findByText('변경 실패')).toBeInTheDocument()
  })

  it('반복 회차도 확인 창 없이 그 회차의 상태만 바꾼다', async () => {
    mockState.todo = makeTodo({
      startAt: '2026-06-14T00:00:00.000Z',
      dueAt: '2026-06-14T00:00:00.000Z',
      recurrence: { type: 'daily', endType: 'indefinite' },
      recurrenceId: 'series-1',
    })
    const user = setupUser()
    renderDetail()
    await user.click(statusGroup().getByRole('button', { name: '완료' }))

    expect(mockState.updateTodo.mock.calls[0][0]).toMatchObject({ status: 'done' })
    expect(mockState.editRecurringSeries).not.toHaveBeenCalled()
  })

  it('저장할 때는 폼을 연 때가 아니라 지금 상태를 보낸다', async () => {
    const { rerender } = renderDetail()
    mockState.todo = makeTodo({ status: 'done' })
    rerender(detailUi())

    fireEvent.submit(screen.getByPlaceholderText('할 일 제목').closest('form')!)
    await waitFor(() => expect(mockState.updateTodo).toHaveBeenCalledTimes(1))
    expect(mockState.updateTodo.mock.calls[0][0]).toMatchObject({ status: 'done' })
  })
})

describe('상세의 알림 설정', () => {
  const submit = () => fireEvent.submit(screen.getByPlaceholderText('할 일 제목').closest('form')!)

  it('마감이 없으면 알림 칸이 비활성이고 이유를 안내한다', () => {
    renderDetail()
    expect(screen.getByRole('combobox', { name: '알림' })).toBeDisabled()
    expect(screen.getByText(REMINDER_DISABLED_HINT)).toBeInTheDocument()
  })

  it('저장된 알림을 보여주고, 바꾸면 폼 전용 값 없이 분 단위로 저장한다', async () => {
    mockState.todo = makeTodo({ dueAt: '2099-06-14T00:00:00.000Z', reminderOffsetMinutes: 60 })
    const user = setupUser()
    renderDetail()
    const select = screen.getByRole('combobox', { name: '알림' })
    expect(select).toHaveValue('60')

    await user.selectOptions(select, '10')
    submit()

    await waitFor(() => expect(mockState.updateTodo).toHaveBeenCalledTimes(1))
    const payload = mockState.updateTodo.mock.calls[0][0]
    expect(payload).toMatchObject({ reminderOffsetMinutes: 10 })
    expect(payload).not.toHaveProperty('reminder')
    expect(payload).not.toHaveProperty('reminderAmount')
    expect(payload).not.toHaveProperty('reminderUnit')
  })

  it('알림을 건드리지 않고 저장하면 직접 입력한 값도 그대로 유지된다', async () => {
    mockState.todo = makeTodo({ dueAt: '2099-06-14T00:00:00.000Z', reminderOffsetMinutes: 45 })
    renderDetail()
    expect(screen.getByLabelText('알림 시점 숫자')).toHaveValue('45')
    submit()
    await waitFor(() => expect(mockState.updateTodo).toHaveBeenCalledTimes(1))
    expect(mockState.updateTodo.mock.calls[0][0]).toMatchObject({ reminderOffsetMinutes: 45 })
  })

  it('직접 입력이 비어 있으면 저장하지 않는다', async () => {
    mockState.todo = makeTodo({ dueAt: '2099-06-14T00:00:00.000Z', reminderOffsetMinutes: 45 })
    const user = setupUser()
    renderDetail()
    await user.clear(screen.getByLabelText('알림 시점 숫자'))
    submit()
    expect(await screen.findByText('입력 확인')).toBeInTheDocument()
    expect(mockState.updateTodo).not.toHaveBeenCalled()
  })
})

describe('저장하지 않은 내용 보호', () => {
  const GUARD_TITLE = '저장하지 않은 내용이 있어요'
  const title = () => screen.getByPlaceholderText('할 일 제목')
  const cancel = () => screen.getByRole('button', { name: '취소' })

  it('고친 게 없으면 묻지 않고 닫는다', async () => {
    const user = setupUser()
    renderDetail()
    await user.click(cancel())
    expect(await screen.findByText('오늘 화면')).toBeInTheDocument()
  })

  it('알림·날짜·반복이 저장돼 있어도 고치지 않았으면 묻지 않는다', async () => {
    mockState.todo = makeTodo({
      startAt: '2099-06-14T00:00:00.000Z',
      dueAt: '2099-06-14T00:00:00.000Z',
      reminderOffsetMinutes: 45,
      recurrence: { type: 'daily', endType: 'indefinite', endDate: null },
      recurrenceId: 'series-1',
    })
    const user = setupUser()
    renderDetail()
    await user.click(cancel())
    expect(await screen.findByText('오늘 화면')).toBeInTheDocument()
  })

  it('고친 뒤 닫으면 묻고, "계속 수정"을 누르면 내용이 그대로 남는다', async () => {
    const user = setupUser()
    renderDetail()
    await user.type(title(), ' 수정')
    await user.click(cancel())

    expect(screen.getByRole('alertdialog', { name: GUARD_TITLE })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '계속 수정' }))

    expect(screen.queryByText(GUARD_TITLE)).not.toBeInTheDocument()
    expect(title()).toHaveValue('테스트 할 일 수정')
  })

  it('"저장하지 않고 나가기"를 누르면 닫힌다', async () => {
    const user = setupUser()
    renderDetail()
    await user.type(title(), ' 수정')
    await user.click(cancel())
    await user.click(screen.getByRole('button', { name: '저장하지 않고 나가기' }))
    expect(await screen.findByText('오늘 화면')).toBeInTheDocument()
  })

  it('고친 값을 원래대로 되돌리면 묻지 않는다', async () => {
    const user = setupUser()
    renderDetail()
    await user.type(title(), '!')
    await user.type(title(), '{Backspace}')
    await user.click(cancel())
    expect(await screen.findByText('오늘 화면')).toBeInTheDocument()
  })

  // 상태를 바꾸면 서버 값이 폼에 다시 들어온다. 그때 "고친 내용 있음" 표시가 풀리면 안 된다.
  it('고치는 중에 상태가 바뀌어도 닫을 때 묻는다', async () => {
    const user = setupUser()
    const { rerender } = renderDetail()
    await user.type(title(), ' 수정')
    mockState.todo = makeTodo({ status: 'doing' })
    rerender(detailUi())
    await user.click(cancel())
    expect(screen.getByText(GUARD_TITLE)).toBeInTheDocument()
  })

  it('반복만 켜고 닫아도 묻는다', async () => {
    mockState.todo = makeTodo({ startAt: '2099-06-14T00:00:00.000Z' })
    const user = setupUser()
    renderDetail()
    await user.click(screen.getByLabelText('이 할 일을 반복해요'))
    await user.click(cancel())
    expect(screen.getByText(GUARD_TITLE)).toBeInTheDocument()
  })

  // 다른 기기나 같은 시리즈의 다른 회차에서 규칙을 바꾸면, 캐시로 먼저 열린 뒤 새 규칙이 들어온다.
  it('고치지 않았는데 서버의 반복 규칙이 바뀌면 새 규칙을 따라가고 묻지 않는다', async () => {
    const recurring = (type: 'daily' | 'weekly') =>
      makeTodo({
        startAt: '2099-06-14T00:00:00.000Z',
        dueAt: '2099-06-14T00:00:00.000Z',
        recurrence: { type, endType: 'indefinite', endDate: null } as Todo['recurrence'],
        recurrenceId: 'series-1',
      })
    mockState.todo = recurring('daily')
    const user = setupUser()
    const { rerender } = renderDetail()
    mockState.todo = recurring('weekly')
    rerender(detailUi())
    await user.click(cancel())
    expect(await screen.findByText('오늘 화면')).toBeInTheDocument()
  })

  it('저장하는 중에 나가려 하면 사라진다고 하지 않고 저장 중이라고 알린다', async () => {
    const user = setupUser()
    renderDetail()
    await user.type(title(), ' 수정')
    await user.click(screen.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(mockState.updateTodo).toHaveBeenCalledTimes(1))
    await user.click(cancel())
    expect(screen.getByText('아직 저장하고 있어요')).toBeInTheDocument()
    expect(screen.queryByText(GUARD_TITLE)).not.toBeInTheDocument()
  })

  it('반복으로 바꿔 저장하는 도중에 나가도 원래 할 일을 정리하고, 다른 화면을 닫지 않는다', async () => {
    let finishCreate = () => {}
    mockState.createRecurringTodoAsync.mockImplementation(
      () => new Promise<void>((resolve) => { finishCreate = resolve }),
    )
    mockState.todo = makeTodo({ startAt: '2099-06-14T00:00:00.000Z' })
    const user = setupUser()
    render(detailUi(['/todo', '/todo/todo-1']))
    await user.click(screen.getByLabelText('이 할 일을 반복해요'))
    await user.click(screen.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(mockState.createRecurringTodoAsync).toHaveBeenCalledTimes(1))
    await user.click(screen.getByRole('button', { name: 'B로 이동' }))
    await user.click(screen.getByRole('button', { name: '기다리지 않고 나가기' }))
    expect(mockState.deleteTodoAsync).not.toHaveBeenCalled()

    finishCreate()
    await waitFor(() => expect(mockState.deleteTodoAsync).toHaveBeenCalledWith('todo-1'))
    expect(await screen.findByText('반복 설정 완료')).toBeInTheDocument()
    expect(screen.queryByText('오늘 화면')).not.toBeInTheDocument()
  })

  it('저장에 성공하면 묻지 않고 닫는다', async () => {
    mockState.updateTodo.mockImplementation((_todo, options) => options.onSuccess())
    const user = setupUser()
    renderDetail()
    await user.type(title(), ' 수정')
    await user.click(screen.getByRole('button', { name: '저장' }))
    expect(await screen.findByText('오늘 화면')).toBeInTheDocument()
    expect(screen.queryByText(GUARD_TITLE)).not.toBeInTheDocument()
  })

  it('저장에 실패하면 알리고, 고친 내용을 남긴 채 다시 저장할 수 있다', async () => {
    mockState.updateTodo.mockImplementation((_todo, options) => options.onError())
    const user = setupUser()
    renderDetail()
    await user.type(title(), ' 수정')
    await user.click(screen.getByRole('button', { name: '저장' }))
    expect(await screen.findByText('저장 실패')).toBeInTheDocument()
    expect(title()).toHaveValue('테스트 할 일 수정')
    expect(screen.getByRole('button', { name: '저장' })).toBeEnabled()
  })

  it('고친 뒤 삭제하면 묻지 않고 닫는다', async () => {
    mockState.deleteTodo.mockImplementation((_id, options) => options.onSuccess())
    const user = setupUser()
    renderDetail()
    await user.type(title(), ' 수정')
    await user.click(screen.getByRole('button', { name: '할 일 삭제' }))
    const confirm = within(screen.getByRole('alertdialog', { name: '할 일 삭제' }))
    await user.click(confirm.getByRole('button', { name: '삭제' }))
    expect(await screen.findByText('오늘 화면')).toBeInTheDocument()
  })
})

describe('키보드와 화면 낭독기', () => {
  it('열면 이름 있는 창으로 읽히고 포커스가 창 안으로 들어온다', () => {
    renderDetail()
    const panel = screen.getByRole('dialog', { name: '할 일 상세' })
    expect(panel).toHaveAttribute('aria-modal', 'true')
    expect(panel).toHaveFocus()
  })

  it('Esc를 누르면 닫힌다', async () => {
    const user = setupUser()
    renderDetail()
    await user.keyboard('{Escape}')
    expect(await screen.findByText('오늘 화면')).toBeInTheDocument()
  })

  it('한글을 조합하는 중의 Esc로는 닫히지 않는다', () => {
    renderDetail()
    fireEvent.keyDown(screen.getByPlaceholderText('할 일 제목'), { key: 'Escape', isComposing: true })
    expect(screen.getByRole('dialog', { name: '할 일 상세' })).toBeInTheDocument()
  })

  // Safari는 조합이 끝난 뒤에 keydown을 보내 isComposing이 false다. keyCode 229만 조합 키임을 알린다.
  it('Safari에서 한글 조합을 끝내는 Esc로도 닫히지 않는다', () => {
    renderDetail()
    fireEvent.keyDown(screen.getByPlaceholderText('할 일 제목'), { key: 'Escape', keyCode: 229 })
    expect(screen.getByText('할 일 상세')).toBeInTheDocument()
  })

  it('삭제 확인창이 떠 있으면 Esc는 확인창만 닫는다', async () => {
    const user = setupUser()
    renderDetail()
    await user.click(screen.getByRole('button', { name: '할 일 삭제' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: '할 일 상세' })).toBeInTheDocument()
  })

  it('링크 목록이 열려 있으면 Esc는 목록만 닫는다', async () => {
    mockState.todo = makeTodo({ description: 'https://a.example.com https://b.example.com' })
    const user = setupUser()
    renderDetail()
    // 여기도 같은 이유로 getByRole 대신 글자로 찾는다.
    await user.click(screen.getByText('링크 2'))
    expect(document.querySelector('[role="menu"]')).not.toBeNull()
    await user.keyboard('{Escape}')
    expect(document.querySelector('[role="menu"]')).toBeNull()
    expect(screen.getByText('할 일 상세')).toBeInTheDocument()
  })

  it('Tab은 창 안에서만 돈다', async () => {
    const user = setupUser()
    renderDetail()
    screen.getByRole('button', { name: '저장' }).focus()
    await user.tab()
    expect(screen.getByRole('button', { name: '닫기' })).toHaveFocus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: '저장' })).toHaveFocus()
  })

  it('제목·시작일시·마감일시 칸에 이름이 연결돼 있다', () => {
    renderDetail()
    expect(screen.getByLabelText('제목')).toHaveAttribute('name', 'title')
    expect(screen.getByLabelText('시작일시')).toHaveAttribute('name', 'startAt')
    expect(screen.getByLabelText('마감일시')).toHaveAttribute('name', 'dueAt')
  })
})

describe('불러오는 중이거나 불러오지 못했을 때', () => {
  beforeEach(() => {
    mockState.todo = undefined
  })

  it('불러오는 동안 빈 화면 대신 불러오는 중이라고 알린다', () => {
    renderDetail()
    // getByRole은 스타일이 쌓인 jsdom에서 수 초가 걸려 병렬 실행 때 시간 초과가 난다.
    expect(screen.getByLabelText('할 일을 불러오는 중')).toHaveAttribute('role', 'status')
  })

  it('없는 할 일이면 안내하고 목록으로 보내 준다', async () => {
    mockState.isError = true
    mockState.isMissing = true
    const user = setupUser()
    renderDetail()
    expect(screen.getByText('할 일을 찾을 수 없어요')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '목록으로 가기' }))
    expect(await screen.findByText('목록 화면')).toBeInTheDocument()
  })

  it('불러오지 못했으면 다시 시도할 수 있다', async () => {
    mockState.isError = true
    const user = setupUser()
    renderDetail()
    expect(screen.getByText('할 일을 불러오지 못했어요')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '다시 시도' }))
    expect(mockState.refetch).toHaveBeenCalledTimes(1)
  })
})

describe('날짜 오류', () => {
  const DATE_ERROR = '시작일시는 마감일시보다 늦을 수 없어요'
  beforeEach(() => {
    mockState.todo = makeTodo({ startAt: '2099-06-14T00:00:00.000Z', dueAt: '2099-06-13T00:00:00.000Z' })
  })

  it('마감 칸에 오류를 표시하고 그 칸으로 이동하며 저장하지 않는다', async () => {
    const user = setupUser()
    renderDetail()
    await user.click(screen.getByRole('button', { name: '저장' }))

    const due = screen.getByLabelText('마감일시')
    await waitFor(() => expect(due).toHaveAccessibleDescription(DATE_ERROR))
    expect(due).toBeInvalid()
    expect(due).toHaveFocus()
    expect(screen.queryByText('입력 확인')).not.toBeInTheDocument()
    expect(mockState.updateTodo).not.toHaveBeenCalled()
  })

  it('시작일시를 고치면 오류가 사라지고 저장할 수 있다', async () => {
    const user = setupUser()
    renderDetail()
    await user.click(screen.getByRole('button', { name: '저장' }))
    expect(await screen.findByText(DATE_ERROR)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('시작일시'), { target: { value: '2099-06-01T09:00' } })
    expect(screen.queryByText(DATE_ERROR)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(mockState.updateTodo).toHaveBeenCalledTimes(1))
  })
})

describe('칸 순서와 정보 배치', () => {
  /** 화면에 나오는 순서대로 있는지 확인한다. */
  const expectInOrder = (elements: HTMLElement[]) => {
    elements.slice(1).forEach((el, i) => {
      expect(elements[i].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })
  }

  it('무엇을·언제까지를 먼저, 생성일·수정일은 맨 아래에 보여준다', () => {
    renderDetail()
    expectInOrder([
      screen.getByLabelText('제목'),
      screen.getByText('상태'),
      screen.getByLabelText('시작일시'),
      screen.getByLabelText('마감일시'),
      screen.getByLabelText('알림'),
      screen.getByLabelText('우선순위'),
      screen.getByLabelText('설명'),
      screen.getByLabelText('이 할 일을 반복해요'),
      screen.getByText('하위 할 일'),
      screen.getByText(/^생성 /),
    ])
    expect(screen.getByText(/^생성 .* · 수정 /)).toBeInTheDocument()
  })

  it('완료한 할 일은 완료일을 상태 바로 아래에 보여준다', () => {
    mockState.todo = makeTodo({ status: 'done', doneAt: '2026-06-15T00:00:00.000Z' })
    renderDetail()
    expectInOrder([screen.getByText('상태'), screen.getByText(/^완료일 /), screen.getByLabelText('시작일시')])
  })

  it('상태는 저장 버튼 없이 바로 저장된다고 알린다', () => {
    renderDetail()
    expect(screen.getByText('누르면 바로 저장돼요')).toBeInTheDocument()
  })
})

describe('하위 할 일 구간', () => {
  it('완료한 개수를 글자로 보여준다', () => {
    mockState.allTodos = [
      makeTodo({ id: 'c1', title: '하나', parentId: 'todo-1', status: 'done' }),
      makeTodo({ id: 'c2', title: '둘', parentId: 'todo-1' }),
      makeTodo({ id: 'c3', title: '셋', parentId: 'todo-1' }),
    ]
    renderDetail()
    expect(screen.getByText('1/3 완료')).toBeInTheDocument()
    expect(screen.getByLabelText('하위 할 일 추가')).toBeInTheDocument()
  })

  it('비어 있으면 추가 버튼을 하나만 보여준다', () => {
    renderDetail()
    expect(screen.getByText('하위 할 일이 없어요')).toBeInTheDocument()
    expect(screen.getByText('+ 첫 하위 할 일 추가')).toBeInTheDocument()
    expect(screen.queryByLabelText('하위 할 일 추가')).not.toBeInTheDocument()
  })

  it('반복 할 일이면 누를 수 없는 버튼 대신 추가할 수 없는 이유를 보여준다', () => {
    mockState.todo = makeTodo({
      startAt: '2099-06-14T00:00:00.000Z',
      dueAt: '2099-06-14T00:00:00.000Z',
      recurrence: { type: 'daily', endType: 'indefinite', endDate: null },
      recurrenceId: 'series-1',
    })
    renderDetail()
    expect(screen.getByText('반복 할 일에는 하위 할 일을 추가할 수 없어요')).toBeInTheDocument()
    expect(screen.queryByText('+ 첫 하위 할 일 추가')).not.toBeInTheDocument()
  })
})

describe('하위 할 일의 상위 표시', () => {
  beforeEach(() => {
    mockState.byId = false
    mockState.todo = makeTodo({ id: 'child-1', parentId: 'parent-1' })
    mockState.allTodos = [makeTodo({ id: 'parent-1', title: '이사 준비' })]
  })
  const parentLink = () => screen.getByRole('button', { name: '상위 할 일 이사 준비' })

  it('상위로 간 뒤 닫으면 다시 하위로 돌아오지 않는다', async () => {
    const user = setupUser()
    render(detailUi(['/todo', '/todo/child-1']))
    await user.click(parentLink())
    await user.click(screen.getByRole('button', { name: '뒤로' }))
    expect(await screen.findByText('목록 화면')).toBeInTheDocument()
  })

  it('상위에서 들어왔으면 새 화면을 쌓지 않고 상위로 되돌아간다', async () => {
    const user = setupUser()
    render(detailUi(['/todo', '/todo/parent-1', { pathname: '/todo/child-1', state: { fromParent: true } }]))
    await user.click(parentLink())
    await user.click(screen.getByRole('button', { name: '뒤로' }))
    expect(await screen.findByText('목록 화면')).toBeInTheDocument()
  })

  it('상위를 찾을 수 없으면 표시하지 않는다', () => {
    mockState.allTodos = []
    renderDetail()
    expect(screen.queryByText('상위 할 일')).not.toBeInTheDocument()
  })
})
