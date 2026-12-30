/**
 * Host half of the Attention Center bundle.
 *
 * Owns the row's Config schema (two visibility toggles shown under
 * Plugins → Attention center → configure) and nothing else: the browser half
 * reads the already-authorised Client services and remote namespaces
 * (Schedule catalog, Session list/projections, Session status table) and
 * renders the aggregated entry. No Host state, routes or tools are added, so
 * the aggregation stays a pure read-only view; acknowledge actions go through
 * the Host's own `sessionStatus` remote.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'

export const name = 'attention-center'

/**
 * Resolve the Schemastery instance the running Host uses. A linked local
 * plugin lives outside the profile's node_modules, so try this module first,
 * then the explicit profile, then only the profiles that actually declare
 * this package (never load a schema from an unrelated profile).
 */
function loadSchema() {
  const candidates = []
  if (process.env.DSH_PROFILE_DIR) candidates.push(process.env.DSH_PROFILE_DIR)
  try {
    const profilesDir = path.join(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'), 'profiles')
    const names = readdirSync(profilesDir, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
      .sort()
    for (const name of names) {
      const dir = path.join(profilesDir, name)
      if (candidates.includes(dir)) continue
      try {
        const manifest = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'))
        const deps = { ...(manifest.dependencies || {}), ...(manifest.optionalDependencies || {}) }
        if (deps['dsh-attention-center'] !== undefined) candidates.push(dir)
      } catch { /* not a profile that declares this plugin */ }
    }
  } catch { /* no profiles dir */ }
  for (const base of [null, ...candidates.map(dir => path.join(dir, 'package.json'))]) {
    try {
      const req = base ? createRequire(base) : createRequire(import.meta.url)
      const loaded = req('@deepseek-ai/schemastery')
      const schema = loaded?.default ?? loaded
      if (schema) return schema
    } catch { /* try next root */ }
  }
  try { console.warn('[attention-center] @deepseek-ai/schemastery is unavailable; the configuration page is disabled.') } catch { /* ignore */ }
  return null
}

const Schema = loadSchema()

/**
 * Row configuration, editable from the Plugins page. Defaults: the session
 * header bell is shown, the left-sidebar entry is hidden.
 */
export const Config = Schema
  ? Schema.object({
      showHeaderBell: Schema.boolean().default(true).volatile()
        .description('在会话头部工具栏（最上面一行“···”左侧）显示注意力中心铃铛：有内容时出现数字角标，悬停显示内容预览。'),
      showSidebar: Schema.boolean().default(false).volatile()
        .description('在左侧边栏显示「注意力中心」导航入口与计数徽标。关闭时仍可通过右上角铃铛或“打开注意力中心”进入面板。'),
    })
  : undefined

export function apply() {}
