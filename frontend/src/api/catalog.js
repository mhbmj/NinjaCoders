import axiosClient from './axiosClient'

export const multiFilterKeys = [
  'category', 'tag', 'collection', 'language', 'file_type', 'access_policy',
]
const singleFilterKeys = ['calendar_type', 'year_from', 'year_to', 'sort']

export function readFilters(params) {
  const filters = {}
  for (const key of multiFilterKeys) {
    const values = [...new Set(params.getAll(key).filter(Boolean))]
    if (values.length) filters[key] = values
  }
  for (const key of singleFilterKeys) {
    if (params.get(key)) filters[key] = params.get(key)
  }
  return filters
}

// Keep the API paginated, but display one list across all permitted pages.
export async function fetchAllResources(query, options) {
  const rows = new Map()
  let first
  for (let page = 1; ; page += 1) {
    const { data } = await axiosClient.get('/resources/', {
      ...options, params: { ...query, page, page_size: 50 },
    })
    options.signal.throwIfAborted()
    if (Array.isArray(data)) return { results: data, count: data.length }
    first ??= data
    const previousSize = rows.size
    for (const row of data.results) rows.set(row.id, row)
    if (!data.next) break
    if (rows.size === previousSize) throw new Error('Resource list did not advance')
  }
  return { ...first, results: [...rows.values()], count: rows.size, next: null }
}

// Older development servers only support search.
function filterDevelopmentRows(rows, query) {
  if (query.year_from || query.year_to || query.tag || query.collection || query.sort === 'publication_date') {
    return { unavailable: true }
  }
  const fields = ['language', 'file_type', 'category', 'access_policy']
  const matches = rows.filter(row => fields.every(key => {
    const value = row[key]?.id ?? row[key]
    return !query[key] || query[key].includes(String(value))
  }))
  if (query.sort === 'title') {
    matches.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'fa') || a.id - b.id)
  } else if (query.sort === 'created_at') {
    matches.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || a.id - b.id)
  }
  return { results: matches, count: matches.length }
}

export async function fetchCatalog(params, signal) {
  const filters = readFilters(params)
  const query = { search: params.get('search') || '', ...filters }
  const data = await fetchAllResources(query, {
    paramsSerializer: { indexes: null }, signal, inlineForbidden: true,
  })
  const first = data.results[0]
  const legacy = first && 'file_hash' in first && !('calendar_type' in first) && !('version' in first)
  if (legacy && Object.keys(filters).length) {
    if (!import.meta.env.DEV) return { unavailable: true }
    return filterDevelopmentRows(data.results, query)
  }
  return data
}
