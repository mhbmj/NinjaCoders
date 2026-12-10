import { useEffect, useState } from 'react'
import axiosClient from '../api/axiosClient'

export default function useLookupOptions(path) {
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
        items.push(...(Array.isArray(data) ? data : data.results))
        if (!data.next) break
        page += 1
      }
      setOptions(items)
      setStatus('ready')
    }
    load().catch(() => { if (!controller.signal.aborted) setStatus('error') })
    return () => controller.abort()
  }, [path])

  return [options, status]
}
