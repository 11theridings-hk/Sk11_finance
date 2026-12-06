export type PluginId = 'matters' | 'contracts' | 'recurring'

export type PluginFlags = Record<PluginId, boolean>

export const PLUGIN_SETTING_KEYS: Record<PluginId, string> = {
  matters: 'plugin.matters',
  contracts: 'plugin.contracts',
  recurring: 'plugin.recurring',
}

export const DEFAULT_PLUGIN_FLAGS: PluginFlags = {
  matters: true,
  contracts: true,
  recurring: true,
}

export const PLUGIN_META: Record<
  PluginId,
  { routePrefixes: string[]; zhLabel: string; enLabel: string }
> = {
  matters: {
    routePrefixes: ['/activities'],
    zhLabel: '事項',
    enLabel: 'Matters',
  },
  contracts: {
    routePrefixes: ['/contracts'],
    zhLabel: '合約',
    enLabel: 'Contracts',
  },
  recurring: {
    routePrefixes: ['/recurring'],
    zhLabel: '恆常收支',
    enLabel: 'Recurring',
  },
}

export function isPluginRouteEnabled(pathname: string, flags: PluginFlags) {
  for (const id of Object.keys(PLUGIN_META) as PluginId[]) {
    const meta = PLUGIN_META[id]
    if (meta.routePrefixes.some((prefix) => pathname === prefix || pathname.startsWith(prefix + '/'))) {
      return flags[id]
    }
  }
  return true
}
