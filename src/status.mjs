// The KahaNest status page: what public_service_status() answers, as a static page, a JSON copy
// and an Atom feed (docs/service-status.md section 10 in the main repository). Pure: read.mjs
// does the reading and writing. No dependency, no script on the page, nothing from another host.

/** The rows, in the order customers see them (migration 185). */
export const ROWS = ['app', 'saves', 'banks', 'messages', 'support']

export const ROW_NAMES = {
  app: 'Signing in and the app',
  saves: 'Saves',
  banks: 'Connections to banks',
  messages: 'Messages and notifications',
  support: 'Help and support',
}

export const LEVEL_WORDS = {
  ok: 'Working normally',
  slow: 'Slow',
  down: 'Not working',
  maintenance: 'Planned maintenance',
  paused: 'Paused',
}

/** Worst first, for the day bars and the summary. */
const RANK = { ok: 0, maintenance: 1, slow: 2, down: 3 }

/** Read twice in a row with no answer, the page shows every row Slow (SS4: unsure is Slow). */
export const FAILURES_BEFORE_UNSURE = 2

/** Published at least this often while nothing changes, so the shown time stays fresh. */
export const REPUBLISH_MS = 30 * 60 * 1000

export const HISTORY_DAYS = 90

const TIME_ZONE = 'Pacific/Auckland'

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function wrong(what) {
  throw new Error(`public_service_status: ${what}`)
}

function instantOrNull(value, what) {
  if (value === null || value === undefined) return null
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) wrong(what)
  return new Date(value).toISOString()
}

function textOrNull(value, what) {
  if (value === null || value === undefined) return null
  if (typeof value !== 'string' || value.length > 300) wrong(what)
  return value
}

function rowsOf(value, what) {
  if (!Array.isArray(value) || value.some((r) => !ROWS.includes(r))) wrong(what)
  return [...new Set(value)]
}

/**
 * Checks public_service_status()'s answer field by field, keeping only what the page shows.
 * Anything unexpected refuses the whole answer, which then counts as a failed read.
 */
export function readStatus(value) {
  if (!isRecord(value)) wrong('the answer')
  const checkedAt = instantOrNull(value.checked_at, 'checked_at')
  if (checkedAt === null) wrong('checked_at')
  if (!Array.isArray(value.rows)) wrong('rows')
  const rows = value.rows.map((r) => {
    if (!isRecord(r) || !ROWS.includes(r.row)) wrong('a row')
    if (!['ok', 'slow', 'down', 'maintenance'].includes(r.level)) wrong('a level')
    const template = r.template ?? null
    if (template !== null && !['slow', 'down', 'paused', 'maintenance'].includes(template)) {
      wrong('a template')
    }
    return {
      row: r.row,
      level: r.level,
      template,
      since: instantOrNull(r.since, 'since'),
      watching: r.watching === true,
      endsAt: instantOrNull(r.ends_at, 'ends_at'),
      line: textOrNull(r.line, 'line'),
    }
  })
  if (ROWS.some((row) => !rows.some((r) => r.row === row))) wrong('a missing row')
  if (!Array.isArray(value.planned)) wrong('planned')
  const planned = value.planned.map((p) => {
    if (!isRecord(p)) wrong('a window')
    const startsAt = instantOrNull(p.starts_at, 'starts_at')
    if (startsAt === null) wrong('starts_at')
    return {
      rows: rowsOf(p.rows, 'a window'),
      startsAt,
      endsAt: instantOrNull(p.ends_at, 'ends_at'),
      line: textOrNull(p.line, 'line'),
    }
  })
  if (!Array.isArray(value.history)) wrong('history')
  const history = value.history.map((h) => {
    if (!isRecord(h) || !ROWS.includes(h.row)) wrong('a day')
    if (typeof h.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(h.day)) wrong('a day')
    if (!['slow', 'down', 'maintenance'].includes(h.level)) wrong('a day')
    return { row: h.row, day: h.day, level: h.level, falseAlarm: h.false_alarm === true }
  })
  return {
    checkedAt,
    rows: ROWS.map((row) => rows.find((r) => r.row === row)),
    planned,
    history,
  }
}

