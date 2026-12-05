import { afterEach, expect, it, vi } from 'vitest'
import axios from 'axios'
import client from '../api/axiosClient'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

function expired(config) {
  return Promise.reject(Object.assign(new Error('expired'), { config, response: { status: 401 } }))
}

it('shares a refresh between concurrent requests and retries both with the new token', async () => {
  localStorage.setItem('access_token', 'old')
  localStorage.setItem('refresh_token', 'refresh')
  let resolve
  const post = vi.spyOn(axios, 'post').mockReturnValue(new Promise(done => { resolve = done }))
  const adapter = vi.fn(config => config.headers.Authorization === 'Bearer old'
    ? expired(config)
    : Promise.resolve({ status: 200, config, data: config.headers.Authorization }))
  const requests = Promise.all([client.get('/auth/me/', { adapter }), client.get('/resources/', { adapter })])
  await vi.waitFor(() => expect(adapter).toHaveBeenCalledTimes(2))
  resolve({ data: { access: 'new', refresh: 'rotated' } })
  expect((await requests).map(response => response.data)).toEqual(['Bearer new', 'Bearer new'])
  expect(post).toHaveBeenCalledTimes(1)
  expect(localStorage.getItem('refresh_token')).toBe('rotated')
})

it('preserves the session on a transient refresh failure', async () => {
  localStorage.setItem('access_token', 'old')
  localStorage.setItem('refresh_token', 'refresh')
  vi.spyOn(axios, 'post').mockRejectedValue(new Error('offline'))
  await expect(client.get('/auth/me/', { adapter: expired })).rejects.toThrow('offline')
  expect(localStorage.getItem('access_token')).toBe('old')
})
