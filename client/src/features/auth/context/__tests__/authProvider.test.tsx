import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render as rtlRender, screen, waitFor, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import type { ReactElement } from 'react'
import type { User } from 'firebase/auth'
import { signOut } from 'firebase/auth'
import * as Sentry from '@sentry/react'
import { AuthProvider } from '../authProvider'
import { useAuth } from '../useAuth'

let authStateCallback: ((user: User | null) => void) | null = null

const { disableMock } = vi.hoisted(() => ({ disableMock: vi.fn() }))
vi.mock('@/features/reminders/push/pushClient', () => ({ disablePushOnThisDevice: disableMock }))

vi.mock('@/shared/lib/firebase', () => ({
  auth: {},
  googleProvider: {},
}))

vi.mock('@/shared/lib/firestore', () => ({
  db: {},
}))

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: vi.fn((_auth, callback) => {
    authStateCallback = callback
    return vi.fn()
  }),
  signOut: vi.fn(),
}))

vi.mock('@sentry/react', () => ({
  setUser: vi.fn(),
}))

const mockUser = {
  uid: 'test-user-id',
  email: 'user@example.com',
  displayName: '테스트 사용자',
} as User

let queryClient = new QueryClient()
const render = (ui: ReactElement) => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } })
  return rtlRender(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>)
}

const Consumer = () => {
  const { user, loading } = useAuth()
  if (loading) return <div>로딩 중</div>
  return <div>{user ? `로그인: ${user.uid}` : '비로그인'}</div>
}

describe('refreshUser', () => {
  it('호출하면 같은 user 객체의 바뀐 필드를 다시 그린다', async () => {
    const user = { uid: 'u1', displayName: '수영 강' } as User
    const RefreshConsumer = () => {
      const { user, refreshUser } = useAuth()
      return (
        <div>
          <span>{user?.displayName}</span>
          <button onClick={refreshUser}>새로고침</button>
        </div>
      )
    }
    render(
      <AuthProvider>
        <RefreshConsumer />
      </AuthProvider>,
    )
    act(() => {
      authStateCallback?.(user)
    })
    await screen.findByText('수영 강')
    ;(user as { displayName: string }).displayName = '강수영'
    act(() => screen.getByText('새로고침').click())
    expect(screen.getByText('강수영')).toBeInTheDocument()
  })
})

describe('AuthProvider', () => {
  beforeEach(() => {
    authStateCallback = null
    vi.mocked(Sentry.setUser).mockClear()
    // 로그인 콜백을 부르는 테스트는 모두 힌트를 남기므로 테스트마다 비운다.
    localStorage.clear()
  })

  it('로그인 상태가 되면 Sentry.setUser에 uid만 전달하고 email은 전달하지 않는다', async () => {
    render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>,
    )

    act(() => {
      authStateCallback?.(mockUser)
    })

    await waitFor(() => {
      expect(screen.getByText('로그인: test-user-id')).toBeInTheDocument()
    })

    expect(Sentry.setUser).toHaveBeenCalledWith({ id: 'test-user-id' })
    const calledArg = vi.mocked(Sentry.setUser).mock.calls[0][0]
    expect(calledArg).not.toHaveProperty('email')
  })

  it('로그아웃 상태가 되면 Sentry.setUser에 null을 전달해 사용자 태그를 지운다', async () => {
    render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>,
    )

    act(() => {
      authStateCallback?.(null)
    })

    await waitFor(() => {
      expect(screen.getByText('비로그인')).toBeInTheDocument()
    })

    expect(Sentry.setUser).toHaveBeenCalledWith(null)
  })

  it('인증 상태를 다음 방문의 청크 선로딩 힌트로 남긴다(로그인 → 저장, 로그아웃 → 삭제)', async () => {
    render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>,
    )

    act(() => {
      authStateCallback?.(mockUser)
    })
    await waitFor(() => expect(localStorage.getItem('tododo:signedInHint')).toBe('1'))

    act(() => {
      authStateCallback?.(null)
    })
    await waitFor(() => expect(localStorage.getItem('tododo:signedInHint')).toBeNull())
  })
})

describe('계정이 바뀔 때 쿼리 캐시', () => {
  const A = { uid: 'user-a' } as User
  const B = { uid: 'user-b' } as User

  it('로그아웃하면 이전 계정의 캐시를 비운다', () => {
    render(<AuthProvider><Consumer /></AuthProvider>)
    act(() => authStateCallback?.(A))
    queryClient.setQueryData(['todos'], ['A의 할 일'])

    act(() => authStateCallback?.(null))

    expect(queryClient.getQueryData(['todos'])).toBeUndefined()
  })

  it('로그아웃을 거치지 않고 다른 계정으로 바뀌면(다른 탭) 떠 있는 화면도 새 계정 데이터로 다시 받는다', async () => {
    let respondB: (value: string) => void = () => {}
    const queryFn = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce('A의 할 일')
      .mockImplementationOnce(() => new Promise((resolve) => (respondB = resolve)))
    const Todos = () => {
      const { data } = useQuery({ queryKey: ['todos'], queryFn })
      return <div>{data ?? '불러오는 중'}</div>
    }
    render(<AuthProvider><Todos /></AuthProvider>)
    act(() => authStateCallback?.(A))
    await screen.findByText('A의 할 일')

    act(() => authStateCallback?.(B))

    // B의 응답이 오기 전에 이미 A의 데이터가 사라져야 한다.
    expect(await screen.findByText('불러오는 중')).toBeInTheDocument()
    expect(screen.queryByText('A의 할 일')).toBeNull()
    act(() => respondB('B의 할 일'))
    expect(await screen.findByText('B의 할 일')).toBeInTheDocument()
  })

  it('같은 계정으로 다시 불리거나 처음 로그인할 때는 비우지 않는다', () => {
    render(<AuthProvider><Consumer /></AuthProvider>)
    queryClient.setQueryData(['public'], 1)
    act(() => authStateCallback?.(A))
    act(() => authStateCallback?.(A))
    expect(queryClient.getQueryData(['public'])).toBe(1)
  })
})

const logoutViaProvider = async () => {
  let logout: () => Promise<void> = async () => {}
  const Grab = () => {
    logout = useAuth().logout
    return null
  }
  render(
    <AuthProvider>
      <Grab />
    </AuthProvider>,
  )
  await act(() => logout())
}

// Review Focus 5
describe('logout', () => {
  beforeEach(() => {
    disableMock.mockReset()
    vi.mocked(signOut).mockReset()
  })

  it('푸시 토큰을 먼저 해제한 뒤 로그아웃한다', async () => {
    const order: string[] = []
    disableMock.mockImplementation(async () => void order.push('disable'))
    vi.mocked(signOut).mockImplementation(async () => void order.push('signOut'))
    await logoutViaProvider()
    expect(order).toEqual(['disable', 'signOut'])
  })

  it('해제가 실패해도 로그아웃은 진행한다', async () => {
    disableMock.mockRejectedValue(new Error('offline'))
    await logoutViaProvider()
    expect(signOut).toHaveBeenCalled()
  })
})
