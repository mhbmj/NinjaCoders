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

// The development server from Sprint 1 only filters by search. Use its
// permission-scoped pages until the advanced catalog endpoint is deployed.
async function filterDevelopmentPages(first, query, signal) {
  if (query.year_from || query.year_to || query.tag || query.collection || query.sort === 'publication_date') {
    return { unavailable: true }
  }
  const rows = [...first.results]
  let next = first.next
  let page = 1
  while (next && !signal.aborted && rows.length < first.count) {
    page += 1
    const { data } = await axiosClient.get('/resources/', {
      params: { search: query.search, page }, signal, inlineForbidden: true,
    })
    if (!data.results.length) break
    rows.push(...data.results)
    next = data.next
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
  const start = (query.page - 1) * 10
  return { results: matches.slice(start, start + 10), count: matches.length, next: start + 10 < matches.length }
}

export async function fetchCatalog(params, signal) {
  const filters = readFilters(params)
  const query = {
    search: params.get('search') || '',
    page: Math.max(1, Number.parseInt(params.get('page'), 10) || 1),
    ...filters,
  }
  // Django reads repeated keys with getlist('language'), without [] suffixes.
  const { data } = await axiosClient.get('/resources/', {
    params: query, paramsSerializer: { indexes: null }, signal, inlineForbidden: true,
  })
  const first = data.results?.[0]
  const legacy = first && 'file_hash' in first && !('calendar_type' in first) && !('version' in first)
  if (legacy && Object.keys(filters).length) {
    if (!import.meta.env.DEV) return { unavailable: true }
    const initial = query.page === 1 ? data : (await axiosClient.get('/resources/', {
      params: { search: query.search, page: 1 }, signal, inlineForbidden: true,
    })).data
    return filterDevelopmentPages(initial, query, signal)
  }
  return Array.isArray(data) ? { results: data, count: data.length } : data
}
