/**
 * Pre-extracts winCodeSign for electron-builder on Windows.
 *
 * winCodeSign-2.6.0.7z contains macOS symlinks (darwin/) that fail to extract
 * on Windows without Developer Mode. This script downloads the archive and
 * extracts it excluding darwin/ and linux/, so only the Windows tools are
 * written to disk. electron-builder then skips its own download attempt.
 */

'use strict'

const { existsSync, mkdirSync, readdirSync, renameSync, unlinkSync } = require('node:fs')
const { createWriteStream } = require('node:fs')
const { join } = require('node:path')
const { homedir, platform } = require('node:os')
const { execFileSync } = require('node:child_process')
const https = require('node:https')

if (platform() !== 'win32') process.exit(0)

const NAME = 'winCodeSign'
const VERSION = '2.6.0'
const CACHE_BASE = join(homedir(), 'AppData', 'Local', 'electron-builder', 'Cache', NAME)
const CACHE_DIR = join(CACHE_BASE, `${NAME}-${VERSION}`)

// Check that the directory exists AND has rcedit-x64.exe (not just an empty dir)
if (existsSync(join(CACHE_DIR, 'rcedit-x64.exe'))) {
  console.log(`[prepare-wincsr] cache valid: ${CACHE_DIR}`)
  process.exit(0)
}

// Locate 7za.exe — search pnpm virtual store under monorepo root
function find7za() {
  try { return require('7zip-bin').path7za } catch {}
  const pnpmStore = join(process.cwd(), '..', '..', 'node_modules', '.pnpm')
  if (existsSync(pnpmStore)) {
    const entry = readdirSync(pnpmStore).find(d => d.startsWith('7zip-bin@'))
    if (entry) {
      const p = join(pnpmStore, entry, 'node_modules', '7zip-bin', 'win', 'x64', '7za.exe')
      if (existsSync(p)) return p
    }
  }
  throw new Error('7za.exe not found. Run pnpm install first.')
}

// Download with redirect following — creates WriteStream only on the final response
function download(url, dest) {
  return new Promise((resolve, reject) => {
    const follow = (target) => {
      https.get(target, (res) => {
        if (res.statusCode === 301 || res.statusCode === 302) {
          res.resume()
          follow(res.headers.location)
          return
        }
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode} from ${target}`))
          return
        }
        const file = createWriteStream(dest)
        res.pipe(file)
        file.on('finish', () => file.close(resolve))
        file.on('error', reject)
        res.on('error', reject)
      }).on('error', reject)
    }
    follow(url)
  })
}

;(async () => {
  const path7za = find7za()
  const ARCHIVE_URL = `https://github.com/electron-userland/electron-builder-binaries/releases/download/${NAME}-${VERSION}/${NAME}-${VERSION}.7z`
  const tmpArchive = join(CACHE_BASE, `${NAME}-${VERSION}-download.7z`)
  const tmpExtract = join(CACHE_BASE, `${NAME}-${VERSION}-extracting`)

  mkdirSync(CACHE_BASE, { recursive: true })

  // Clean up any previous failed state
  if (existsSync(CACHE_DIR)) { require('node:fs').rmSync(CACHE_DIR, { recursive: true, force: true }) }
  if (existsSync(tmpExtract)) { require('node:fs').rmSync(tmpExtract, { recursive: true, force: true }) }

  console.log(`[prepare-wincsr] downloading ${NAME}-${VERSION}...`)
  await download(ARCHIVE_URL, tmpArchive)

  console.log('[prepare-wincsr] extracting (skipping macOS symlinks)...')
  execFileSync(path7za, [
    'x', tmpArchive,
    '-x!darwin',   // skip macOS symlinks
    '-x!linux',    // skip Linux binaries (not needed on Windows)
    `-o${tmpExtract}`,
    '-y',
  ], { stdio: 'inherit' })

  // Atomic rename — CACHE_DIR only exists if extraction succeeded
  renameSync(tmpExtract, CACHE_DIR)
  try { unlinkSync(tmpArchive) } catch {}

  console.log('[prepare-wincsr] done.')
})().catch(err => {
  console.error('[prepare-wincsr] failed:', err.message)
  process.exit(1)
})
