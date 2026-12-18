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

/**
 * The page's languages (docs/language-french.md in the main repository, journey J47). Every
 * language here is drawn and tested; only those in {@link PUBLISHED_LANGUAGES} are written to the
 * site. French is Claude's unreviewed draft (Stuart, 11 Dec 2026, F1): this page has no test
 * copy, so it is published only once the accredited translator has reviewed it (F6).
 */
/**
 * Which KahaNest environment a site shows: production at status.kahanest.com, test at
 * status.test.kahanest.com (Stuart, 18 Dec 2026). A test page carries the TEST mark, the same as
 * the test app's icons, a line saying nothing on it is real, and asks not to be indexed (ADR 0015
 * in the main repository: a non-production host carries its environment's name and noindex).
 */
export const ENVIRONMENTS = ['production', 'test']

/** The environment named, or an error: a site is never drawn for one we don't know. */
export function environmentOf(value) {
  const env = value ?? 'production'
  if (!ENVIRONMENTS.includes(env)) throw new Error(`Unknown environment: ${env}`)
  return env
}

export const LANGUAGES = ['en', 'fr']

/** The languages written to the site: English at /, each other at /<code>/. */
export const PUBLISHED_LANGUAGES = ['en']

/** The folder a language's page lives in, relative to the site's root. */
export function folderOf(lang) {
  return lang === 'en' ? '' : `${lang}/`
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

/** "mar. 8 déc., 21:30", in New Zealand time, French formats (F5). */
export function frTime(iso) {
  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone: TIME_ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const get = (type) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('weekday')} ${frDayNumber(get('day'))} ${get('month')}, ${get('hour')}:${get('minute')}`
}

/** French writes the first of the month "1er" (F5). */
function frDayNumber(day) {
  return day === '1' ? '1er' : day
}

/** "21:30", in New Zealand time. */
export function frClock(iso) {
  return frTime(iso).split(', ')[1]
}

function sameNzDay(a, b) {
  return nzToday(new Date(a)) === nzToday(new Date(b))
}

function dayIn(locale, day) {
  const [y, m, d] = day.split('-').map(Number)
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .format(new Date(Date.UTC(y, m - 1, d)))
    .replace(',', '')
}

/** "Tue 8 Dec" for a YYYY-MM-DD day. */
export function nzDay(day) {
  return dayIn('en-NZ', day)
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

// A narrow no-break space, which French puts before ? ! : ; (F5).
const NNBSP = ' '

/**
 * The page's fixed words in each language. Our words only: never a cause, a supplier or a bank.
 * A line staff wrote (a row's or a window's `line`) is shown as written, in English.
 */
export const WORDS = {
  en: {
    htmlLang: 'en-NZ',
    rows: ROW_NAMES,
    levels: LEVEL_WORDS,
    time: nzTime,
    clock: nzClock,
    day: nzDay,
    unsure: "We can't check this right now, so we're showing it as slow to be safe.",
    slow: 'Running slowly. We are looking into it.',
    down: 'Not working right now. We are working on it.',
    paused: 'Paused. No money moves until they start again.',
    maintenanceUntil: (t) => `Planned maintenance until ${t}.`,
    maintenance: 'Planned maintenance.',
    nothing: 'Nothing to report.',
    watching: "It's fixed. We're keeping an eye on it for 15 minutes.",
    since: (t) => `Since ${t}.`,
    cantCheck: "We can't check right now",
    cantCheckSince: (t) =>
      `We last could at ${t}. Until we can again, we show every part as slow, to be safe.`,
    cantCheckEver: 'Until we can, we show every part as slow, to be safe.',
    allOk: 'Everything is working normally',
    oneRow: (name, level) => `${name}: ${level.toLowerCase()}`,
    manyRows: (n) => `${n} parts of KahaNest aren't working normally`,
    window: (when, names) => `${when}: ${names.join(', ')}.`,
    from: (t) => `From ${t}`,
    span: (a, b) => `${a} to ${b}`,
    daysAgo: '90 days ago',
    today: 'Today',
    noProblems: 'No problems in the last 90 days.',
    dayItem: (day, level, falseAlarm) =>
      `${day}: ${level.toLowerCase()}${falseAlarm ? ', which turned out to be a false alarm' : ''}`,
    title: 'KahaNest service status',
    description: 'Whether KahaNest is working normally, and planned maintenance.',
    heading: 'Service status',
    checked: (t) =>
      `Last updated ${t}, New Zealand time. We check every 5 minutes and update this page as soon as anything changes.`,
    planned: 'Planned maintenance',
    parts: 'Each part of KahaNest',
    hint: 'Open a part to see its last 90 days.',
    last90: 'Last 90 days',
    safeTitle: 'Staying safe',
    safe: [
      "This page never asks you to sign in, or for a code or password. If a page or message says it's our status page and asks for one, it isn't us.",
      "Your own banks' connections are shown in the KahaNest app.",
    ],
    feed: 'Atom feed',
    otherName: 'English',
    testMark: 'TEST',
    testNote: 'The test system. Nothing here is about real customers or real money.',
  },
  fr: {
    htmlLang: 'fr',
    rows: {
      app: 'Connexion et app',
      saves: 'Épargnes',
      banks: 'Connexions aux banques',
      messages: 'Messages et notifications',
      support: 'Aide et assistance',
    },
    levels: {
      ok: 'Fonctionne normalement',
      slow: 'Lent',
      down: 'Ne fonctionne pas',
      maintenance: 'Maintenance prévue',
      paused: 'En pause',
    },
    time: frTime,
    clock: frClock,
    day: (d) => dayIn('fr-FR', d).replace(/(^|\s)1(?=\s)/, '$11er'),
    unsure: `Nous ne pouvons pas vérifier pour le moment, alors nous l’affichons comme lent par prudence.`,
    slow: 'Fonctionne lentement. Nous examinons le problème.',
    down: 'Ne fonctionne pas pour le moment. Nous y travaillons.',
    paused: 'En pause. Aucun argent ne circule jusqu’à la reprise.',
    maintenanceUntil: (t) => `Maintenance prévue jusqu’au ${t}.`,
    maintenance: 'Maintenance prévue.',
    nothing: 'Rien à signaler.',
    watching: 'C’est réparé. Nous gardons un œil dessus pendant 15 minutes.',
    since: (t) => `Depuis le ${t}.`,
    cantCheck: 'Nous ne pouvons pas vérifier pour le moment',
    cantCheckSince: (t) =>
      `Notre dernière vérification date du ${t}. D’ici la prochaine, nous affichons chaque partie comme lente, par prudence.`,
    cantCheckEver:
      'D’ici notre prochaine vérification, nous affichons chaque partie comme lente, par prudence.',
    allOk: 'Tout fonctionne normalement',
    oneRow: (name, level) => `${name}${NNBSP}: ${level.toLowerCase()}`,
    manyRows: (n) => `${n} parties de KahaNest ne fonctionnent pas normalement`,
    window: (when, names) => `${when}${NNBSP}: ${names.join(', ')}.`,
    from: (t) => `À partir du ${t}`,
    span: (a, b) => `Du ${a} au ${b}`,
    daysAgo: 'Il y a 90 jours',
    today: 'Aujourd’hui',
    noProblems: 'Aucun problème ces 90 derniers jours.',
    dayItem: (day, level, falseAlarm) =>
      `${day}${NNBSP}: ${level.toLowerCase()}${falseAlarm ? ', une fausse alerte en fin de compte' : ''}`,
    title: 'État du service KahaNest',
    description: 'Si KahaNest fonctionne normalement, et les maintenances prévues.',
    heading: 'État du service',
    checked: (t) =>
      `Dernière mise à jour le ${t}, heure de Nouvelle-Zélande. Nous vérifions toutes les 5 minutes et mettons cette page à jour dès que quelque chose change.`,
    planned: 'Maintenance prévue',
    parts: 'Chaque partie de KahaNest',
    hint: 'Ouvrez une partie pour voir ses 90 derniers jours.',
    last90: '90 derniers jours',
    safeTitle: 'Rester en sécurité',
    safe: [
      'Cette page ne vous demande jamais de vous connecter, ni un code ou un mot de passe. Si une page ou un message se présente comme notre page d’état et vous en demande un, ce n’est pas nous.',
      'Les connexions à vos propres banques sont indiquées dans l’app KahaNest.',
      'Les notes de notre équipe sur un incident sont rédigées en anglais.',
    ],
    feed: 'Flux Atom',
    otherName: 'Français',
    testMark: 'TEST',
    testNote: 'Le système de test. Rien ici ne concerne de vrais clients ni de l’argent réel.',
  },
}

