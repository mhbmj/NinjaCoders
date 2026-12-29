export default function SectionHeading({ icon: Icon, title }) {
  return (
    <h2 className="mb-6 flex items-center gap-2.5 text-lg font-bold">
      <Icon aria-hidden="true" size={21} className="shrink-0 text-indigo-700 dark:text-cyan-300" />
      {title}
    </h2>
  )
}
