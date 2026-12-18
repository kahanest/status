import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  ENVIRONMENTS,
  FAILURES_BEFORE_UNSURE,
  environmentOf,
  REPUBLISH_MS,
  fingerprint,
  lastDays,
  nextState,
  nzDay,
  nzTime,
  frTime,
  LANGUAGES,
  PUBLISHED_LANGUAGES,
  ROWS,
  WORDS,
  readStatus,
  renderAtom,
  renderJson,
  renderPage,
  rowWords,
  shouldPublish,
  shownRows,
} from '../src/status.mjs'

const NOW = new Date('2026-12-08T03:00:00Z') // 4 pm Tue 8 Dec in New Zealand

function answer(overrides = {}) {
  return {
    checked_at: '2026-12-08T02:59:00Z',
    rows: ['app', 'saves', 'banks', 'messages', 'support'].map((row) => ({
      row,
      level: 'ok',
      template: null,
      since: null,
      watching: false,
      ends_at: null,
      line: null,
    })),
    planned: [],
    history: [],
    ...overrides,
  }
}

function withRow(row, fields) {
  const a = answer()
  a.rows = a.rows.map((r) => (r.row === row ? { ...r, ...fields } : r))
  return a
}

test('reads a quiet answer', () => {
  const s = readStatus(answer())
  assert.equal(s.rows.length, 5)
  assert.ok(s.rows.every((r) => r.level === 'ok'))
})

test('refuses an answer that is not what migration 185 gives', () => {
  assert.throws(() => readStatus(null))
  assert.throws(() => readStatus(answer({ rows: [] })))
  assert.throws(() => readStatus(withRow('saves', { level: 'broken' })))
  assert.throws(() => readStatus(withRow('saves', { template: 'cause' })))
  assert.throws(() => readStatus(answer({ planned: [{ rows: ['pot'], starts_at: NOW.toISOString() }] })))
  assert.throws(() => readStatus(answer({ history: [{ row: 'app', day: 'yesterday', level: 'slow' }] })))
})

test('keeps only what the page shows', () => {
  const a = withRow('saves', { level: 'slow', template: 'slow', cause: 'supplier' })
  const s = readStatus(a)
  assert.equal(JSON.stringify(s).includes('supplier'), false)
})

test('one failed read keeps the last status; two show every row slow', () => {
  const status = readStatus(answer())
  const first = nextState({ failures: 0, status }, { ok: false })
  assert.equal(first.failures, 1)
  assert.equal(first.unsure, false)
  const second = nextState(first, { ok: false })
  assert.equal(second.failures, FAILURES_BEFORE_UNSURE)
  assert.equal(second.unsure, true)
  assert.ok(shownRows(second).every((r) => r.level === 'slow'))
  const back = nextState(second, { ok: true, status })
  assert.equal(back.failures, 0)
  assert.equal(back.unsure, false)
})

