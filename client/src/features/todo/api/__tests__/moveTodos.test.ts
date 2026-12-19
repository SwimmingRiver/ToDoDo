import { describe, it, expect, vi, beforeEach } from 'vitest'

const { mockAuth } = vi.hoisted(() => ({
  mockAuth: { currentUser: { uid: 'test-user-id' } } as { currentUser: { uid: string } | null },
}))

vi.mock('@/shared/lib/firebase', () => ({ auth: mockAuth, googleProvider: {} }))
vi.mock('@/shared/lib/firestore', () => ({ db: { __fake: 'db' } }))
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  addDoc: vi.fn(),
  getDocs: vi.fn(),
  doc: vi.fn((...args: unknown[]) => ({ id: args[2] })),
  updateDoc: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  getDoc: vi.fn(),
  writeBatch: vi.fn(),
}))

const makeBatch = () => ({
  set: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  commit: vi.fn().mockResolvedValue(undefined),
})

const makeUpdates = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `todo-${i}`,
    dueAt: '2026-01-01T09:00:00.000Z',
    startAt: null,
  }))

describe('writeTodoDates', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuth.currentUser = { uid: 'test-user-id' }
  })

  it('문서마다 dueAt/startAt/updatedAt을 update하고 한 번 commit한다', async () => {
    const { writeBatch } = await import('firebase/firestore')
    const { writeTodoDates } = await import('../todoApi')
    const batch = makeBatch()
    vi.mocked(writeBatch).mockReturnValue(batch as unknown as ReturnType<typeof writeBatch>)

    await writeTodoDates(makeUpdates(2))

    expect(batch.update).toHaveBeenCalledTimes(2)
    expect(batch.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'todo-0' }),
      { dueAt: '2026-01-01T09:00:00.000Z', startAt: null, updatedAt: expect.any(String) },
    )
    expect(batch.commit).toHaveBeenCalledTimes(1)
  })

  it('501개면 batch를 2번 만들어 500/1로 나눠 commit한다', async () => {
    const { writeBatch } = await import('firebase/firestore')
    const { writeTodoDates } = await import('../todoApi')
    const batches = [makeBatch(), makeBatch()]
    vi.mocked(writeBatch)
      .mockReturnValueOnce(batches[0] as unknown as ReturnType<typeof writeBatch>)
      .mockReturnValueOnce(batches[1] as unknown as ReturnType<typeof writeBatch>)

    await writeTodoDates(makeUpdates(501))

    expect(writeBatch).toHaveBeenCalledTimes(2)
    expect(batches[0].update).toHaveBeenCalledTimes(500)
    expect(batches[1].update).toHaveBeenCalledTimes(1)
    expect(batches[0].commit).toHaveBeenCalledTimes(1)
    expect(batches[1].commit).toHaveBeenCalledTimes(1)
  })

  it('0개면 batch를 만들지 않고 commit하지 않는다', async () => {
    const { writeBatch } = await import('firebase/firestore')
    const { writeTodoDates } = await import('../todoApi')

    await writeTodoDates([])

    expect(writeBatch).not.toHaveBeenCalled()
  })

  it('인증되지 않았으면 에러를 던진다', async () => {
    const { writeTodoDates } = await import('../todoApi')
    mockAuth.currentUser = null

    await expect(writeTodoDates(makeUpdates(1))).rejects.toThrow('Not authenticated')
  })
})
