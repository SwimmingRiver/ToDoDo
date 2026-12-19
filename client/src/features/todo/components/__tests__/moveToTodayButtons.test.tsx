import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { setupUser } from '@/test/setupUser'
import { RowMoveButton, SectionMoveAllButton } from '../moveToTodayButtons'
import type { Todo } from '../../types/todo.type'

const move = vi.fn()
let isPending = false
vi.mock('../../hooks/useMoveTodosToToday', () => ({
  useMoveTodosToToday: () => ({ move, isPending }),
}))

const makeTodo = (id: string, title: string): Todo => ({
  id,
  userId: 'user-1',
  title,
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
})

beforeEach(() => {
  move.mockReset()
  isPending = false
})

describe('moveToTodayButtons', () => {
  it('행 버튼은 제목이 담긴 이름을 갖고 그 할 일만 옮긴다', async () => {
    const todo = makeTodo('a', '보고서')
    render(<RowMoveButton todo={todo} />)
    await setupUser().click(screen.getByRole('button', { name: '보고서 오늘로 옮기기' }))
    expect(move).toHaveBeenCalledWith([todo])
  })

  it('iconOnlyNarrow여도 이름은 그대로고 누르면 그 할 일만 옮긴다(좁은 폭에서는 아이콘만 보인다)', async () => {
    const todo = makeTodo('a', '보고서')
    render(<RowMoveButton todo={todo} iconOnlyNarrow />)
    const button = screen.getByRole('button', { name: '보고서 오늘로 옮기기' })
    expect(button).toHaveAttribute('title', '오늘로 옮기기')
    await setupUser().click(button)
    expect(move).toHaveBeenCalledWith([todo])
  })

  it('구간 버튼은 받은 할 일 전체를 넘긴다', async () => {
    const todos = [makeTodo('a', 'A'), makeTodo('b', 'B')]
    render(<SectionMoveAllButton todos={todos} />)
    await setupUser().click(screen.getByRole('button', { name: '모두 오늘로 옮기기' }))
    expect(move).toHaveBeenCalledWith(todos)
  })

  it('옮기는 중에는 두 버튼 모두 disabled', () => {
    isPending = true
    render(
      <>
        <RowMoveButton todo={makeTodo('a', 'A')} />
        <SectionMoveAllButton todos={[makeTodo('a', 'A')]} />
      </>,
    )
    expect(screen.getByRole('button', { name: 'A 오늘로 옮기기' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '모두 오늘로 옮기기' })).toBeDisabled()
  })
})
