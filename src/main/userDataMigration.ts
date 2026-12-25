import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * App-data folder names used before the FinchFetch rename. They appear here —
 * and only here — so an existing install keeps its settings, Telegram session,
 * history, queue manifests and permanent download ledger after upgrading.
 */
const LEGACY_USER_DATA_NAMES = ['Plexo', 'plexo'] as const

const MIGRATION_MARKER = '.finchfetch-legacy-migration-done'

/** State whose presence means FinchFetch already has a life of its own here. */
const KEY_STATE_FILES = [
  'app-settings.json',
  'history.json',
  'telegram-downloaded.json',
  'telegram-auth.json'
] as const

export interface LegacyMigrationResult {
  /** The legacy folder copied from, when a copy happened. */
  copiedFrom?: string
  /** Why nothing was copied, when that is the outcome. */
  skipped?: 'already-done' | 'existing-state' | 'no-legacy-data'
}

/**
 * Copies a pre-rename user-data folder into FinchFetch's, once.
 *
 * Copy, never move: the legacy folder is left exactly as it was, so going
 * back to the old build still works and a failed first launch loses nothing.
 * Existing FinchFetch files are never overwritten. If FinchFetch already has
 * key state of its own, nothing is copied at all — merging two ledgers or two
 * sessions by file copy would be guesswork. A marker records the attempt so
 * deleting state later does not resurrect the legacy copy on the next launch.
 */
export function migrateLegacyUserData(
  appDataDir: string,
  userDataDir: string
): LegacyMigrationResult {
  const marker = join(userDataDir, MIGRATION_MARKER)
  if (existsSync(marker)) return { skipped: 'already-done' }

  mkdirSync(userDataDir, { recursive: true })
  const finish = (result: LegacyMigrationResult): LegacyMigrationResult => {
    writeFileSync(
      marker,
      `${JSON.stringify({ at: new Date().toISOString(), ...result }, null, 2)}\n`,
      { mode: 0o600 }
    )
    return result
  }

  if (KEY_STATE_FILES.some((name) => existsSync(join(userDataDir, name)))) {
    return finish({ skipped: 'existing-state' })
  }

  const legacy = LEGACY_USER_DATA_NAMES.map((name) => join(appDataDir, name)).find((candidate) =>
    KEY_STATE_FILES.some((name) => existsSync(join(candidate, name)))
  )
  if (!legacy) return finish({ skipped: 'no-legacy-data' })

  cpSync(legacy, userDataDir, {
    recursive: true,
    force: false,
    errorOnExist: false,
    dereference: false
  })
  return finish({ copiedFrom: legacy })
}

interface LedgerRecord {
  url?: unknown
  fileId?: unknown
  fileName?: unknown
  totalBytes?: unknown
  [key: string]: unknown
}

function readJsonArray(path: string): LedgerRecord[] {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf-8')) as unknown
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is LedgerRecord => typeof entry === 'object' && entry !== null)
      : []
  } catch {
    return []
  }
}

function recordIdentity(record: LedgerRecord): string {
  return typeof record.fileId === 'string' && record.fileId
    ? `file:${record.fileId}`
    : `url:${String(record.url)}|${String(record.fileName)}|${String(record.totalBytes)}`
}

/**
 * Merges the download ledger of any earlier install found beside FinchFetch
 * in app-data — whatever its folder was called — into the current ledger,
 * even when FinchFetch already has state of its own. Records are only added,
 * never removed, and re-running merges into the same entries. This is what
 * recognises downloads made before the rename when the first-launch copy
 * above did not happen, so they are not offered as new again.
 *
 * The proxy follows the same rule in one narrow case: when the current
 * settings still hold the untouched default endpoint and an earlier install
 * had a different proxy configured, that proxy is adopted. A proxy the user
 * has since corrected is never overwritten.
 */
export function mergeLegacyLedgerAndProxy(appDataDir: string, userDataDir: string): void {
  mkdirSync(userDataDir, { recursive: true })
  const siblings = readdirSync(appDataDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && join(appDataDir, entry.name) !== userDataDir)
    .map((entry) => join(appDataDir, entry.name))

  const ledgerPath = join(userDataDir, 'telegram-downloaded.json')
  const current = readJsonArray(ledgerPath)
  const known = new Set(current.map(recordIdentity))
  let added = 0
  for (const sibling of siblings) {
    for (const record of readJsonArray(join(sibling, 'telegram-downloaded.json'))) {
      if (record.unfinished === true) continue
      const identity = recordIdentity(record)
      if (known.has(identity)) continue
      known.add(identity)
      current.push(record)
      added += 1
    }
    for (const entry of readJsonArray(join(sibling, 'history.json'))) {
      if (entry.kind !== 'telegram') continue
      const record: LedgerRecord = {
        url: entry.url,
        fileId: entry.fileId,
        fileName: entry.fileName,
        totalBytes: entry.totalBytes,
        bytesDownloaded: entry.bytesDownloaded,
        destinationPath: entry.destinationPath,
        completedAt: entry.completedAt,
        seeded: true
      }
      const identity = recordIdentity(record)
      if (known.has(identity)) continue
      known.add(identity)
      current.push(record)
      added += 1
    }
  }
  if (added > 0) writeFileSync(ledgerPath, `${JSON.stringify(current, null, 2)}\n`, { mode: 0o600 })

  const settingsPath = join(userDataDir, 'app-settings.json')
  let settings: Record<string, unknown> = {}
  try {
    settings = JSON.parse(readFileSync(settingsPath, 'utf-8')) as Record<string, unknown>
  } catch {
    settings = {}
  }
  const proxy = settings.proxy as { port?: unknown; host?: unknown } | undefined
  const untouchedDefault = !proxy || proxy.port === 1080
  if (!untouchedDefault) return
  for (const sibling of siblings) {
    try {
      const legacy = JSON.parse(
        readFileSync(join(sibling, 'app-settings.json'), 'utf-8')
      ) as Record<string, unknown>
      const legacyProxy = legacy.proxy as { port?: unknown } | undefined
      if (legacyProxy && typeof legacyProxy.port === 'number' && legacyProxy.port !== 1080) {
        settings.proxy = legacyProxy
        writeFileSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, { mode: 0o600 })
        return
      }
    } catch {
      // Not an earlier install's settings; keep looking.
    }
  }
}
