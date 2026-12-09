import type { Metadata, Viewport } from 'next'
import './globals.css'
import AppNav from '@/components/AppNav'
import SectionTheme from '@/components/SectionTheme'
import { getSession } from '@/lib/auth'
import { getActiveModuleIds, type ModuleId } from '@/lib/modules'

export const metadata: Metadata = {
  title: {
    default: 'deco sys',
    template: '%s · deco sys',
  },
  description: 'deco sys 工程作業系統：報價、訂單、項目、財務與 WhatsApp',
  applicationName: 'deco sys',
  icons: {
    icon: [{ url: '/brand/deco-sys-logo.jpg', type: 'image/jpeg' }],
    apple: [{ url: '/brand/deco-sys-logo.jpg' }],
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
}

export default async function shellLayout({ children }: LayoutProps<'/'>) {
  let user = null
  try {
    user = await getSession()
  } catch {
    user = null
  }

  let activeModules: ModuleId[] | 'all' = 'all'
  try {
    activeModules = Array.from(await getActiveModuleIds())
  } catch {
    activeModules = 'all'
  }

  return (
    <html lang="zh-HK" className="h-full">
      <body className="min-h-full flex flex-col antialiased" data-area="home">
        <SectionTheme />
        <AppNav user={user} activeModules={activeModules} />
        <main className="app-main mx-auto w-full max-w-3xl flex-1 px-3 pb-24 pt-4 sm:px-4 sm:pt-6 md:max-w-5xl md:pb-8">
          {children}
        </main>
      </body>
    </html>
  )
}
