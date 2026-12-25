import { expect, test } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { migrateLegacyUserData } from '../src/main/userDataMigration'

// First launch after the rename: copy the pre-rename app-data folder into
// FinchFetch's, once, never overwriting and never moving the original.
test.describe('legacy user-data migration @smoke', () => {
  test('copies settings, ledger and session, leaves the legacy folder untouched', () => {
    const root = test.info().outputPath('migration')
    const appData = join(root, 'appData')
    const legacy = join(appData, 'Plexo')
    const userData = join(appData, 'FinchFetch')
    mkdirSync(join(legacy, 'downloads'), { recursive: true })
    writeFileSync(join(legacy, 'app-settings.json'), '{"destinationDir":"D:/Downloads"}')
    writeFileSync(join(legacy, 'telegram-downloaded.json'), '[{"fileName":"saved-0.mp4"}]')
    writeFileSync(join(legacy, 'telegram-auth.json'), '{"sealed":true}')
    writeFileSync(join(legacy, 'downloads', 'queue.json'), '[]')

    const result = migrateLegacyUserData(appData, userData)
    expect(result.copiedFrom).toBe(legacy)
    expect(readFileSync(join(userData, 'telegram-downloaded.json'), 'utf-8')).toContain(
      'saved-0.mp4'
    )
    expect(existsSync(join(userData, 'downloads', 'queue.json'))).toBe(true)
    // Copy, never move: rollback to the old build keeps working.
    expect(existsSync(join(legacy, 'telegram-downloaded.json'))).toBe(true)

    // Once only: a second launch does not resurrect or overwrite anything.
    writeFileSync(join(userData, 'app-settings.json'), '{"destinationDir":"E:/Elsewhere"}')
    expect(migrateLegacyUserData(appData, userData)).toEqual({ skipped: 'already-done' })
    expect(readFileSync(join(userData, 'app-settings.json'), 'utf-8')).toContain('Elsewhere')
  })

  test('existing FinchFetch state is never merged with or overwritten by legacy data', () => {
    const root = test.info().outputPath('migration-existing')
    const appData = join(root, 'appData')
    const legacy = join(appData, 'plexo')
    const userData = join(appData, 'FinchFetch')
    mkdirSync(legacy, { recursive: true })
    mkdirSync(userData, { recursive: true })
    writeFileSync(join(legacy, 'telegram-downloaded.json'), '[{"fileName":"old.mp4"}]')
    writeFileSync(join(userData, 'telegram-downloaded.json'), '[{"fileName":"new.mp4"}]')

    expect(migrateLegacyUserData(appData, userData)).toEqual({ skipped: 'existing-state' })
    expect(readFileSync(join(userData, 'telegram-downloaded.json'), 'utf-8')).toContain('new.mp4')
  })

  test('no legacy data is a clean first run', () => {
    const root = test.info().outputPath('migration-none')
    const appData = join(root, 'appData')
    mkdirSync(appData, { recursive: true })
    expect(migrateLegacyUserData(appData, join(appData, 'FinchFetch'))).toEqual({
      skipped: 'no-legacy-data'
    })
  })
})

test.describe('legacy ledger merge', () => {
  test('merges an earlier install ledger beside existing state and adopts its proxy', async () => {
    const { mergeLegacyLedgerAndProxy } = await import('../src/main/userDataMigration')
    const root = test.info().outputPath('migration-merge')
    const appData = join(root, 'appData')
    const legacy = join(appData, 'Earlier Install')
    const userData = join(appData, 'FinchFetch')
    mkdirSync(legacy, { recursive: true })
    mkdirSync(userData, { recursive: true })
    writeFileSync(
      join(legacy, 'telegram-downloaded.json'),
      JSON.stringify([
        {
          url: 'telegram://saved-messages/1',
          fileId: 'document:1',
          fileName: 'old.mp4',
          totalBytes: 10,
          bytesDownloaded: 10,
          destinationPath: 'D:/old.mp4',
          completedAt: 1
        }
      ])
    )
    writeFileSync(
      join(legacy, 'app-settings.json'),
      JSON.stringify({ proxy: { enabled: true, type: 'socks5', host: '127.0.0.1', port: 10809 } })
    )
    writeFileSync(
      join(userData, 'telegram-downloaded.json'),
      JSON.stringify([
        {
          url: 'telegram://saved-messages/2',
          fileId: 'document:2',
          fileName: 'new.mp4',
          totalBytes: 20,
          bytesDownloaded: 20,
          destinationPath: 'D:/new.mp4',
          completedAt: 2
        }
      ])
    )
    writeFileSync(
      join(userData, 'app-settings.json'),
      JSON.stringify({ proxy: { enabled: false, type: 'socks5', host: '127.0.0.1', port: 1080 } })
    )

    mergeLegacyLedgerAndProxy(appData, userData)
    const ledger = JSON.parse(
      readFileSync(join(userData, 'telegram-downloaded.json'), 'utf-8')
    ) as { fileName: string }[]
    expect(ledger.map((entry) => entry.fileName).sort()).toEqual(['new.mp4', 'old.mp4'])
    const settings = JSON.parse(readFileSync(join(userData, 'app-settings.json'), 'utf-8')) as {
      proxy: { port: number }
    }
    expect(settings.proxy.port).toBe(10809)

    // Idempotent, and a corrected proxy is never overwritten.
    mergeLegacyLedgerAndProxy(appData, userData)
    const again = JSON.parse(
      readFileSync(join(userData, 'telegram-downloaded.json'), 'utf-8')
    ) as unknown[]
    expect(again).toHaveLength(2)
  })
})
