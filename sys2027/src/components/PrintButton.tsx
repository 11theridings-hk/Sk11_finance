'use client'

export default function PrintButton({
  label = '瀏覽器列印',
}: {
  label?: string
}) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-xl bg-zinc-100 px-4 py-2 text-sm font-semibold text-zinc-800"
    >
      {label}
    </button>
  )
}
