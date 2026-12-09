/** Public web origin for WhatsApp deep links (payment notice PDF, finance). */
export function getAppBaseUrl() {
  const raw =
    process.env.APP_BASE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.RAILWAY_PUBLIC_DOMAIN ||
    'https://sys2027.up.railway.app'
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
  return withScheme.replace(/\/$/, '')
}

export function appPath(path: string) {
  const p = path.startsWith('/') ? path : `/${path}`
  return `${getAppBaseUrl()}${p}`
}
