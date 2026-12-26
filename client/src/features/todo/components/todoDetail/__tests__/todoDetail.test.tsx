import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Routes, Route, useNavigate } from 'react-router-dom'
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
  editRecurringSeries: vi.fn(),
  createRecurringTodo: vi.fn(),
  /** true면 요청받은 id에 맞는 todo를 만들어 반환한다(다른 todo로 이동하는 시나리오용). */
  byId: false,
  /** useGetTodos가 돌려줄 전체 목록(하위 할 일 렌더용). */
  allTodos: [] as unknown[],
  updateTodo: vi.fn(),
  updatePending: false,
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
  }),
  useUpdateTodo: () => ({ mutate: mockState.updateTodo, isPending: mockState.updatePending }),
  useCreateRecurringTodo: () => ({ mutate: mockState.createRecurringTodo }),
  useEditRecurringSeries: () => ({ mutate: mockState.editRecurringSeries, isPending: false }),
  useDeleteTodo: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteRecurringSeries: () => ({ mutate: vi.fn(), isPending: false }),
  useGetTodos: () => ({ data: mockState.allTodos }),
  // 하위 카드 "편집"이 여는 TodoForm 모달용
  useCreateTodo: () => ({ mutate: vi.fn(), isPending: false }),
  useCreateChildTodo: () => ({ mutate: vi.fn(), isPending: false }),
}))

/**
 * 매번 새 엘리먼트를 만들어야 한다. 같은 엘리먼트 객체를 rerender에 넘기면 React가
 * 참조 동일성으로 서브트리 렌더를 통째로 건너뛰어, 리렌더가 일어난 것처럼 보이지만
 * 실제로는 아무 일도 일어나지 않는다(테스트가 거짓 통과한다).
 */
const detailUi = () => (
  <ToastProvider>
    <MemoryRouter initialEntries={['/todo/todo-1']}>
      <Routes>
        <Route path="/todo/:id" element={<TodoDetail />} />
      </Routes>
    </MemoryRouter>
  </ToastProvider>
)

const renderDetail = () => render(detailUi())

beforeEach(() => {
  mockState.todo = makeTodo()
  mockState.byId = false
  mockState.allTodos = []
  mockState.updateTodo.mockReset()
  mockState.updatePending = false
  offerRemindersMock.mockReset()
  mockState.editRecurringSeries.mockReset()
  mockState.createRecurringTodo.mockReset()
})

const GoToOtherTodo = () => {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => navigate('/todo/B')}>
      B로 이동
    </button>
  )
}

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
      render(
        <ToastProvider>
          <MemoryRouter initialEntries={['/todo/A']}>
            <GoToOtherTodo />
            <Routes>
              <Route path="/todo/:id" element={<TodoDetail />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>,
      )

      const desc = screen.getByPlaceholderText('상세 설명을 입력하세요')
      await user.clear(desc)
      await user.type(desc, 'A에서 작성중')

      await user.click(screen.getByRole('button', { name: 'B로 이동' }))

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

    await waitFor(() => expect(mockState.createRecurringTodo).toHaveBeenCalledTimes(1))
    const payload = mockState.createRecurringTodo.mock.calls[0][0] as Todo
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

// 하위 카드 "편집"이 무거운 TodoForm을 열어 단독 실행에도 2~3초 걸린다.
// pre-commit 전체 테스트(병렬)에서는 기본 5초를 넘겨 커밋을 막았으므로 이 묶음만 15초로 둔다.
describe('하위 할 일 카드의 버튼은 상세 폼을 제출하지 않는다', { timeout: 15_000 }, () => {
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
