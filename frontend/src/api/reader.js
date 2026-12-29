import axiosClient from './axiosClient'

const media = { pdf: 'application/pdf', epub: 'application/epub+zip' }
const positive = n => Number.isSafeInteger(n) && n > 0
const isBuffer = value => Object.prototype.toString.call(value) === '[object ArrayBuffer]'
const invalid = 'پاسخ کتاب‌خوان معتبر نیست. دوباره تلاش کنید.'

export class ReaderError extends Error {
  constructor(message, retryAt = 0) {
    super(message)
    this.retryAt = retryAt
  }
}

function requestError(error) {
  const { status, data, headers } = error.response ?? {}
  let code = data?.code
  if (isBuffer(data)) {
    try { code = JSON.parse(new TextDecoder().decode(data)).code } catch { /* Non-JSON proxy response */ }
  }
  const retry = headers?.['retry-after']
  const retryAt = retry && /^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry) || 0
  const messages = {
    400: 'درخواست مطالعه معتبر نیست. کتاب را دوباره باز کنید.',
    401: 'نشست شما پایان یافته است. دوباره وارد شوید.',
    403: code === 'subscription_required' ? 'برای مطالعه این کتاب به اشتراک معتبر نیاز دارید.' : 'مجوز مطالعه این کتاب را ندارید.',
    404: 'کتاب در دسترس نیست.',
    410: code === 'stale_link' ? 'نسخه کتاب تغییر کرده است. کتاب را دوباره باز کنید.' : 'زمان مطالعه به پایان رسید. کتاب را دوباره باز کنید.',
    416: 'بازه درخواستی در فایل وجود ندارد.',
    422: 'فایل کتاب خراب یا ناخواناست.',
    429: 'تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کنید.',
  }
  return new ReaderError(messages[status] || (status ? 'سرویس مطالعه موقتاً در دسترس نیست.' : 'ارتباط با سرور برقرار نشد.'), retryAt)
}

export async function startReading(id, signal) {
  if (!/^[1-9]\d*$/.test(id) || !positive(Number(id))) throw new ReaderError('شناسه کتاب معتبر نیست.')
  const base = `/resources/${id}/read/`
  const options = { signal, inlineForbidden: true, timeout: 30000 }
  const { status, data } = await axiosClient.post(base, {}, options).catch(error => { throw requestError(error) })
  signal.throwIfAborted()
  if (status !== 200 || data?.resource_id !== Number(id) || !positive(data.version) ||
      !['pdf', 'epub'].includes(data.file_type) || !positive(data.file_size) ||
      !positive(data.max_range_bytes) || !positive(data.expires_in) ||
      data.content_url !== `/api${base}content/` ||
      typeof data.read_ticket !== 'string' || !data.read_ticket.trim()) throw new ReaderError(invalid)

  const { file_type: type, file_size: size, max_range_bytes: limit } = data
  // Only accept half-open offsets from the decoders. HTTP Range includes its last byte.
  async function read(begin, end) {
    signal.throwIfAborted()
    if (!Number.isSafeInteger(begin) || begin < 0 || !Number.isSafeInteger(end) ||
        end < begin || end > size) throw new ReaderError(invalid)
    const result = new Uint8Array(end - begin)
    for (let offset = begin; offset < end; offset += limit) {
      const last = Math.min(end, offset + limit) - 1
      const response = await axiosClient.get(base + 'content/', {
        ...options,
        responseType: 'arraybuffer',
        headers: { Range: `bytes=${offset}-${last}`, 'X-Read-Ticket': data.read_ticket },
      }).catch(error => { throw requestError(error) })
      signal.throwIfAborted()
      const headers = response.headers
      if (response.status !== 206 || headers['content-type']?.split(';')[0].trim() !== media[type] ||
          headers['content-range'] !== `bytes ${offset}-${last}/${size}` ||
          !isBuffer(response.data) || response.data.byteLength !== last - offset + 1) {
        throw new ReaderError('قطعه کتاب ناقص یا نامعتبر است. دوباره تلاش کنید.')
      }
      result.set(new Uint8Array(response.data), offset - begin)
    }
    return result
  }

  return { type, size, read, expiresIn: data.expires_in, signal }
}