/**
 * What to publish after this run's read: the new status, or the last one kept while a read fails,
 * and whether the page should say it cannot check (two failed reads in a row, or none ever).
 */
export function nextState(previous, read) {
  const failures = read.ok ? 0 : (previous?.failures ?? 0) + 1
  const status = read.ok ? read.status : (previous?.status ?? null)
  const unsure = status === null || failures >= FAILURES_BEFORE_UNSURE
  return { failures, status, unsure }
}

/** The rows as the page shows them: every row Slow while unsure. */
export function shownRows(state) {
  if (!state.unsure) return state.status.rows
  return ROWS.map((row) => ({
    row,
    level: 'slow',
    template: 'unsure',
    since: null,
    watching: false,
    endsAt: null,
    line: null,
  }))
}

/** A stable fingerprint of what the page says, so an unchanged page is not published again. */
export function fingerprint(state) {
  return JSON.stringify({
    unsure: state.unsure,
    failures: state.failures,
    rows: shownRows(state),
    planned: state.status?.planned ?? [],
    history: state.status?.history ?? [],
  })
}

/** Whether to publish: something changed, or the last publish is getting old. */
export function shouldPublish(previous, state, now) {
  if (!previous) return true
  if (previous.fingerprint !== fingerprint(state)) return true
  const last = Date.parse(previous.updatedAt ?? '')
  return Number.isNaN(last) || now.getTime() - last >= REPUBLISH_MS
}

