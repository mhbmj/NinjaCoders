const SectionHeading = ({ icon: Icon, title, hint }) => (
  <div className={`flex gap-3 mb-5 ${hint ? 'items-start' : 'items-center'}`}>
    <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-white/10 border border-blue-200/80 dark:border-white/15 flex items-center justify-center text-blue-600 dark:text-cyan-300 shrink-0">
      <Icon aria-hidden="true" className="size-5" />
    </div>
    <div>
      <h2 className="text-sm font-black text-slate-900 dark:text-white">{title}</h2>
      {hint && <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 font-medium">{hint}</p>}
    </div>
  </div>
)

export default SectionHeading
