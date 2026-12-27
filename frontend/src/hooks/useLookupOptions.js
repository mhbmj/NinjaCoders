import { useEffect, useState } from 'react'
import axiosClient from '../api/axiosClient'

export default function useLookupOptions(path, targetId) {
  const [options, setOptions] = useState([])
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const items = []
      let page = 1
      while (true) {
        const { data } = await axiosClient.get(path, { params: { page }, signal: controller.signal })
        if (controller.signal.aborted) return
        const batch = Array.isArray(data) ? data : data.results
        items.push(...batch)
        if (targetId != null && batch.some(item => String(item.id) === String(targetId))) break
        if (!data.next) break
        page += 1
      }
      setOptions(items)
      setStatus('ready')
    }
    load().catch(error => {
      if (!controller.signal.aborted) {
        const pending = ['/tags/', '/collections/'].includes(path) && error.response?.status === 404
        setStatus(pending ? 'unavailable' : 'error')
      }
    })
    return () => controller.abort()
  }, [path, targetId])

  return [options, status]
}
