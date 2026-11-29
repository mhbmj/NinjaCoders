import axios from 'axios'
import toast from 'react-hot-toast'

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api'

const axiosClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
})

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
  (error) => {
    if (error.response) {
      const { status, data } = error.response

      if (status === 401) {
        // توکن نامعتبر یا منقضی شده است
        const currentToken = localStorage.getItem('access_token')
        if (currentToken) {
          localStorage.removeItem('access_token')
          localStorage.removeItem('refresh_token')
          localStorage.removeItem('user_info')
          toast.error('نشست شما منقضی شده است. لطفاً مجدداً وارد شوید.')
          setTimeout(() => {
            window.location.href = '/login'
          }, 1000)
        }
      } else if (status === 403) {
        toast.error('شما مجوز انجام این عملیات را ندارید.')
      } else if (status >= 500) {
        toast.error('خطای سرور رخ داده است. لطفاً دقایقی دیگر تلاش کنید.')
      }
    } else if (error.request) {
      toast.error('امکان برقراری ارتباط با سرور وجود ندارد.')
    }

    return Promise.reject(error)
  }
)

export default axiosClient
