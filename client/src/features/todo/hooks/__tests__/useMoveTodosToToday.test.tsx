import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useMoveTodosToToday } from '../useMoveTodosToToday'
import type { Todo } from '../../types/todo.type'

vi.mock('@/shared/lib/firebase', () => ({
  auth: { currentUser: { uid: 'test-user-id' } },
  googleProvider: {},
}))
vi.mock('@/shared/lib/firestore', () => ({ db: {} }))
vi.mock('../../api', () => ({ writeTodoDates: vi.fn() }))

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/shared/ui/toast/useToast', () => ({ useToast: () => toast }))

const makeTodo = (overrides: Partial<Todo> = {}): Todo => ({
  id: 'todo-1',
  userId: 'test-user-id',
  title: '할 일',
  status: 'todo',
  priority: 'medium',
  startAt: null,
  dueAt: null,
  doneAt: null,
  parentId: null,
  order: 0,
  recurrence: null,
  recurrenceId: null,
  createdAt: '2020-01-01T00:00:00.000Z',
  updatedAt: '2020-01-01T00:00:00.000Z',
  ...overrides,
})

const NOW = new Date(2026, 5, 15, 12, 0, 0)
const OLD_DUE = new Date(2026, 5, 10, 9, 30, 0).toISOString()

const setup = (cached: Todo[] = []) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  })
  queryClient.setQueryData(['todos'], cached)
  const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  const hook = renderHook(() => useMoveTodosToToday(), { wrapper })
  return { ...hook, queryClient, invalidateSpy }
}

const getAction = () => toast.success.mock.calls[0][2].action as { label: string; onClick: () => void }

