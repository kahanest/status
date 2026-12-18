// One run of the status job (publish.yml): reads public_service_status() once, reads back the
// last published status.json as the previous state, writes the site into the folder given and
// says whether to publish. Run as: node src/read.mjs <out folder>
//
// Environment: STATUS_URL (the database's address), STATUS_KEY (its publishable key, public by
// design: it opens only what anyone may call), PREVIOUS_URL (the published status.json, may be
// unreachable on the first run), SITE_URL (for the feed's links), STATUS_ENV (production, the
// default, or test), GITHUB_OUTPUT (set by Actions).

import { appendFile, copyFile, mkdir, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import {
  environmentOf,
  folderOf,
  nextState,
  PUBLISHED_LANGUAGES,
  readStatus,
  renderAtom,
  renderJson,
  renderPage,
  shouldPublish,
} from './status.mjs'

const TIMEOUT_MS = 15_000

async function fetchJson(url, init) {
  const answer = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!answer.ok) throw new Error(`HTTP ${answer.status}`)
  return answer.json()
}

async function readPrevious(url) {
  if (!url) return null
  try {
    const previous = await fetchJson(url, { cache: 'no-store' })
    return previous?.version === 1 ? previous : null
  } catch (error) {
    console.log(`No previous status (${error.message}); starting afresh.`)
    return null
  }
}

async function readNow(baseUrl, key) {
  try {
    const answer = await fetchJson(`${baseUrl.replace(/\/$/, '')}/rest/v1/rpc/public_service_status`, {
      method: 'POST',
      headers: { apikey: key, 'content-type': 'application/json' },
      body: '{}',
    })
    return { ok: true, status: readStatus(answer) }
  } catch (error) {
    // Only the kind of failure is printed: the answer itself is never logged.
    console.log(`Read failed: ${error.message}`)
    return { ok: false }
  }
}

async function copyAssets(out, env) {
  await mkdir(join(out, 'fonts'), { recursive: true })
  for (const file of await readdir('assets/fonts')) {
    await copyFile(join('assets/fonts', file), join(out, 'fonts', file))
  }
  await copyFile('assets/style.css', join(out, 'style.css'))
  await copyFile('assets/favicon.svg', join(out, 'favicon.svg'))
  // A test site asks every crawler to keep out (ADR 0015 in the main repository).
  await copyFile(env === 'test' ? 'assets/robots-test.txt' : 'assets/robots.txt', join(out, 'robots.txt'))
}

async function main() {
  const out = process.argv[2] ?? '_site'
  const { STATUS_URL, STATUS_KEY, PREVIOUS_URL, SITE_URL, STATUS_ENV, GITHUB_OUTPUT } = process.env
  const env = environmentOf(STATUS_ENV)
  if (!STATUS_URL || !STATUS_KEY) throw new Error('STATUS_URL and STATUS_KEY are needed')
  const now = new Date()
  const previousJson = await readPrevious(PREVIOUS_URL)
  const read = await readNow(STATUS_URL, STATUS_KEY)
  const previous = previousJson
    ? { failures: previousJson.failures, status: previousJson.status }
    : null
  const state = nextState(previous, read)
  const publish = shouldPublish(previousJson, state, now)
  await mkdir(out, { recursive: true })
  await copyAssets(out, env)
  // English at the root; each other published language in its own folder (journey J47).
  for (const lang of PUBLISHED_LANGUAGES) {
    const folder = join(out, folderOf(lang))
    await mkdir(folder, { recursive: true })
    await writeFile(join(folder, 'index.html'), renderPage(state, now, lang, PUBLISHED_LANGUAGES, env))
  }
  await writeFile(join(out, 'status.json'), renderJson(state, now, env))
  await writeFile(join(out, 'feed.xml'), renderAtom(state, now, SITE_URL ?? 'https://status.kahanest.com', env))
  console.log(
    `read ${read.ok ? 'ok' : 'failed'}, failures ${state.failures}, unsure ${state.unsure}, publish ${publish}`,
  )
  if (GITHUB_OUTPUT) await appendFile(GITHUB_OUTPUT, `publish=${publish}\n`)
}

await main()
