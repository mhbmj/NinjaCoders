import axios from 'axios'
import toast from 'react-hot-toast'

const API_BASE_URL = import.meta.env.DEV ? '/api' : (import.meta.env.VITE_API_URL || 'http://localhost:8000/api')

const axiosClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
})

let pendingRefresh

function refreshSession(access, refresh) {
  if (pendingRefresh?.refresh === refresh && pendingRefresh.access === access) {
    return pendingRefresh.promise
  }

  const operation = { access, refresh }
  operation.promise = axios.post('auth/token/refresh/', { refresh }, { baseURL: API_BASE_URL })
    .then(({ data }) => {
      if (localStorage.getItem('access_token') !== access ||
          localStorage.getItem('refresh_token') !== refresh || !data.access) {
        throw new Error('Session changed or refresh response was invalid')
      }
      localStorage.setItem('access_token', data.access)
      if (data.refresh) localStorage.setItem('refresh_token', data.refresh)
      return data.access
    })
    .finally(() => {
      if (pendingRefresh === operation) pendingRefresh = undefined
    })
  pendingRefresh = operation
  return operation.promise
}

// Request Interceptor: تزریق خودکار توکن به هدر درخواست‌ها
axiosClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('access_token')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => Promise.reject(error)
)

// Response Interceptor: رهگیری خطای ۴۰۱ و نمایش اعلان‌های سروری
axiosClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (axios.isCancel(error) || error.config?.inlineError) throw error
    if (error.response) {
      const { status } = error.response

      if (status === 401) {
        const config = error.config
        const access = localStorage.getItem('access_token')
        if (!access || config?.headers?.Authorization !== `Bearer ${access}` ||
            /\/auth\/(login|register|logout|token\/refresh)\/?$/.test(config.url)) {
          throw error
        }
        const refresh = localStorage.getItem('refresh_token')
        if (refresh && !config._retried) {
          try {
            const renewed = await refreshSession(access, refresh)
            if (localStorage.getItem('access_token') !== renewed) throw error
            return axiosClient.request({ ...config, _retried: true })
          } catch (refreshError) {
            if (![400, 401, 403].includes(refreshError.response?.status)) throw refreshError
          }
          if (localStorage.getItem('access_token') !== access ||
              localStorage.getItem('refresh_token') !== refresh) throw error
        }
        localStorage.removeItem('access_token')
        localStorage.removeItem('refresh_token')
        localStorage.removeItem('user_info')
        toast.error('نشست شما منقضی شده است. لطفاً مجدداً وارد شوید.')
        window.location.assign('/login')
      } else if (error.config?.inlineFeedback) {
        // Views with inline feedback still need session recovery above.
        throw error
      } else if (status === 403 && !error.config?.inlineForbidden) {
        toast.error('شما مجوز انجام این عملیات را ندارید.')
      } else if (status >= 500) {
        toast.error('خطای سرور رخ داده است. لطفاً دقایقی دیگر تلاش کنید.')
      }
    } else if (error.request && !error.config?.inlineFeedback) {
      toast.error('امکان برقراری ارتباط با سرور وجود ندارد.')
    }

    return Promise.reject(error)
  }
)

export default axiosClient