function levelWord(r, w = WORDS.en) {
  return r.template === 'paused' ? w.levels.paused : w.levels[r.level]
}

/** The words under a row's name: fixed, in our words, never a cause, supplier or bank. */
export function rowWords(r, lang = 'en') {
  const w = WORDS[lang]
  const words = []
  switch (r.template) {
    case 'unsure':
      words.push(w.unsure)
      break
    case 'slow':
      words.push(w.slow)
      break
    case 'down':
      words.push(w.down)
      break
    case 'paused':
      words.push(w.paused)
      break
    case 'maintenance':
      words.push(r.endsAt ? w.maintenanceUntil(w.time(r.endsAt)) : w.maintenance)
      break
    default:
      words.push(w.nothing)
  }
  if (r.line) words.push(r.line)
  if (r.watching) words.push(w.watching)
  if (r.since && r.level !== 'ok') words.push(w.since(w.time(r.since)))
  return words
}

function summaryOf(state, rows, w) {
  if (state.unsure) {
    return {
      level: 'slow',
      title: w.cantCheck,
      text: state.status ? w.cantCheckSince(w.time(state.status.checkedAt)) : w.cantCheckEver,
    }
  }
  const worst = rows.reduce((x, r) => (RANK[r.level] > RANK[x.level] ? r : x), rows[0])
  if (worst.level === 'ok') {
    return { level: 'ok', title: w.allOk, text: null }
  }
  const notOk = rows.filter((r) => r.level !== 'ok').length
  return {
    level: worst.level,
    title: notOk === 1 ? w.oneRow(w.rows[worst.row], levelWord(worst, w)) : w.manyRows(notOk),
    text: null,
  }
}

