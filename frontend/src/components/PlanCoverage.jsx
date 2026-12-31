import React, { useEffect, useRef, useState } from 'react'
import { CheckCircle2, ChevronDown, FolderTree } from 'lucide-react'
import client from '../api/axiosClient'
import useLookupOptions from '../hooks/useLookupOptions'
import { toPersianDigits as fa } from '../utils/digits'
import GlassSelect from './GlassSelect'
import LoadingDots from './LoadingDots'
import FeedbackPanel from './FeedbackPanel'

function Editor({ reload }) {
  const [plans, planStatus] = useLookupOptions('/subscription-plans/')
  const [collections, collectionStatus] = useLookupOptions('/collections/')
  const [planId, setPlanId] = useState('')
  const [original, setOriginal] = useState(null)
  const [selected, setSelected] = useState([])
  const [state, setState] = useState('idle')
  const lock = useRef(false)
  const endpoint = '/admin/subscription-plans/' + planId + '/collections/'
  const active = plans.filter(plan => plan.is_active)
  const plan = active.find(item => String(item.id) === planId)
  const options = collections.map(item => ({
    id: item.id, label: item.title + (item.is_confidential ? ' (محرمانه)' : '') + ' · ' + fa(item.id),
  }))

  useEffect(() => {
    if (!planId) return
    const controller = new AbortController()
    const { signal } = controller
    client.get(endpoint, { signal, inlineFeedback: true }).then(({ data }) => {
      if (signal.aborted) return
      const ids = data.collection_ids.map(String)
      setOriginal(ids)
      setSelected(ids)
      setState('idle')
    }).catch(error => {
      if (!signal.aborted) setState(error.response?.status === 403 ? 'forbidden' : 'failed')
    })
    return () => controller.abort()
  }, [endpoint, planId])

  async function save() {
    if (lock.current) return
    lock.current = true
    setState('saving')
    try {
      const { data } = await client.put(endpoint, {
        previous_collection_ids: original.map(Number), collection_ids: selected.map(Number),
      }, { inlineFeedback: true })
      const ids = data.collection_ids.map(String)
      setOriginal(ids)
      setSelected(ids)
      setState('saved')
    } catch (error) {
      const status = error.response?.status
      setState(status === 403 ? 'forbidden' : [400, 404, 409].includes(status) ? 'stale' : 'retry')
    } finally { lock.current = false }
  }

  if ([planStatus, collectionStatus].includes('loading')) return <LoadingDots label="در حال دریافت طرح‌ها و مجموعه‌ها…" />
  if (planStatus !== 'ready' || collectionStatus !== 'ready' || state === 'failed') {
    return <FeedbackPanel kind="error" message="دریافت اطلاعات پوشش طرح ممکن نشد." onRetry={reload} />
  }
  if (state === 'forbidden') return <FeedbackPanel kind="forbidden" message="اجازهٔ مدیریت پوشش طرح را ندارید." />
  if (!active.length || !collections.length) return <FeedbackPanel message={!active.length ? 'طرح فعالی وجود ندارد.' : 'ابتدا یک مجموعه ایجاد کنید.'} />

  const dirty = original && (original.length !== selected.length || selected.some(id => !original.includes(id)))
  const saving = state === 'saving'
  const confirming = state === 'confirm' || saving || state === 'retry'
  const stale = state === 'stale' || original?.some(id => !options.some(o => String(o.id) === id))
  return <div className="space-y-4 border-t border-slate-200 px-4 py-5 text-sm dark:border-white/10 sm:px-6">
    <p className="leading-7 text-slate-700 dark:text-slate-300">
      مشترکان فعال طرح می‌توانند منابع ویژهٔ اعضا را در مجموعه‌های انتخابی مطالعه و دانلود کنند. منابع محرمانه همچنان مجوز جداگانه می‌خواهند.
    </p>
    <div className="grid items-start gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="min-w-0">
        <label className="mb-2 block font-bold" htmlFor="coverage-plan">طرح موردنظر</label>
        <GlassSelect id="coverage-plan" options={active} value={planId} placeholder="انتخاب طرح"
          disabled={Boolean(dirty) || saving} onSelect={id => {
            if (id === planId) return
            setPlanId(id)
            setOriginal(null)
            setSelected([])
            setState('loading')
          }} />
      </div>
      <div className="min-w-0">
        <label className="mb-2 block font-bold" htmlFor="covered-collections">مجموعه‌های تحت پوشش</label>
        <GlassSelect id="covered-collections" multiple options={options} value={selected}
          placeholder="جست‌وجو و انتخاب مجموعه" removeLabel="حذف از پوشش"
          disabled={!original || confirming || Boolean(stale)}
          onSelect={ids => { setSelected(ids); setState('idle') }} />
      </div>
    </div>
    {state === 'loading' && <LoadingDots label="در حال دریافت پوشش طرح…" />}
    {stale ? <FeedbackPanel kind="error" message="طرح یا مجموعه‌ها تغییر کرده‌اند. اطلاعات تازه را دریافت و دوباره بررسی کنید." onRetry={reload} /> :
      original && <div className="space-y-3">
        {state === 'saved' && <p role="status" className="flex items-center gap-2 font-bold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 size={17} />پوشش طرح «{plan.title}» ذخیره شد.
        </p>}
        {dirty && confirming && <p role="status" className="rounded-xl bg-indigo-50 p-4 leading-7 text-indigo-950 dark:bg-cyan-400/10 dark:text-cyan-100">
          {selected.length ? 'پوشش طرح «' + plan.title + '» با ' + fa(selected.length) + ' مجموعه جایگزین شود؟'
            : 'پوشش همهٔ مجموعه‌ها از طرح «' + plan.title + '» حذف شود؟'} این تغییر از درخواست بعدی مشترکان اعمال می‌شود.
        </p>}
        {state === 'retry' && <p role="alert" className="text-rose-700 dark:text-rose-300">ذخیره تأیید نشد. انتخاب‌ها حفظ شده‌اند.</p>}
        <div className="flex flex-wrap items-center gap-3">
          <span className="me-auto text-slate-700 dark:text-slate-300">
            {selected.length ? fa(selected.length) + ' مجموعه انتخاب شده' : 'هیچ مجموعه‌ای تحت پوشش نیست.'}
          </span>
          {dirty && <button type="button" className="glass-btn-secondary" disabled={saving}
            onClick={() => { if (!confirming) setSelected(original); setState('idle') }}>
            {confirming ? 'بازگشت به ویرایش' : 'انصراف'}
          </button>}
          <button type="button" className="glass-btn-primary" disabled={!dirty || saving}
            onClick={confirming ? save : () => setState('confirm')}>
            {saving ? <><LoadingDots inline />در حال ذخیره…</> : confirming ? 'تأیید و ذخیره' : 'بررسی تغییرات'}
          </button>
        </div>
      </div>}
  </div>
}

export default function PlanCoverage() {
  // Keep the draft mounted when the user collapses the panel.
  const [open, setOpen] = useState(null)
  const [attempt, setAttempt] = useState(0)
  return <section className="glass-card">
    <h2>
      <button type="button" aria-expanded={Boolean(open)} aria-controls="plan-coverage" onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-3 rounded-2xl px-4 py-4 text-start text-sm font-bold text-indigo-800 dark:text-cyan-200 sm:px-6">
        <FolderTree size={19} aria-hidden="true" />پوشش مجموعه‌های طرح
        <ChevronDown size={18} aria-hidden="true" className={'ms-auto motion-safe:transition-transform ' + (open ? 'rotate-180' : '')} />
      </button>
    </h2>
    <div id="plan-coverage" hidden={!open}>
      {open !== null && <Editor key={attempt} reload={() => setAttempt(n => n + 1)} />}
    </div>
  </section>
}