// ── Words and times ──────────────────────────────────────────────────────────────────────

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/** "Tue 8 Dec, 9:30 pm", in New Zealand time. */
export function nzTime(iso) {
  const parts = new Intl.DateTimeFormat('en-NZ', {
    timeZone: TIME_ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(new Date(iso))
  const get = (type) => parts.find((p) => p.type === type)?.value ?? ''
  const period = get('dayPeriod').toLowerCase().replaceAll('.', '')
  return `${get('weekday')} ${get('day')} ${get('month')}, ${get('hour')}:${get('minute')} ${period}`
}

/** "9:30 pm", in New Zealand time. */
export function nzClock(iso) {
  return nzTime(iso).split(', ')[1]
}

function sameNzDay(a, b) {
  return nzToday(new Date(a)) === nzToday(new Date(b))
}

/** "Tue 8 Dec" for a YYYY-MM-DD day. */
export function nzDay(day) {
  const [y, m, d] = day.split('-').map(Number)
  return new Intl.DateTimeFormat('en-NZ', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .format(new Date(Date.UTC(y, m - 1, d)))
    .replace(',', '')
}

/** Today's date in New Zealand as YYYY-MM-DD. */
export function nzToday(now) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(now)
}

/** The last {@link HISTORY_DAYS} New Zealand days, oldest first, ending today. */
export function lastDays(now) {
  const [y, m, d] = nzToday(now).split('-').map(Number)
  const days = []
  for (let back = HISTORY_DAYS - 1; back >= 0; back -= 1) {
    days.push(new Date(Date.UTC(y, m - 1, d - back)).toISOString().slice(0, 10))
  }
  return days
}

function levelWord(r) {
  return r.template === 'paused' ? LEVEL_WORDS.paused : LEVEL_WORDS[r.level]
}

/** The words under a row's name: fixed, in our words, never a cause, supplier or bank. */
export function rowWords(r) {
  const words = []
  switch (r.template) {
    case 'unsure':
      words.push("We can't check this right now, so we're showing it as slow to be safe.")
      break
    case 'slow':
      words.push('Running slowly. We are looking into it.')
      break
    case 'down':
      words.push('Not working right now. We are working on it.')
      break
    case 'paused':
      words.push('Paused. No money moves until they start again.')
      break
    case 'maintenance':
      words.push(
        r.endsAt ? `Planned maintenance until ${nzTime(r.endsAt)}.` : 'Planned maintenance.',
      )
      break
    default:
      words.push('Nothing to report.')
  }
  if (r.line) words.push(r.line)
  if (r.watching) words.push("It's fixed. We're keeping an eye on it for 15 minutes.")
  if (r.since && r.level !== 'ok') words.push(`Since ${nzTime(r.since)}.`)
  return words
}

function summaryOf(state, rows) {
  if (state.unsure) {
    return {
      level: 'slow',
      title: "We can't check right now",
      text: state.status
        ? `We last could at ${nzTime(state.status.checkedAt)}. Until we can again, we show every part as slow, to be safe.`
        : 'Until we can, we show every part as slow, to be safe.',
    }
  }
  const worst = rows.reduce((w, r) => (RANK[r.level] > RANK[w.level] ? r : w), rows[0])
  if (worst.level === 'ok') {
    return { level: 'ok', title: 'Everything is working normally', text: null }
  }
  const notOk = rows.filter((r) => r.level !== 'ok').length
  return {
    level: worst.level,
    title:
      notOk === 1
        ? `${ROW_NAMES[worst.row]}: ${levelWord(worst).toLowerCase()}`
        : `${notOk} parts of KahaNest aren't working normally`,
    text: null,
  }
}

function windowText(w) {
  const when = w.endsAt
    ? `${nzTime(w.startsAt)} to ${sameNzDay(w.startsAt, w.endsAt) ? nzClock(w.endsAt) : nzTime(w.endsAt)}`
    : `From ${nzTime(w.startsAt)}`
  return `${when}: ${w.rows.map((r) => ROW_NAMES[r]).join(', ')}.`
}

const MARK = `<svg class="mark" viewBox="0 0 100 74" aria-hidden="true" focusable="false"><g class="arcs"><path d="M12 31A38 38 0 0 0 88 31"/><path d="M26 31A24 24 0 0 0 74 31"/></g><circle class="dot" cx="50" cy="11" r="11"/></svg>`

function dayBars(row, history, days) {
  const byDay = new Map(history.filter((h) => h.row === row).map((h) => [h.day, h]))
  const cells = days
    .map((day) => {
      const h = byDay.get(day)
      const level = h ? (h.falseAlarm ? 'false' : h.level) : 'ok'
      return `<span class="day day-${level}"></span>`
    })
    .join('')
  const listed = days
    .filter((day) => byDay.has(day))
    .reverse()
    .map((day) => {
      const h = byDay.get(day)
      const note = h.falseAlarm ? ', which turned out to be a false alarm' : ''
      return `<li>${escapeHtml(nzDay(day))}: ${escapeHtml(LEVEL_WORDS[h.level].toLowerCase())}${note}</li>`
    })
  return `<div class="bars" aria-hidden="true">${cells}</div>
          <p class="bars-key" aria-hidden="true"><span>90 days ago</span><span>Today</span></p>
          ${
            listed.length === 0
              ? '<p>No problems in the last 90 days.</p>'
              : `<ul class="days">${listed.join('')}</ul>`
          }`
}

/** The whole page. */
export function renderPage(state, now) {
  const rows = shownRows(state)
  const summary = summaryOf(state, rows)
  const history = state.status?.history ?? []
  const planned = state.status?.planned ?? []
  const days = lastDays(now)
  const rowHtml = rows
    .map((r) => {
      const open = r.level === 'ok' ? '' : ' open'
      return `<li class="row level-${r.level}">
        <details${open}>
          <summary><span class="row-name">${escapeHtml(ROW_NAMES[r.row])}</span><span class="row-level"><span class="dot-level" aria-hidden="true"></span>${escapeHtml(levelWord(r))}</span></summary>
          <div class="row-body">
            ${rowWords(r)
              .map((w) => `<p>${escapeHtml(w)}</p>`)
              .join('')}
            <h3>Last 90 days</h3>
            ${dayBars(r.row, history, days)}
          </div>
        </details>
      </li>`
    })
    .join('\n')
  const plannedHtml =
    planned.length === 0
      ? ''
      : `<section aria-labelledby="planned-title">
      <h2 id="planned-title">Planned maintenance</h2>
      <ul class="planned">${planned
        .map(
          (w) =>
            `<li><p>${escapeHtml(windowText(w))}</p>${w.line ? `<p>${escapeHtml(w.line)}</p>` : ''}</li>`,
        )
        .join('')}</ul>
    </section>`
  return `<!doctype html>
<html lang="en-NZ">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="light dark">
<title>KahaNest service status</title>
<meta name="description" content="Whether KahaNest is working normally, and planned maintenance.">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="style.css">
<link rel="alternate" type="application/atom+xml" title="KahaNest service status" href="feed.xml">
</head>
<body>
<header class="top">
  <a class="logo" href="https://kahanest.com/">${MARK}<span class="name">KahaNest</span></a>
</header>
<main>
  <h1>Service status</h1>
  <div class="summary level-${summary.level}" role="status">
    <p class="summary-title"><span class="dot-level" aria-hidden="true"></span>${escapeHtml(summary.title)}</p>
    ${summary.text ? `<p>${escapeHtml(summary.text)}</p>` : ''}
  </div>
  <p class="checked">Last updated ${escapeHtml(nzTime(now.toISOString()))}, New Zealand time. We check every 5 minutes and update this page as soon as anything changes.</p>
  ${plannedHtml}
  <section aria-labelledby="parts-title">
    <h2 id="parts-title">Each part of KahaNest</h2>
    <p class="hint">Open a part to see its last 90 days.</p>
    <ul class="rows">
${rowHtml}
    </ul>
  </section>
  <section aria-labelledby="safe-title">
    <h2 id="safe-title">Staying safe</h2>
    <p>This page never asks you to sign in, or for a code or password. If a page or message says it's our status page and asks for one, it isn't us.</p>
    <p>Your own banks' connections are shown in the KahaNest app.</p>
  </section>
</main>
<footer>
  <p><a href="feed.xml">Atom feed</a> · <a href="status.json">JSON</a> · <a href="https://kahanest.com/">kahanest.com</a></p>
</footer>
</body>
</html>
`
}

/** The JSON copy, which the next run also reads back as its previous state. */
export function renderJson(state, now) {
  return `${JSON.stringify(
    {
      version: 1,
      updatedAt: now.toISOString(),
      unsure: state.unsure,
      failures: state.failures,
      fingerprint: fingerprint(state),
      rows: shownRows(state).map((r) => ({
        row: r.row,
        name: ROW_NAMES[r.row],
        level: r.level,
        words: levelWord(r),
        details: rowWords(r),
      })),
      status: state.status,
    },
    null,
    2,
  )}\n`
}

/** The Atom feed: each part not working normally and each planned window, by when it began. */
export function renderAtom(state, now, siteUrl) {
  const base = siteUrl.replace(/\/$/, '')
  const entries = []
  for (const r of shownRows(state)) {
    if (r.level === 'ok') continue
    const at = r.since ?? state.status?.checkedAt ?? now.toISOString()
    entries.push({
      id: `${base}/#${r.row}-${at}`,
      title: `${ROW_NAMES[r.row]}: ${levelWord(r).toLowerCase()}`,
      updated: at,
      text: rowWords(r).join(' '),
    })
  }
  for (const w of state.status?.planned ?? []) {
    entries.push({
      id: `${base}/#planned-${w.startsAt}`,
      title: 'Planned maintenance',
      updated: w.startsAt,
      text: [windowText(w), w.line].filter(Boolean).join(' '),
    })
  }
  const updated = entries.reduce((u, e) => (e.updated > u ? e.updated : u), '1970-01-01T00:00:00.000Z')
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>KahaNest service status</title>
  <id>${escapeHtml(base)}/</id>
  <link href="${escapeHtml(base)}/"/>
  <link rel="self" href="${escapeHtml(base)}/feed.xml"/>
  <updated>${entries.length === 0 ? now.toISOString() : updated}</updated>
  <author><name>KahaNest</name></author>
${entries
  .map(
    (e) => `  <entry>
    <id>${escapeHtml(e.id)}</id>
    <title>${escapeHtml(e.title)}</title>
    <updated>${escapeHtml(e.updated)}</updated>
    <link href="${escapeHtml(base)}/"/>
    <content type="text">${escapeHtml(e.text)}</content>
  </entry>`,
  )
  .join('\n')}
</feed>
`
}
