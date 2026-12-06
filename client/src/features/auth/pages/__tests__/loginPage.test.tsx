import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import LoginPage from '../loginPage'
import { AuthContext } from '../../context/authContext'
import { signInWithGoogle, signInWithApple, consumeLinkedNotice } from '../../api/signIn'
import { warmUpPopupResolver } from '../../api/warmUpPopup'
import type { User } from 'firebase/auth'

vi.mock('../../api/signIn', () => ({
  signInWithGoogle: vi.fn(),
  signInWithApple: vi.fn(),
  consumeLinkedNotice: vi.fn(),
}))

vi.mock('../../api/warmUpPopup', () => ({ warmUpPopupResolver: vi.fn() }))

const toastInfo = vi.fn()
vi.mock('@/shared', () => ({
  useToast: () => ({ info: toastInfo }),
}))

const refreshUser = vi.fn()
const mockAuthContext = (user: User | null, loading = false) => ({
  user,
  loading,
  logout: vi.fn().mockResolvedValue(undefined),
  refreshUser,
})

const mockUser = {
  uid: 'test-user-id',
  email: 'test@example.com',
  displayName: '테스트 사용자',
} as User

const AFTER_OPEN = new Date('2026-12-28T00:00:00+09:00')
const BEFORE_OPEN = new Date('2026-12-27T23:59:59+09:00')

const renderLogin = (user: User | null = null, loading = false) =>
  render(
    <MemoryRouter initialEntries={['/login']}>
      <AuthContext.Provider value={mockAuthContext(user, loading)}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/today" element={<div>투데이 페이지</div>} />
          <Route path="/" element={<div>홈</div>} />
        </Routes>
      </AuthContext.Provider>
    </MemoryRouter>,
  )

const credential = { user: mockUser }

