import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import Login from '../Login'
import { trpc } from '@/trpc'
import { useAuthStore } from '@/stores/auth.store'
import { useUIStore } from '@/stores/ui.store'

// Mock modules
vi.mock('@/trpc', () => ({
  trpc: {
    auth: {
      login: {
        useMutation: vi.fn(),
      },
    },
  },
}))

vi.mock('@/stores/auth.store', () => ({
  useAuthStore: vi.fn(),
}))

vi.mock('@/stores/ui.store', () => ({
  useUIStore: vi.fn(),
}))

// Login branches on window.__ELECTRON__: the tRPC mutation path (under test)
// is the desktop path; the web path goes through webAuth instead.
vi.mock('@/auth/webAuth', () => ({
  webLogin: vi.fn().mockRejectedValue(new Error('web login not available in tests')),
}))

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

describe('Login Page (Phase 4.2)', () => {
  let mockSetAuth: ReturnType<typeof vi.fn>
  let mockAddToast: ReturnType<typeof vi.fn>
  let mockMutate: ReturnType<typeof vi.fn>

  beforeEach(() => {
    mockSetAuth = vi.fn()
    mockAddToast = vi.fn()
    mockMutate = vi.fn()
    mockNavigate.mockClear()

    vi.mocked(useAuthStore).mockReturnValue(mockSetAuth)
    vi.mocked(useUIStore).mockReturnValue(mockAddToast)
    // Exercise the desktop (tRPC) login path
    window.__ELECTRON__ = true
  })

  const renderLogin = () => {
    return render(
      <BrowserRouter>
        <Login />
      </BrowserRouter>
    )
  }

  it('renders login form with username and password fields', () => {
    vi.mocked(trpc.auth.login.useMutation).mockReturnValue({
      mutate: mockMutate,
      isPending: false,
      error: null,
    } as any)

    renderLogin()

    expect(screen.getByLabelText(/username/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument()
  })

  it('password field has type="password"', () => {
    vi.mocked(trpc.auth.login.useMutation).mockReturnValue({
      mutate: mockMutate,
      isPending: false,
      error: null,
    } as any)

    renderLogin()

    const passwordField = screen.getByLabelText(/password/i)
    expect(passwordField).toHaveAttribute('type', 'password')
  })

  it('shows validation error when username is empty', async () => {
    vi.mocked(trpc.auth.login.useMutation).mockReturnValue({
      mutate: mockMutate,
      isPending: false,
      error: null,
    } as any)

    renderLogin()

    const submitButton = screen.getByRole('button', { name: /sign in/i })
    fireEvent.click(submitButton)

    await waitFor(() => {
      expect(screen.getByText('Username is required')).toBeInTheDocument()
    })

    expect(mockMutate).not.toHaveBeenCalled()
  })

  it('shows validation error when password is empty', async () => {
    vi.mocked(trpc.auth.login.useMutation).mockReturnValue({
      mutate: mockMutate,
      isPending: false,
      error: null,
    } as any)

    renderLogin()

    const usernameField = screen.getByLabelText(/username/i)
    fireEvent.change(usernameField, { target: { value: 'admin' } })

    const submitButton = screen.getByRole('button', { name: /sign in/i })
    fireEvent.click(submitButton)

    await waitFor(() => {
      expect(screen.getByText('Password is required')).toBeInTheDocument()
    })

    expect(mockMutate).not.toHaveBeenCalled()
  })

  it('calls login mutation with username and password on submit', async () => {
    vi.mocked(trpc.auth.login.useMutation).mockReturnValue({
      mutate: mockMutate,
      isPending: false,
      error: null,
    } as any)

    renderLogin()

    const usernameField = screen.getByLabelText(/username/i)
    const passwordField = screen.getByLabelText(/password/i)

    fireEvent.change(usernameField, { target: { value: 'admin' } })
    fireEvent.change(passwordField, { target: { value: 'password123' } })

    const submitButton = screen.getByRole('button', { name: /sign in/i })
    fireEvent.click(submitButton)

    await waitFor(() => {
      expect(mockMutate).toHaveBeenCalledWith({
        username: 'admin',
        password: 'password123',
      })
    })
  })

  it('shows error message on failed login', () => {
    const mockError = { message: 'Invalid username or password' }
    vi.mocked(trpc.auth.login.useMutation).mockReturnValue({
      mutate: mockMutate,
      isPending: false,
      error: mockError,
    } as any)

    renderLogin()

    expect(screen.getByText('Invalid username or password')).toBeInTheDocument()
  })

  it('navigates to / on successful login', async () => {
    const mockOnSuccess = vi.fn()
    vi.mocked(trpc.auth.login.useMutation).mockImplementation((options: any) => {
      mockOnSuccess.mockImplementation(() => {
        options.onSuccess({ user: { id: 1, username: 'admin' }, token: 'test-token' })
      })
      return {
        mutate: (data: any) => {
          mockOnSuccess()
        },
        isPending: false,
        error: null,
      } as any
    })

    renderLogin()

    const usernameField = screen.getByLabelText(/username/i)
    const passwordField = screen.getByLabelText(/password/i)

    fireEvent.change(usernameField, { target: { value: 'admin' } })
    fireEvent.change(passwordField, { target: { value: 'password123' } })

    const submitButton = screen.getByRole('button', { name: /sign in/i })
    fireEvent.click(submitButton)

    await waitFor(() => {
      expect(mockSetAuth).toHaveBeenCalledWith(
        { id: 1, username: 'admin' },
        'test-token'
      )
      expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true })
    })
  })

  it('shows loading state during login', () => {
    vi.mocked(trpc.auth.login.useMutation).mockReturnValue({
      mutate: mockMutate,
      isPending: true,
      error: null,
    } as any)

    renderLogin()

    expect(screen.getByText('Signing in…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /signing in/i })).toBeDisabled()
  })

  it('does not store credentials in localStorage', () => {
    vi.mocked(trpc.auth.login.useMutation).mockReturnValue({
      mutate: mockMutate,
      isPending: false,
      error: null,
    } as any)

    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem')

    renderLogin()

    const usernameField = screen.getByLabelText(/username/i)
    const passwordField = screen.getByLabelText(/password/i)

    fireEvent.change(usernameField, { target: { value: 'admin' } })
    fireEvent.change(passwordField, { target: { value: 'password123' } })

    // Verify no localStorage.setItem was called with password
    const passwordCalls = setItemSpy.mock.calls.filter(
      ([key, value]) => value && value.includes('password123')
    )
    expect(passwordCalls).toHaveLength(0)

    setItemSpy.mockRestore()
  })
})
