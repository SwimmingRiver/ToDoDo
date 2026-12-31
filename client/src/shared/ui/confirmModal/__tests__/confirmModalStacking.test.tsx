import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { createPortal } from 'react-dom'
import ConfirmModal from '../confirmModal'
import { setupUser } from '@/test/setupUser'

// AI 플랜·하위 할 일 창처럼 body 끝에 붙는 창 위에 확인창이 열리는 경우.
// 겹치는 순서가 같은 z-index에서는 DOM 순서로 정해지므로, 확인창이 뒤에 와야 위에 보인다.
describe('다른 창 위에 열린 확인창', () => {
  const ui = (isOpen: boolean, onCancel: () => void) => (
    <>
      {createPortal(<div role="dialog" aria-modal="true" aria-label="아래 창"><button>아래 버튼</button></div>, document.body)}
      <ConfirmModal isOpen={isOpen} title="확인" message="내용" onConfirm={vi.fn()} onCancel={onCancel} />
    </>
  )

  it('먼저 열린 창보다 뒤(위)에 놓이고 Esc와 Tab을 받는다', async () => {
    const onCancel = vi.fn()
    const user = setupUser()
    const { rerender } = render(ui(false, onCancel))
    rerender(ui(true, onCancel))

    const below = screen.getByLabelText('아래 창')
    const confirm = screen.getByRole('alertdialog')
    expect(below.compareDocumentPosition(confirm) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    await user.tab({ shift: true })
    expect(screen.getByText('삭제')).toHaveFocus()
    await user.tab()
    expect(screen.getByText('취소')).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalledTimes(1)
  })
})
