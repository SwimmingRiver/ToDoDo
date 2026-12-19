import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { planMoveToToday } from '../moveToToday'
import type { Todo } from '../../types/todo.type'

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
  createdAt: '2026-06-14T00:00:00.000Z',
  updatedAt: '2026-06-14T00:00:00.000Z',
  ...overrides,
})

// 로컬 시각 기준으로 오늘에서 offsetDays 만큼 떨어진 날의 h:m 을 UTC ISO로 만든다.
const localIso = (base: Date, offsetDays: number, h: number, m = 0, s = 0, ms = 0): string => {
  const d = new Date(base)
  d.setDate(d.getDate() + offsetDays)
  d.setHours(h, m, s, ms)
  return d.toISOString()
}

const ymd = (d: Date) => [d.getFullYear(), d.getMonth(), d.getDate()]

describe('planMoveToToday', () => {
  const NOW = new Date(2026, 5, 14, 9, 0, 0)

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('마감이 있으면 날짜만 오늘로, 로컬 시각(18:30:15.123)은 유지한다', () => {
    const dueAt = localIso(NOW, -3, 18, 30, 15, 123)
    const { patches, skipped } = planMoveToToday([makeTodo({ dueAt })], NOW)
    expect(skipped).toEqual([])
    expect(patches).toHaveLength(1)
    const next = new Date(patches[0].dueAt as string)
    expect(ymd(next)).toEqual(ymd(NOW))
    expect([next.getHours(), next.getMinutes(), next.getSeconds(), next.getMilliseconds()]).toEqual([18, 30, 15, 123])
    expect(patches[0].startAt).toBeNull()
  })

  it('시작만 있으면 startAt을 오늘 로컬 00:00으로, dueAt은 null 유지', () => {
    const startAt = localIso(NOW, -2, 10, 0)
    const { patches } = planMoveToToday([makeTodo({ startAt })], NOW)
    expect(patches[0].dueAt).toBeNull()
    const s = new Date(patches[0].startAt as string)
    expect(ymd(s)).toEqual(ymd(NOW))
    expect([s.getHours(), s.getMinutes(), s.getSeconds(), s.getMilliseconds()]).toEqual([0, 0, 0, 0])
  })

  it('기간 일정은 startAt을 그대로 두고 dueAt만 옮긴다', () => {
    const startAt = localIso(NOW, -5, 9, 0)
    const dueAt = localIso(NOW, -2, 17, 45)
    const { patches } = planMoveToToday([makeTodo({ startAt, dueAt })], NOW)
    expect(patches[0].startAt).toBe(startAt)
    expect(new Date(patches[0].dueAt as string).getHours()).toBe(17)
  })

  it('prev에 원래 값을 담는다', () => {
    const startAt = localIso(NOW, -5, 9, 0)
    const dueAt = localIso(NOW, -2, 17, 45)
    const { patches } = planMoveToToday([makeTodo({ startAt, dueAt })], NOW)
    expect(patches[0].prev).toEqual({ startAt, dueAt })
  })

  it('반복 회차는 patches에 넣지 않고 skipped로 보낸다', () => {
    const t = makeTodo({ id: 'rec', recurrenceId: 'r1', dueAt: localIso(NOW, -1, 10) })
    const { patches, skipped } = planMoveToToday([t], NOW)
    expect(patches).toEqual([])
    expect(skipped).toEqual(['rec'])
  })

  it('완료·overdueArchived·아직 지나지 않은 항목은 어디에도 넣지 않는다', () => {
    const past = localIso(NOW, -1, 10)
    const todos = [
      makeTodo({ id: 'done', status: 'done', dueAt: past }),
      makeTodo({ id: 'arch', overdueArchived: true, dueAt: past }),
      makeTodo({ id: 'doneRec', status: 'done', recurrenceId: 'r', dueAt: past }),
      makeTodo({ id: 'future', dueAt: localIso(NOW, 1, 10) }),
      makeTodo({ id: 'nodate' }),
    ]
    expect(planMoveToToday(todos, NOW)).toEqual({ patches: [], skipped: [] })
  })

  it('시작이 새 마감보다 늦은 가공 입력은 skipped', () => {
    // dueAt은 과거지만 startAt이 오늘 늦은 시각 → 새 마감(오늘 08:00) < 시작(오늘 20:00)
    const dueAt = localIso(NOW, -1, 8, 0)
    const startAt = localIso(NOW, 0, 20, 0)
    const { patches, skipped } = planMoveToToday([makeTodo({ id: 'bad', startAt, dueAt })], NOW)
    expect(patches).toEqual([])
    expect(skipped).toEqual(['bad'])
  })

  it('now를 생략하면 현재(시스템) 시각을 쓴다', () => {
    const { patches } = planMoveToToday([makeTodo({ dueAt: localIso(NOW, -1, 10) })])
    expect(ymd(new Date(patches[0].dueAt as string))).toEqual(ymd(NOW))
  })

  describe('자정 경계', () => {
    it.each([
      ['23:59', 23, 59, 59, 999],
      ['00:00', 0, 0, 0, 0],
    ])('로컬 %s에도 오늘 날짜가 어제·내일로 밀리지 않는다', (_l, h, m, s, ms) => {
      const now = new Date(2026, 5, 14, h, m, s, ms)
      vi.setSystemTime(now)
      const dueAt = localIso(now, -2, 18, 30)
      const { patches } = planMoveToToday([makeTodo({ dueAt })], now)
      const next = new Date(patches[0].dueAt as string)
      expect(ymd(next)).toEqual(ymd(now))
      expect([next.getHours(), next.getMinutes()]).toEqual([18, 30])
    })

    it('오늘 00:00 마감은 지나지 않았으므로 대상이 아니다, 어제 23:59는 대상', () => {
      const now = new Date(2026, 5, 14, 0, 0, 0, 0)
      const today0 = localIso(now, 0, 0, 0)
      const yest = localIso(now, -1, 23, 59)
      const { patches } = planMoveToToday(
        [makeTodo({ id: 'a', dueAt: today0 }), makeTodo({ id: 'b', dueAt: yest })],
        now,
      )
      expect(patches.map((p) => p.id)).toEqual(['b'])
    })
  })

  describe('DST 전환(로컬 getter로 단언, TZ 무관)', () => {
    // 해당 연도 3월 둘째 일요일(미국 DST 시작일)
    const secondSundayMarch = (year: number) => {
      const d = new Date(year, 2, 1)
      d.setDate(1 + ((7 - d.getDay()) % 7) + 7)
      return d
    }

    it('전환일 직전·직후 now에서도 날짜와 로컬 시각이 유지된다', () => {
      const sun = secondSundayMarch(2027)
      const before = new Date(sun)
      before.setDate(sun.getDate() - 1)
      before.setHours(23, 30, 0, 0)
      const after = new Date(sun)
      after.setHours(12, 0, 0, 0)
      for (const now of [before, after]) {
        vi.setSystemTime(now)
        const dueAt = localIso(now, -3, 18, 30)
        const { patches } = planMoveToToday([makeTodo({ dueAt })], now)
        const next = new Date(patches[0].dueAt as string)
        expect(ymd(next)).toEqual(ymd(now))
        expect([next.getHours(), next.getMinutes()]).toEqual([18, 30])
      }
    })

    it('전환일 당일 00:00의 시작만 일정은 그날 로컬 00:00이 된다', () => {
      const now = secondSundayMarch(2027)
      now.setHours(0, 0, 0, 0)
      vi.setSystemTime(new Date(now.getTime() + 3600_000))
      const startAt = localIso(now, -2, 10, 0)
      const { patches } = planMoveToToday([makeTodo({ startAt })], new Date(now.getTime() + 3600_000))
      const s = new Date(patches[0].startAt as string)
      expect(ymd(s)).toEqual(ymd(now))
      expect([s.getHours(), s.getMinutes()]).toEqual([0, 0])
    })
  })
})