test('with nothing ever read, the page is unsure', () => {
  const s = nextState(null, { ok: false })
  assert.equal(s.unsure, true)
  assert.match(renderPage(s, NOW), /We can(&#39;|')t check right now/)
})

test('publishes on a change, a new failure count, or after 30 minutes', () => {
  const status = readStatus(answer())
  const state = nextState(null, { ok: true, status })
  const previous = { fingerprint: fingerprint(state), updatedAt: NOW.toISOString() }
  assert.equal(shouldPublish(null, state, NOW), true)
  assert.equal(shouldPublish(previous, state, new Date(NOW.getTime() + 60_000)), false)
  assert.equal(shouldPublish(previous, state, new Date(NOW.getTime() + REPUBLISH_MS)), true)
  const failed = nextState(state, { ok: false })
  assert.equal(shouldPublish(previous, failed, NOW), true)
  const slow = nextState(state, { ok: true, status: readStatus(withRow('app', { level: 'slow', template: 'slow' })) })
  assert.equal(shouldPublish(previous, slow, NOW), true)
})

test('New Zealand times', () => {
  assert.equal(nzTime('2026-12-08T08:30:00Z'), 'Tue 8 Dec, 9:30 pm')
  assert.equal(nzDay('2026-12-01'), 'Tue 1 Dec')
  const days = lastDays(NOW)
  assert.equal(days.length, 90)
  assert.equal(days.at(-1), '2026-12-08')
  assert.equal(days[0], '2026-09-10')
})

test('row words never name a cause', () => {
  assert.deepEqual(rowWords({ level: 'ok', template: null }), ['Nothing to report.'])
  const paused = rowWords({ level: 'down', template: 'paused', since: '2026-12-08T02:00:00Z' })
  assert.match(paused[0], /No money moves/)
  assert.match(paused[1], /^Since /)
  const watching = rowWords({ level: 'slow', template: 'slow', watching: true, line: 'Our words.' })
  assert.ok(watching.includes('Our words.'))
  assert.ok(watching.some((w) => /keeping an eye/.test(w)))
})

test('the page escapes staff words and has no script', () => {
  const status = readStatus(withRow('banks', { level: 'slow', template: 'slow', line: '<script>x</script>' }))
  const html = renderPage(nextState(null, { ok: true, status }), NOW)
  assert.equal(html.includes('<script'), false)
  assert.ok(html.includes('&lt;script&gt;'))
  assert.match(html, /Connections to banks: slow/)
  assert.ok(html.includes("default-src 'none'"))
})

test('the summary says everything is fine, or how many parts are not', () => {
  const quiet = renderPage(nextState(null, { ok: true, status: readStatus(answer()) }), NOW)
  assert.match(quiet, /Everything is working normally/)
  const a = answer()
  a.rows[0] = { ...a.rows[0], level: 'slow', template: 'slow' }
  a.rows[1] = { ...a.rows[1], level: 'down', template: 'paused' }
  const two = renderPage(nextState(null, { ok: true, status: readStatus(a) }), NOW)
  assert.match(two, /2 parts of KahaNest aren(&#39;|')t working normally/)
  assert.match(two, /Paused/)
})

test('history lists each day with a problem, false alarms said so', () => {
  const status = readStatus(
    answer({
      history: [
        { row: 'saves', day: '2026-12-01', level: 'slow', false_alarm: true },
        { row: 'saves', day: '2026-12-02', level: 'down', false_alarm: false },
      ],
    }),
  )
  const html = renderPage(nextState(null, { ok: true, status }), NOW)
  assert.match(html, /Tue 1 Dec: slow, which turned out to be a false alarm/)
  assert.match(html, /Wed 2 Dec: not working/)
  assert.match(html, /No problems in the last 90 days/)
})

test('planned maintenance shows with its rows and line', () => {
  const status = readStatus(
    answer({
      planned: [
        {
          rows: ['app', 'saves'],
          starts_at: '2026-12-09T22:00:00Z',
          ends_at: '2026-12-09T23:00:00Z',
          line: 'Faster sign-in.',
        },
      ],
    }),
  )
  const state = nextState(null, { ok: true, status })
  const html = renderPage(state, NOW)
  assert.match(html, /Thu 10 Dec, 11:00 am to 12:00 pm: Signing in and the app, Saves\./)
  assert.match(html, /Faster sign-in\./)
  const feed = renderAtom(state, NOW, 'https://status.kahanest.com')
  assert.match(feed, /<title>Planned maintenance<\/title>/)
})

test('the JSON copy carries the state the next run reads back', () => {
  const state = nextState(null, { ok: true, status: readStatus(answer()) })
  const json = JSON.parse(renderJson(state, NOW))
  assert.equal(json.version, 1)
  assert.equal(json.failures, 0)
  assert.equal(json.fingerprint, fingerprint(state))
  assert.deepEqual(json.status, state.status)
})

test('French is drawn but not published until the translator has reviewed it', () => {
  assert.deepEqual(LANGUAGES, ['en', 'fr'])
  assert.deepEqual(PUBLISHED_LANGUAGES, ['en'])
  const state = nextState(null, { ok: true, status: readStatus(answer()) })
  // With English alone, the English page links to no other language.
  const english = renderPage(state, NOW)
  assert.equal(english.includes('hreflang'), false)
  assert.equal(english.includes('class="languages"'), false)
})

test('the French page: its own words, French formats, staff lines marked English', () => {
  const status = readStatus(
    answer({
      rows: answer().rows.map((r) =>
        r.row === 'saves'
          ? { ...r, level: 'down', template: 'paused', since: '2026-12-08T02:00:00Z', line: 'Our words.' }
          : r,
      ),
      history: [{ row: 'saves', day: '2026-12-01', level: 'down', false_alarm: false }],
    }),
  )
  const html = renderPage(nextState(null, { ok: true, status }), NOW, 'fr', ['en', 'fr'])
  assert.match(html, /<html lang="fr">/)
  assert.match(html, /État du service/)
  assert.match(html, /Épargnes\u202f: en pause/)
  assert.match(html, /<p lang="en-NZ">Our words\.<\/p>/)
  assert.match(html, /1er déc\. : ne fonctionne pas/)
  assert.match(html, /href="\.\.\/style\.css"/)
  assert.match(html, /<a href="\.\.\/" hreflang="en-NZ" lang="en-NZ">English<\/a>/)
  assert.equal(html.includes('<script'), false)
  assert.equal(frTime('2026-12-08T08:30:00Z'), 'mar. 8 déc., 21:30')
  assert.equal(frTime('2026-11-30T11:05:00Z'), 'mar. 1er déc., 00:05')
  // Every fixed word the English page has, the French page has too.
  for (const key of Object.keys(WORDS.en)) assert.ok(key in WORDS.fr, key)
  for (const row of ROWS) assert.ok(WORDS.fr.rows[row], row)
  // With both published, English links to French.
  const english = renderPage(nextState(null, { ok: true, status }), NOW, 'en', ['en', 'fr'])
  assert.match(english, /<a href="fr\/" hreflang="fr" lang="fr">Français<\/a>/)
})

test('a test site carries the TEST mark, its line and noindex; production carries none', () => {
  assert.deepEqual(ENVIRONMENTS, ['production', 'test'])
  assert.equal(environmentOf(undefined), 'production')
  assert.throws(() => environmentOf('staging'))
  const state = nextState(null, { ok: true, status: readStatus(answer()) })
  const prod = renderPage(state, NOW)
  assert.equal(prod.includes('env-mark'), false)
  assert.equal(prod.includes('noindex'), false)
  assert.equal(prod.includes(WORDS.en.testNote), false)
  for (const lang of LANGUAGES) {
    const page = renderPage(state, NOW, lang, PUBLISHED_LANGUAGES, 'test')
    assert.ok(page.includes('<span class="env-mark">TEST</span>'))
    assert.ok(page.includes(WORDS[lang].testNote.replace('’', '&#39;').slice(0, 10)))
    assert.ok(page.includes('<meta name="robots" content="noindex, nofollow">'))
    assert.ok(page.includes(`<title>TEST: `))
    assert.equal(/<script/i.test(page), false)
  }
  assert.ok(renderAtom(state, NOW, 'https://status.test.kahanest.com', 'test').includes('<title>TEST: KahaNest'))
  assert.equal(JSON.parse(renderJson(state, NOW, 'test')).environment, 'test')
  assert.equal(JSON.parse(renderJson(state, NOW)).environment, 'production')
})