function windowText(win, w = WORDS.en) {
  const when = win.endsAt
    ? w.span(
        w.time(win.startsAt),
        sameNzDay(win.startsAt, win.endsAt) ? w.clock(win.endsAt) : w.time(win.endsAt),
      )
    : w.from(w.time(win.startsAt))
  return w.window(
    when,
    win.rows.map((r) => w.rows[r]),
  )
}

const MARK = `<svg class="mark" viewBox="0 0 100 74" aria-hidden="true" focusable="false"><g class="arcs"><path d="M12 31A38 38 0 0 0 88 31"/><path d="M26 31A24 24 0 0 0 74 31"/></g><circle class="dot" cx="50" cy="11" r="11"/></svg>`

/** A paragraph of fixed words, or of a staff line, marked as English on another language's page. */
function para(text, w, staff = false) {
  const lang = staff && w.htmlLang !== 'en-NZ' ? ' lang="en-NZ"' : ''
  return `<p${lang}>${escapeHtml(text)}</p>`
}

function dayBars(row, history, days, w) {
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
      return `<li>${escapeHtml(w.dayItem(w.day(day), w.levels[h.level], h.falseAlarm))}</li>`
    })
  return `<div class="bars" aria-hidden="true">${cells}</div>
          <p class="bars-key" aria-hidden="true"><span>${escapeHtml(w.daysAgo)}</span><span>${escapeHtml(w.today)}</span></p>
          ${
            listed.length === 0
              ? `<p>${escapeHtml(w.noProblems)}</p>`
              : `<ul class="days">${listed.join('')}</ul>`
          }`
}

/** The links to the page in the other published languages, by their own names. */
function languageLinks(lang, published) {
  const others = published.filter((other) => other !== lang)
  if (others.length === 0) return ''
  return `\n  <nav class="languages" aria-label="Languages">${others
    .map(
      (other) =>
        `<a href="${pathTo(lang, other)}" hreflang="${WORDS[other].htmlLang}" lang="${WORDS[other].htmlLang}">${escapeHtml(WORDS[other].otherName)}</a>`,
    )
    .join(' ')}</nav>`
}

/** The relative address of the page in `to` from the page in `from`. */
export function pathTo(from, to) {
  const up = from === 'en' ? '' : '../'
  return `${up}${folderOf(to)}` || './'
}

/** The alternate-language links in the head, only where more than one language is published. */
function alternates(lang, published) {
  if (published.length < 2) return ''
  return published
    .map(
      (other) =>
        `\n<link rel="alternate" hreflang="${WORDS[other].htmlLang}" href="${pathTo(lang, other)}">`,
    )
    .join('')
}

