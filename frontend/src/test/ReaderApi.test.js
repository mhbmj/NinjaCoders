import { beforeEach, expect, it, vi } from 'vitest'
import axiosClient from '../api/axiosClient'
import { startReading } from '../api/reader'

vi.mock('../api/axiosClient', () => ({ default: { get: vi.fn(), post: vi.fn() } }))

const ticket = {
  resource_id: 8, version: 3, file_type: 'pdf', file_size: 6, max_range_bytes: 2,
  content_url: '/api/resources/8/read/content/', read_ticket: 'secret-ticket', expires_in: 60,
}
const chunk = (start, end) => ({
  status: 206, headers: { 'content-type': 'application/pdf', 'content-range': `bytes ${start}-${end}/6` },
  data: Uint8Array.from({ length: end - start + 1 }, (_, i) => i + start).buffer,
})

beforeEach(() => {
  vi.resetAllMocks()
  axiosClient.post.mockResolvedValue({ status: 200, data: ticket })
})

it('splits half-open ranges, authenticates every part and never puts the ticket in a URL', async () => {
  const signal = new AbortController().signal
  const source = await startReading('8', signal)
  expect(axiosClient.post).toHaveBeenCalledWith('/resources/8/read/', {}, expect.objectContaining({ signal }))
  for (const [a, b] of [[1, 2], [3, 4], [5, 5]]) axiosClient.get.mockResolvedValueOnce(chunk(a, b))
  expect([...await source.read(1, 6)]).toEqual([1, 2, 3, 4, 5])
  expect(axiosClient.get.mock.calls).toEqual(['1-2', '3-4', '5-5'].map(range => [
    '/resources/8/read/content/', expect.objectContaining({
      responseType: 'arraybuffer', inlineForbidden: true, signal,
      headers: { Range: 'bytes=' + range, 'X-Read-Ticket': ticket.read_ticket },
    }),
  ]))
})

it.each([{ status: 200 }, { data: new ArrayBuffer(1) }, { headers: chunk(1, 2).headers },
  { headers: { ...chunk(0, 1).headers, 'content-type': 'text/html' } }])('rejects invalid chunks %o', async change => {
  axiosClient.get.mockResolvedValueOnce({ ...chunk(0, 1), ...change })
  const source = await startReading('8', new AbortController().signal)
  await expect(source.read(0, 2)).rejects.toThrow('ناقص')
})

it.each([{ resource_id: 9 }, { content_url: 'https://other.invalid/file' }, { max_range_bytes: 0 },
  { file_type: 'html' }, { read_ticket: '' }])('rejects invalid sessions %o', async change => {
  axiosClient.post.mockResolvedValueOnce({ status: 200, data: { ...ticket, ...change } })
  await expect(startReading('8', new AbortController().signal)).rejects.toThrow('معتبر نیست')
  expect(axiosClient.get).not.toHaveBeenCalled()
})

it('stops splitting on revoked access and decodes binary error JSON', async () => {
  const source = await startReading('8', new AbortController().signal)
  const data = new TextEncoder().encode('{"code":"subscription_required"}').buffer
  axiosClient.get.mockResolvedValueOnce(chunk(0, 1)).mockRejectedValueOnce({ response: { status: 403, data } })
  await expect(source.read(0, 6)).rejects.toThrow('اشتراک')
  expect(axiosClient.get).toHaveBeenCalledTimes(2)
})

it('does not request more content after cancellation', async () => {
  const controller = new AbortController()
  const source = await startReading('8', controller.signal)
  controller.abort()
  await expect(source.read(0, 2)).rejects.toThrow()
  expect(axiosClient.get).not.toHaveBeenCalled()
})