beforeEach(() => {
  // 로컬 .env에 미리보기가 켜져 있어도 공개 시각 테스트가 흔들리지 않게 비운다.
  vi.stubEnv('VITE_APPLE_LOGIN_PREVIEW', '')
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AFTER_OPEN)
  vi.mocked(signInWithGoogle).mockResolvedValue(credential as never)
  vi.mocked(signInWithApple).mockResolvedValue(credential as never)
  vi.mocked(consumeLinkedNotice).mockReturnValue(false)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('LoginPage 컴포넌트', () => {
  it('이미 로그인된 사용자는 /today로 리다이렉트되어야 한다', () => {
    renderLogin(mockUser)
    expect(screen.getByText('투데이 페이지')).toBeInTheDocument()
    expect(screen.queryByText('Google로 로그인')).not.toBeInTheDocument()
  })

  it('비로그인 사용자는 로그인 화면을 볼 수 있어야 한다', () => {
    renderLogin()
    expect(screen.getByText('Google로 로그인')).toBeInTheDocument()
  })

  it('도도 이미지(장식)·ToDoDo 제목·소개말을 순서대로 보여 준다', () => {
    const { container } = renderLogin()
    const dodo = container.querySelector('img')
    expect(dodo).toHaveAttribute('alt', '')
    expect(screen.getByRole('heading', { level: 1, name: 'ToDoDo' })).toBeInTheDocument()
    expect(screen.getByText('오늘 할 일, 도도랑 가볍게 끝내요')).toBeInTheDocument()
  })

  it('도도 뒤 흰 배경은 다크 모드에서만 깔린다(라이트는 지금 모습 그대로)', () => {
    const { container, unmount } = renderLogin()
    const frameBg = () => getComputedStyle(container.querySelector('img')!.parentElement!).backgroundColor
    expect(frameBg()).not.toBe('rgb(255, 255, 255)')
    unmount()

    document.documentElement.setAttribute('data-theme', 'dark')
    try {
      const dark = renderLogin()
      expect(
        getComputedStyle(dark.container.querySelector('img')!.parentElement!).backgroundColor,
      ).toBe('rgb(255, 255, 255)')
    } finally {
      document.documentElement.removeAttribute('data-theme')
    }
  })

  it('로그인 없이 체험하기 링크는 /guest로 간다(랜딩과 같은 문구)', () => {
    renderLogin()
    expect(screen.getByRole('link', { name: '로그인 없이 체험하기' })).toHaveAttribute('href', '/guest')
  })

  it('인증 로딩 중에는 아무것도 렌더링하지 않아야 한다', () => {
    const { container } = renderLogin(null, true)
    expect(container.firstChild).toBeNull()
  })

  it('Google 로그인 클릭 시 signInWithGoogle을 호출하고 홈으로 이동한다', async () => {
    renderLogin()
    fireEvent.click(screen.getByText('Google로 로그인'))
    await waitFor(() => expect(screen.getByText('홈')).toBeInTheDocument())
    expect(signInWithGoogle).toHaveBeenCalled()
    expect(refreshUser).not.toHaveBeenCalled()
  })

  describe('Apple 로그인', () => {
    it('공개 전에는 Apple 버튼과 이메일 가리기 안내가 없다', () => {
      vi.setSystemTime(BEFORE_OPEN)
      renderLogin()
      expect(screen.queryByText('Apple로 로그인')).not.toBeInTheDocument()
      expect(screen.queryByText('이전에 Google로 가입했다면 Google로 로그인해 주세요.')).not.toBeInTheDocument()
    })

    it('공개 후에는 버튼과 안내가 보이고 클릭 시 signInWithApple을 호출한다', async () => {
      renderLogin()
      expect(screen.getByText('이전에 Google로 가입했다면 Google로 로그인해 주세요.')).toBeInTheDocument()
      fireEvent.click(screen.getByText('Apple로 로그인'))
      await waitFor(() => expect(signInWithApple).toHaveBeenCalled())
    })

    it('Apple 로그인 성공 시 refreshUser를 호출한다', async () => {
      renderLogin()
      fireEvent.click(screen.getByText('Apple로 로그인'))
      await waitFor(() => expect(refreshUser).toHaveBeenCalled())
    })

    it('다른 방법으로 가입된 이메일이면 충돌 문구를 보여준다', async () => {
      vi.mocked(signInWithApple).mockRejectedValue({ code: 'auth/account-exists-with-different-credential' })
      renderLogin()
      fireEvent.click(screen.getByText('Apple로 로그인'))
      expect(
        await screen.findByText('이미 다른 방법으로 가입된 이메일이에요. 그 방법으로 로그인해 주세요.'),
      ).toBeInTheDocument()
    })

    it('사용자가 팝업을 닫으면 오류 문구를 보여주지 않는다', async () => {
      vi.mocked(signInWithApple).mockRejectedValue({ code: 'auth/popup-closed-by-user' })
      renderLogin()
      fireEvent.click(screen.getByText('Apple로 로그인'))
      await waitFor(() => expect(signInWithApple).toHaveBeenCalled())
      await waitFor(() => expect(screen.getByText('Apple로 로그인')).not.toBeDisabled())
      expect(screen.queryByText(/못했어요|이미 다른 방법/)).not.toBeInTheDocument()
    })

    it('그 밖의 실패는 기존 오류 문구를 보여준다', async () => {
      vi.mocked(signInWithApple).mockRejectedValue({ code: 'auth/network-request-failed' })
      renderLogin()
      fireEvent.click(screen.getByText('Apple로 로그인'))
      expect(await screen.findByText('로그인하지 못했어요. 다시 시도해주세요.')).toBeInTheDocument()
    })
  })

  it('연결 안내 대상이면 토스트를 한 번 띄운다', async () => {
    vi.mocked(consumeLinkedNotice).mockReturnValue(true)
    renderLogin()
    fireEvent.click(screen.getByText('Google로 로그인'))
    await waitFor(() => expect(screen.getByText('홈')).toBeInTheDocument())
    expect(toastInfo).toHaveBeenCalledTimes(1)
    expect(toastInfo).toHaveBeenCalledWith('이제 Google·Apple 둘 다로 로그인할 수 있어요')
  })

  it('로그인 화면에 들어오면 팝업 처리기를 미리 준비한다(Safari 첫 팝업 차단 방지)', () => {
    renderLogin()
    expect(warmUpPopupResolver).toHaveBeenCalledTimes(1)
  })

  it('이미 로그인된 사용자면 팝업 처리기를 준비하지 않는다', () => {
    renderLogin(mockUser)
    expect(warmUpPopupResolver).not.toHaveBeenCalled()
  })

  it('팝업이 차단되면 한 번 더 누르라고 안내한다', async () => {
    vi.mocked(signInWithGoogle).mockRejectedValue({ code: 'auth/popup-blocked' })
    renderLogin()
    fireEvent.click(screen.getByText('Google로 로그인'))
    expect(await screen.findByText('로그인 창이 열리지 않았어요. 한 번 더 눌러 주세요.')).toBeInTheDocument()
  })
})
