import React, { createContext, useContext, useState, useEffect } from 'react'
import axiosClient from '../api/axiosClient'
import toast from 'react-hot-toast'

const AuthContext = createContext(null)

function cacheProfile(user) {
  // Keep the private image in memory only, even when login returns a profile.
  const cached = { ...user }
  delete cached.avatar
  localStorage.setItem('user_info', JSON.stringify(cached))
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    const savedUser = localStorage.getItem('user_info')
    return savedUser ? JSON.parse(savedUser) : null
  })
  const [token, setToken] = useState(() => localStorage.getItem('access_token') || null)
  const [loading, setLoading] = useState(true)

  // بارگذاری و اعتبارسنجی اولیه وضعیت ورود
  useEffect(() => {
    const initAuth = async () => {
      const storedToken = localStorage.getItem('access_token')
      if (storedToken) {
        try {
          const res = await axiosClient.get('/auth/me/')
          setUser(res.data)
          cacheProfile(res.data)
        } catch (err) {
          // در صورت بروز خطا، داده‌های ذخیره شده حفظ می‌شوند تا در حالت آفلاین/توسعه مشکلی پیش نیاید
          console.warn('Could not refresh profile from server:', err)
        }
      }
      setLoading(false)
    }

    initAuth()
  }, [])

  // عملیات ورود
  const login = async (username, password) => {
    try {
      const res = await axiosClient.post('/auth/login/', { username, password }, { inlineError: true })
      const { access, refresh, user: userData } = res.data

      localStorage.setItem('access_token', access)
      if (refresh) localStorage.setItem('refresh_token', refresh)
      if (userData) {
        cacheProfile(userData)
        setUser(userData)
      } else {
        // در صورتی که پاسخ صرفاً توکن‌ها را برگرداند
        const meRes = await axiosClient.get('/auth/me/', {
          inlineError: true,
          headers: { Authorization: `Bearer ${access}` },
        })
        cacheProfile(meRes.data)
        setUser(meRes.data)
      }

      setToken(access)
      toast.success('با موفقیت وارد شدید!')
      return { success: true }
    } catch (error) {
      const status = error.response?.status
      if (status === 429 && error.response.data?.code === 'login_locked') {
        const seconds = Number(error.response.data.retry_after || error.response.headers?.['retry-after'])
        return { success: false, retryAfter: Number.isFinite(seconds) && seconds > 0 ? seconds : 300 }
      }
      const message = !status ? 'ارتباط با سرور برقرار نشد. دوباره تلاش کنید.'
        : status === 429 ? 'تعداد تلاش‌ها زیاد است. کمی بعد دوباره امتحان کنید.'
        : status >= 500 ? 'سرویس ورود موقتاً در دسترس نیست.'
        : 'نام کاربری، ایمیل یا رمز عبور نادرست است.'
      return { success: false, message }
    }
  }

  // عملیات ثبت‌نام
  const register = async (userData) => {
    try {
      const res = await axiosClient.post('/auth/register/', userData)
      toast.success('ثبت‌نام با موفقیت انجام شد! اکنون می‌توانید وارد شوید.')
      return { success: true, data: res.data }
    } catch (error) {
      let errorMessage = 'خطا در ثبت‌نام. لطفاً اطلاعات را بررسی کنید.'
      if (error.response?.data) {
        const errors = error.response.data
        if (typeof errors === 'object') {
          const firstKey = Object.keys(errors)[0]
          const firstVal = Array.isArray(errors[firstKey]) ? errors[firstKey][0] : errors[firstKey]
          errorMessage = `${firstKey}: ${firstVal}`
        } else if (typeof errors === 'string') {
          errorMessage = errors
        }
      }
      toast.error(errorMessage)
      return { success: false, error: errorMessage, fieldErrors: error.response?.data }
    }
  }

  const sameAccount = () => localStorage.getItem('access_token') &&
    JSON.parse(localStorage.getItem('user_info'))?.id === user.id

  const changePassword = async passwords => {
    const previous = localStorage.getItem('refresh_token')
    if (!sameAccount()) throw new Error('Session changed')
    const { data } = await axiosClient.post('/auth/me/password/', passwords, { inlineFeedback: true })
    // Never overwrite a logout or a new login in a different tab.
    if (!sameAccount() || previous !== localStorage.getItem('refresh_token')) throw new Error('Session changed')
    if (!data.access || !data.refresh) throw new Error('Invalid session response')
    localStorage.setItem('refresh_token', data.refresh)
    localStorage.setItem('access_token', data.access)
    setToken(data.access)
  }

  const updateProfile = async changes => {
    if (!sameAccount()) throw new Error('Session changed')
    const config = { inlineFeedback: true }
    let body = changes
    if (changes.avatar instanceof File) {
      body = new FormData()
      for (const [key, value] of Object.entries(changes)) body.append(key, value)
      config.headers = { 'Content-Type': undefined }
    }
    const { data } = await axiosClient.patch('/auth/me/', body, config)
    if (data.id !== user.id || !sameAccount()) throw new Error('Session changed')
    cacheProfile(data)
    setUser(data)
    return data
  }

  // عملیات خروج
  const logout = () => {
    localStorage.removeItem('access_token')
    localStorage.removeItem('refresh_token')
    localStorage.removeItem('user_info')
    setUser(null)
    setToken(null)
    toast.success('با موفقیت خارج شدید.')
  }

  // نقش‌های کاربر
  const role = user?.role || 'GUEST'
  const isLibrarian = role === 'LIBRARIAN' || role === 'ADMIN'
  const isAdmin = role === 'ADMIN'
  const isAuthenticated = !!token

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        register,
        updateProfile,
        changePassword,
        logout,
        isAuthenticated,
        isLibrarian,
        isAdmin,
        role,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
