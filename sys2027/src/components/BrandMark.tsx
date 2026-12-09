'use client'

import Image from 'next/image'
import Link from 'next/link'

type Props = {
  href?: string
  size?: number
  showName?: boolean
  className?: string
}

/** deco sys logo + wordmark for header / login / home. */
export default function BrandMark({
  href = '/',
  size = 28,
  showName = true,
  className = '',
}: Props) {
  const inner = (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <Image
        src="/brand/deco-sys-logo.jpg"
        alt="deco sys"
        width={size}
        height={size}
        className="rounded-full object-cover"
        priority
      />
      {showName ? (
        <span className="text-sm font-semibold tracking-tight text-zinc-900">
          deco <span className="font-medium text-zinc-600">sys</span>
        </span>
      ) : null}
    </span>
  )

  if (!href) return inner
  return (
    <Link href={href} className="shrink-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-zinc-400">
      {inner}
    </Link>
  )
}