/**
 * The whole page in a language (English by default). `published` names the languages written to
 * the site, so the page links only to pages that exist.
 */
export function renderPage(
  state,
  now,
  lang = 'en',
  published = PUBLISHED_LANGUAGES,
  env = 'production',
) {
  const w = WORDS[lang]
  const test = environmentOf(env) === 'test'
  const up = lang === 'en' ? '' : '../'
  const rows = shownRows(state)
  const summary = summaryOf(state, rows, w)
  const history = state.status?.history ?? []
  const planned = state.status?.planned ?? []
  const days = lastDays(now)
  const rowHtml = rows
    .map((r) => {
      const open = r.level === 'ok' ? '' : ' open'
      return `<li class="row level-${r.level}">
        <details${open}>
          <summary><span class="row-name">${escapeHtml(w.rows[r.row])}</span><span class="row-level"><span class="dot-level" aria-hidden="true"></span>${escapeHtml(levelWord(r, w))}</span></summary>
          <div class="row-body">
            ${rowWords(r, lang)
              .map((text) => para(text, w, text === r.line))
              .join('')}
            <h3>${escapeHtml(w.last90)}</h3>
            ${dayBars(r.row, history, days, w)}
          </div>
        </details>
      </li>`
    })
    .join('\n')
  const plannedHtml =
    planned.length === 0
      ? ''
      : `<section aria-labelledby="planned-title">
      <h2 id="planned-title">${escapeHtml(w.planned)}</h2>
      <ul class="planned">${planned
        .map((win) => `<li>${para(windowText(win, w), w)}${win.line ? para(win.line, w, true) : ''}</li>`)
        .join('')}</ul>
    </section>`
  return `<!doctype html>
<html lang="${w.htmlLang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="light dark">
<title>${escapeHtml(test ? `${w.testMark}: ${w.title}` : w.title)}</title>${test ? '\n<meta name="robots" content="noindex, nofollow">' : ''}
<meta name="description" content="${escapeHtml(w.description)}">
<link rel="icon" href="${up}favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${up}style.css">
<link rel="alternate" type="application/atom+xml" title="${escapeHtml(WORDS.en.title)}" href="${up}feed.xml">${alternates(lang, published)}
</head>
<body>
<header class="top">
  <a class="logo" href="https://kahanest.com/">${MARK}<span class="name">KahaNest</span></a>${test ? `<span class="env-mark">${escapeHtml(w.testMark)}</span>` : ''}${languageLinks(lang, published)}
</header>
<main>
  <h1>${escapeHtml(w.heading)}</h1>
  ${test ? `<p class="env-note">${escapeHtml(w.testNote)}</p>` : ''}
  <div class="summary level-${summary.level}" role="status">
    <p class="summary-title"><span class="dot-level" aria-hidden="true"></span>${escapeHtml(summary.title)}</p>
    ${summary.text ? `<p>${escapeHtml(summary.text)}</p>` : ''}
  </div>
  <p class="checked">${escapeHtml(w.checked(w.time(now.toISOString())))}</p>
  ${plannedHtml}
  <section aria-labelledby="parts-title">
    <h2 id="parts-title">${escapeHtml(w.parts)}</h2>
    <p class="hint">${escapeHtml(w.hint)}</p>
    <ul class="rows">
${rowHtml}
    </ul>
  </section>
  <section aria-labelledby="safe-title">
    <h2 id="safe-title">${escapeHtml(w.safeTitle)}</h2>
    ${w.safe.map((text) => `<p>${escapeHtml(text)}</p>`).join('\n    ')}
  </section>
</main>
<footer>
  <p><a href="${up}feed.xml">${escapeHtml(w.feed)}</a> · <a href="${up}status.json">JSON</a> · <a href="https://kahanest.com/">kahanest.com</a></p>
</footer>
</body>
</html>
`
}

/** The JSON copy, which the next run also reads back as its previous state. */
export function renderJson(state, now, env = 'production') {
  return `${JSON.stringify(
    {
      version: 1,
      environment: environmentOf(env),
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
export function renderAtom(state, now, siteUrl, env = 'production') {
  const test = environmentOf(env) === 'test'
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
  <title>${test ? 'TEST: ' : ''}KahaNest service status</title>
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
