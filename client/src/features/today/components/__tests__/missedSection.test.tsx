import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import MissedSection from '../missedSection'
import type { Todo } from '@/features/todo/types/todo.type'

const makeTodo = (overrides: Partial<Todo> = {}): Todo => ({
  id: 'todo-1',
  userId: 'user-1',
  title: '놓친 할 일',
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

const renderSection = (todos: Todo[]) =>
  render(
    <MemoryRouter>
      <MissedSection
        todos={todos}
        selectedDate="2026-07-31"
        onToggleDone={vi.fn()}
        onOpen={vi.fn()}
      />
    </MemoryRouter>,
  )

describe('MissedSection 컴포넌트', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 6, 31, 9, 0))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('항목이 0개면 아무것도 렌더하지 않아야 한다', () => {
    const { container } = renderSection([])
    expect(container).toBeEmptyDOMElement()
  })

  it('제목 헤딩은 "놓친 일"이어야 한다', () => {
    renderSection([makeTodo({ dueAt: new Date(2026, 6, 30, 12, 0).toISOString() })])
    expect(screen.getByRole('heading', { name: '놓친 일' })).toBeInTheDocument()
  })

  it('마감이 어제인 항목에 "어제"를 표시해야 한다', () => {
    renderSection([makeTodo({ dueAt: new Date(2026, 6, 30, 12, 0).toISOString() })])
    expect(screen.getByText('어제')).toBeInTheDocument()
  })

  it('3일 전 항목에는 "3일 전"을 표시해야 한다', () => {
    renderSection([makeTodo({ dueAt: new Date(2026, 6, 28, 12, 0).toISOString() })])
    expect(screen.getByText('3일 전')).toBeInTheDocument()
  })

  it('5개를 넘으면 처음 5개만 보이고 "N개 더 보기"로 펼쳐야 한다', () => {
    const todos = Array.from({ length: 7 }, (_, i) =>
      makeTodo({
        id: `t${i}`,
        title: `놓친 ${i}`,
        dueAt: new Date(2026, 6, 30, 12, 0).toISOString(),
      }),
    )
    renderSection(todos)

    expect(screen.getAllByRole('checkbox')).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: '2개 더 보기' }))
    expect(screen.getAllByRole('checkbox')).toHaveLength(7)
    expect(screen.queryByRole('button', { name: /더 보기/ })).not.toBeInTheDocument()
  })

  it('5개 이하면 더 보기 버튼이 없어야 한다', () => {
    const todos = Array.from({ length: 5 }, (_, i) =>
      makeTodo({ id: `t${i}`, dueAt: new Date(2026, 6, 30, 12, 0).toISOString() }),
    )
    renderSection(todos)
    expect(screen.queryByRole('button', { name: /더 보기/ })).not.toBeInTheDocument()
  })
})
