import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useTodoDetail } from '../useTodoDetail'
import { startSave } from './startSave'
import type { Todo } from '../../types/todo.type'

vi.mock('@/shared/lib/firebase', () => ({
  auth: { currentUser: { uid: 'test-user-id' } },
  googleProvider: {},
}))
vi.mock('@/shared/lib/firestore', () => ({ db: {} }))
vi.mock('../../api', () => ({ getTodoDetail: vi.fn() }))

const makeTodo = (overrides: Partial<Todo> = {}): Todo => ({
  id: 'todo-detail-1',
  userId: 'test-user-id',
  title: '상세 할 일',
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
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return Wrapper
}

describe('useTodoDetail 훅', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('특정 ID의 할 일 상세 정보를 가져와야 한다', async () => {
    const { getTodoDetail } = await import('../../api')
    vi.mocked(getTodoDetail).mockResolvedValueOnce(makeTodo())

    const { result } = renderHook(() => useTodoDetail({ id: 'todo-detail-1' }), {
      wrapper: createWrapper(),
    })

    await waitFor(() => {
      expect(result.current.todo).toBeDefined()
    })

    expect(result.current.todo?.title).toBe('상세 할 일')
    expect(vi.mocked(getTodoDetail)).toHaveBeenCalledWith('todo-detail-1')
  })

  it('초기 상태에서 todo는 undefined여야 한다', async () => {
    const { getTodoDetail } = await import('../../api')
    vi.mocked(getTodoDetail).mockImplementation(() => new Promise(() => {}))

    const { result } = renderHook(() => useTodoDetail({ id: 'any-id' }), {
      wrapper: createWrapper(),
    })

    expect(result.current.todo).toBeUndefined()
  })

  // Firestore 규칙은 없는 문서를 읽으면 "없음"이 아니라 permission-denied를 돌려준다.
  it.each([
    ['문서가 없을 때', new Error('Todo not found')],
    ['규칙이 읽기를 거부할 때', Object.assign(new Error('denied'), { code: 'permission-denied' })],
    ['남의 할 일일 때', new Error('Forbidden')],
  ])('%s는 다시 시도하지 않고 없는 할 일로 알린다', async (_name, error) => {
    const { getTodoDetail } = await import('../../api')
    vi.mocked(getTodoDetail).mockReset().mockRejectedValue(error)
    const { result } = renderHook(() => useTodoDetail({ id: 'x' }), { wrapper: createWrapper() })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.isMissing).toBe(true)
    expect(getTodoDetail).toHaveBeenCalledTimes(1)
  })

  it('네트워크 오류는 없는 할 일로 보지 않고 다시 시도한다', async () => {
    const { getTodoDetail } = await import('../../api')
    vi.mocked(getTodoDetail)
      .mockReset()
      .mockRejectedValueOnce(Object.assign(new Error('offline'), { code: 'unavailable' }))
      .mockResolvedValueOnce(makeTodo())
    const { result } = renderHook(() => useTodoDetail({ id: 'x' }), { wrapper: createWrapper() })

    await waitFor(() => expect(result.current.todo).toBeDefined(), { timeout: 3000 })
    expect(result.current.isMissing).toBe(false)
  })

  it('목록에서 방금 완료한 할 일은, 저장이 끝나기 전에 상세를 열어도 완료로 보인다', async () => {
    const { getTodoDetail } = await import('../../api')
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    queryClient.setQueryData(['todos'], [makeTodo({ status: 'done', doneAt: '방금' })])
    await startSave(queryClient, 'todo-detail-1')
    vi.mocked(getTodoDetail).mockResolvedValueOnce(makeTodo({ description: '서버 설명' }))

    const { result } = renderHook(() => useTodoDetail({ id: 'todo-detail-1' }), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    })

    await waitFor(() =>
      expect(result.current.todo).toMatchObject({ status: 'done', doneAt: '방금', description: '서버 설명' }),
    )
  })
})