describe('useMoveTodosToToday', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('성공 시 새 날짜를 쓰고 무효화하며 실행 취소 action이 있는 토스트를 띄운다', async () => {
    const { writeTodoDates } = await import('../../api')
    vi.mocked(writeTodoDates).mockResolvedValue(undefined)
    const todo = makeTodo({ dueAt: OLD_DUE })
    const { result, invalidateSpy } = setup([todo])

    await act(async () => {
      await result.current.move([todo])
    })

    expect(writeTodoDates).toHaveBeenCalledTimes(1)
    const written = vi.mocked(writeTodoDates).mock.calls[0][0]
    expect(written).toHaveLength(1)
    expect(written[0]).toEqual({ id: 'todo-1', dueAt: expect.any(String), startAt: null })
    expect(written[0]).not.toHaveProperty('prev')
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['todos'] })
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['todoDetail'] })
    expect(toast.success).toHaveBeenCalledWith(
      '1개를 오늘로 옮겼어요',
      undefined,
      expect.objectContaining({ duration: 6000, action: expect.objectContaining({ label: '실행 취소' }) }),
    )
  })

  it('실행 취소는 prev 값으로 되쓴다', async () => {
    const { writeTodoDates } = await import('../../api')
    vi.mocked(writeTodoDates).mockResolvedValue(undefined)
    const todo = makeTodo({ dueAt: OLD_DUE })
    const { result } = setup([todo])
    await act(async () => {
      await result.current.move([todo])
    })

    await act(async () => {
      getAction().onClick()
    })

    expect(writeTodoDates).toHaveBeenCalledTimes(2)
    expect(vi.mocked(writeTodoDates).mock.calls[1][0]).toEqual([
      { id: 'todo-1', dueAt: OLD_DUE, startAt: null },
    ])
  })

  it('실행 취소 사이에 완료된 항목은 되쓰지 않는다', async () => {
    const { writeTodoDates } = await import('../../api')
    vi.mocked(writeTodoDates).mockResolvedValue(undefined)
    const a = makeTodo({ id: 'a', dueAt: OLD_DUE })
    const b = makeTodo({ id: 'b', dueAt: OLD_DUE })
    const { result, queryClient } = setup([a, b])
    await act(async () => {
      await result.current.move([a, b])
    })
    queryClient.setQueryData(['todos'], [{ ...a, status: 'done' }, b])

    await act(async () => {
      getAction().onClick()
    })

    const undoWrite = vi.mocked(writeTodoDates).mock.calls[1][0]
    expect(undoWrite.map((u) => u.id)).toEqual(['b'])
  })

  it('실행 취소 전에 삭제된 항목은 빼고 나머지만 되쓴다', async () => {
    const { writeTodoDates } = await import('../../api')
    vi.mocked(writeTodoDates).mockResolvedValue(undefined)
    const a = makeTodo({ id: 'a', dueAt: OLD_DUE })
    const b = makeTodo({ id: 'b', dueAt: OLD_DUE })
    const { result, queryClient } = setup([a, b])
    await act(async () => {
      await result.current.move([a, b])
    })
    queryClient.setQueryData(['todos'], [b])

    await act(async () => {
      getAction().onClick()
    })

    expect(vi.mocked(writeTodoDates).mock.calls[1][0].map((u) => u.id)).toEqual(['b'])
  })

  it('캐시가 없으면(undefined) 전부 되쓴다', async () => {
    const { writeTodoDates } = await import('../../api')
    vi.mocked(writeTodoDates).mockResolvedValue(undefined)
    const a = makeTodo({ id: 'a', dueAt: OLD_DUE })
    const b = makeTodo({ id: 'b', dueAt: OLD_DUE })
    const { result, queryClient } = setup([a, b])
    await act(async () => {
      await result.current.move([a, b])
    })
    queryClient.removeQueries({ queryKey: ['todos'] })

    await act(async () => {
      getAction().onClick()
    })

    expect(vi.mocked(writeTodoDates).mock.calls[1][0].map((u) => u.id)).toEqual(['a', 'b'])
  })

  it('모두 삭제됐으면 되쓰지 않는다', async () => {
    const { writeTodoDates } = await import('../../api')
    vi.mocked(writeTodoDates).mockResolvedValue(undefined)
    const a = makeTodo({ id: 'a', dueAt: OLD_DUE })
    const { result, queryClient } = setup([a])
    await act(async () => {
      await result.current.move([a])
    })
    queryClient.setQueryData(['todos'], [])

    await act(async () => {
      getAction().onClick()
    })

    expect(writeTodoDates).toHaveBeenCalledTimes(1)
  })

  it('실행 취소를 두 번 눌러도 한 번만 쓴다', async () => {
    const { writeTodoDates } = await import('../../api')
    vi.mocked(writeTodoDates).mockResolvedValue(undefined)
    const todo = makeTodo({ dueAt: OLD_DUE })
    const { result } = setup([todo])
    await act(async () => {
      await result.current.move([todo])
    })
    const { onClick } = getAction()

    await act(async () => {
      onClick()
      onClick()
    })

    expect(writeTodoDates).toHaveBeenCalledTimes(2)
  })

  it('쓰기 실패 시 에러 토스트를 띄우고 todos를 무효화한다', async () => {
    const { writeTodoDates } = await import('../../api')
    vi.mocked(writeTodoDates).mockRejectedValue(new Error('boom'))
    const todo = makeTodo({ dueAt: OLD_DUE })
    const { result, invalidateSpy } = setup([todo])

    await act(async () => {
      await result.current.move([todo])
    })

    expect(toast.error).toHaveBeenCalledWith('옮기지 못했어요', '잠시 후 다시 시도해 주세요')
    expect(toast.success).not.toHaveBeenCalled()
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['todos'] })
  })

  it('pending 중 두 번째 move는 무시한다', async () => {
    const { writeTodoDates } = await import('../../api')
    let resolve!: () => void
    vi.mocked(writeTodoDates).mockImplementation(() => new Promise<void>((r) => { resolve = r }))
    const todo = makeTodo({ dueAt: OLD_DUE })
    const { result } = setup([todo])

    let first!: Promise<void>
    act(() => {
      first = result.current.move([todo])
    })
    await waitFor(() => expect(result.current.isPending).toBe(true))
    await act(async () => {
      await result.current.move([todo])
    })
    expect(writeTodoDates).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolve()
      await first
    })
    expect(toast.success).toHaveBeenCalledTimes(1)
  })

  it('무효화(새로 받아오기)가 끝나기 전에는 pending이 풀리지 않는다', async () => {
    const { writeTodoDates } = await import('../../api')
    vi.mocked(writeTodoDates).mockResolvedValue(undefined)
    const todo = makeTodo({ dueAt: OLD_DUE })
    const { result, invalidateSpy } = setup([todo])
    const resolvers: Array<() => void> = []
    invalidateSpy.mockImplementation(() => new Promise<void>((r) => { resolvers.push(r) }))

    let first!: Promise<void>
    act(() => {
      first = result.current.move([todo])
    })
    await waitFor(() => expect(invalidateSpy).toHaveBeenCalled())
    expect(result.current.isPending).toBe(true)
    // 가드가 살아 있으므로 같은 항목을 다시 옮기려 해도 쓰지 않는다.
    await act(async () => {
      await result.current.move([todo])
    })
    expect(writeTodoDates).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolvers.forEach((r) => r())
      await first
    })
    expect(result.current.isPending).toBe(false)
  })

  it('쓰기 실패여도 무효화가 끝난 뒤에 pending이 풀린다', async () => {
    const { writeTodoDates } = await import('../../api')
    vi.mocked(writeTodoDates).mockRejectedValue(new Error('boom'))
    const todo = makeTodo({ dueAt: OLD_DUE })
    const { result, invalidateSpy } = setup([todo])
    const resolvers: Array<() => void> = []
    invalidateSpy.mockImplementation(() => new Promise<void>((r) => { resolvers.push(r) }))

    let first!: Promise<void>
    act(() => {
      first = result.current.move([todo])
    })
    await waitFor(() => expect(invalidateSpy).toHaveBeenCalled())
    expect(result.current.isPending).toBe(true)

    await act(async () => {
      resolvers.forEach((r) => r())
      await first
    })
    expect(result.current.isPending).toBe(false)
    expect(toast.error).toHaveBeenCalledWith('옮기지 못했어요', '잠시 후 다시 시도해 주세요')
  })

  it('반복 회차만 넘기면 쓰기도 토스트도 없다', async () => {
    const { writeTodoDates } = await import('../../api')
    const todo = makeTodo({ dueAt: OLD_DUE, recurrenceId: 'rec-1' })
    const { result } = setup([todo])

    await act(async () => {
      await result.current.move([todo])
    })

    expect(writeTodoDates).not.toHaveBeenCalled()
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
  })
})
