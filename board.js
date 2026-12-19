import { attachReminders } from './reminders.js?v=6'
import { clock, relative, timetable, readFeed, combine } from './arrivals.js?v=6'
const el = (id) => document.getElementById(id)
const prefsKey = 'northbound-131.v1'
const store = () => {
  try {
    return JSON.parse(localStorage.getItem(prefsKey)) || {}
  } catch {
    return {}
  }
}
const saved = store()
const prefs = { stop: saved.stop, walk: saved.walk, extra: saved.extra }
const valid = (v, max, fallback) => (Number.isInteger(v) && v >= 1 && v <= max ? v : fallback)
prefs.walk = valid(prefs.walk, 25, 6)
prefs.extra = valid(prefs.extra, 10, 2)
const keep = () => {
  try {
    localStorage.setItem(prefsKey, JSON.stringify(prefs))
  } catch {}
}
const stopNames = new Map()
const metroSearch = 'https://tripplanner.kingcounty.gov/#/app/nextdepartures'
let directLink = false
let table,
  scheduled = [],
  updates = [],
  fetchedAt = 0,
  busy = false,
  failed = false,
  request,
  stop
let lastRequest = 0
const backoffs = [45000, 90000, 180000]
let failures = 0,
  nextRequest = 0
const LIVE = true
let reminders
const delayWindow = 20 * 60000
const text = (id, value) => {
  if (el(id).textContent !== value) el(id).textContent = value
}
const node = (tag, txt, css) => {
  const n = document.createElement(tag)
  n.textContent = txt
  if (css) n.className = css
  return n
}
function picker() {
  el('search').value = ''
  showOptions()
  el('stops').showModal()
  el('search').focus()
  el('options').scrollTop = 0
}
function showOptions() {
  const search = el('search').value.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const list = el('options')
  list.replaceChildren()
  for (const [number, name] of stopNames) {
    if (!search.every((q) => (number + ' ' + name).toLowerCase().includes(q))) continue
    const button = node('button', name, 'option')
    button.setAttribute('aria-pressed', String(number === stop))
    button.appendChild(node('span', number))
    button.onclick = () => {
      el('stops').close()
      if (stop === number) return
      prefs.stop = number
      keep()
      select(number)
    }
    list.appendChild(button)
  }
  if (!list.childElementCount)
    list.appendChild(node('p', 'No matches. Try a street name or the number on the stop sign.'))
}
function select(number) {
  stop = number
  const id = table.departures?.[stop]
  directLink = Number.isSafeInteger(id) && id > 0
  el('departures').href = directLink ? metroSearch + '/stoproutes/' + id : metroSearch
  text('stopName', stopNames.get(stop))
  text('stopCode', 'Stop ' + stop + ' · Northbound')
  request?.abort()
  request = undefined
  updates = []
  lastRequest = fetchedAt = failures = nextRequest = 0
  busy = failed = false
  scheduled = timetable(table, stop, Date.now() - delayWindow)
  render()
  refresh()
}
function render() {
  if (!table || !stop) return
  const now = Date.now()
  const expired = !navigator.onLine || !fetchedAt || now < fetchedAt || now - fetchedAt >= 120000
  if (!scheduled.length || scheduled.at(-1).at <= now)
    scheduled = timetable(table, stop, now - delayWindow)
  const buses = combine(scheduled, expired ? [] : updates, now)
  const bus = buses.find((b) => !b.cancelled)
  const next = bus ? buses.slice(buses.indexOf(bus) + 1, buses.indexOf(bus) + 4) : []
  const leave = bus?.at - (prefs.walk + prefs.extra) * 60000
  el('refresh').disabled = busy || !navigator.onLine || now - lastRequest < 15000
  text(
    'status',
    busy
      ? 'Checking arrivals…'
      : !navigator.onLine
        ? 'Offline · Saved schedule'
        : failed || !LIVE
          ? 'Scheduled times only'
          : expired
            ? 'Checking service…'
            : 'Updated ' + clock(fetchedAt) + ' · Seattle'
  )
  text('label', bus?.eta ? 'Estimated arrival' : bus ? 'Next on the timetable' : 'No upcoming trips')
  text('indicator', bus?.eta ? 'Estimate' : bus ? 'Schedule' : 'Check Metro')
  el('indicator').classList.toggle('live', !!bus?.eta)
  if (bus) {
    const [h, ampm] = clock(bus.at).split(' ')
    if (el('next').dateTime !== new Date(bus.at).toISOString()) {
      el('next').dateTime = new Date(bus.at).toISOString()
      el('next').replaceChildren(document.createTextNode(h), node('span', ampm))
    }
  } else {
    el('next').removeAttribute('datetime')
    text('next', '—')
  }
  text('countdown', bus ? relative(bus.at, now) : '')
  text(
    'leave',
    !bus
      ? 'Check for a service change'
      : leave < now
        ? bus.eta && bus.at - now > prefs.walk * 60000 + 30000
          ? 'Less time to spare for this bus'
          : 'Planned walk time has passed'
        : 'Plan to leave by ' + clock(leave)
  )
  text(
    'details',
    !bus ? 'See Metro for current service.' : prefs.walk + ' min walk + ' + prefs.extra + ' min extra'
  )
  const cancelled = buses[0]?.cancelled
    ? 'Metro reports the ' + clock(buses[0].scheduled) + ' trip canceled or skipped. '
    : ''
  // A minute-precision prediction may drop off the board before the coach
  // reaches the stop. A later estimate does not prove the earlier bus passed.
  const previous = scheduled.findLast(
    (b) =>
      Math.floor(b.at / 60000) <= Math.floor(now / 60000) &&
      b.at > now - (bus?.eta ? 8 * 60000 : delayWindow)
  )
  const pending =
    previous &&
    (buses.some((b) => b.scheduled === previous.at) ||
      (!expired &&
        updates.some(
          (b) => b.cancelled && Math.floor(b.scheduled / 60000) === Math.floor(previous.at / 60000)
        )))
  let explanation = 'Choose 131 Downtown Seattle on Metro for updates.'
  if (bus?.eta) explanation = 'This estimate can change. Vehicle movement is unverified.'
  if (previous && !pending)
    explanation =
      'Check Metro for the ' +
      clock(previous.at) +
      ' trip. We can’t confirm whether it has passed this stop.'
  if (!bus) explanation = 'No more times in the timetable. Check Metro for current service.'
  if (!directLink) explanation = 'Enter stop ' + stop + ' on Metro and choose 131 Downtown Seattle.'
  if (failed || !navigator.onLine)
    explanation = bus
      ? 'Live estimates unavailable. Showing the saved timetable.'
      : 'No upcoming trips in the saved timetable.'
  text('message', cancelled + explanation)
  reminders?.render(buses, now)
  el('departures').hidden = !navigator.onLine
  el('later').hidden = !next.length
  el('arrivals').replaceChildren(
    ...next.map((b) => {
      const li = node('li', '', '')
      if (b.cancelled) li.className = 'cancel'
      li.append(
        node('strong', clock(b.at)),
        node('span', b.cancelled ? 'Canceled' : b.eta ? 'Estimate' : 'Scheduled', b.eta ? 'eta' : ''),
        node('span', b.cancelled ? '—' : relative(b.at, now))
      )
      return li
    })
  )
}
async function refresh() {
  const now = Date.now()
  if (!LIVE || !stop || busy || document.hidden || !navigator.onLine || now - lastRequest < 15000) return
  const req = (request = new AbortController())
  const timeout = setTimeout(() => req.abort(), 10000)
  lastRequest = now
  busy = true
  render()
  try {
    const url = new URL('https://api.transitous.org/api/v1/stoptimes')
    url.search = new URLSearchParams({
      stopId: 'us-wa-Metro-Transit_' + stop,
      n: '32',
      radius: '0',
      exactRadius: 'true',
      withScheduledSkippedStops: 'true',
    })
    const res = await fetch(url, { signal: req.signal, credentials: 'omit', cache: 'no-store' })
    if (!res.ok) throw Error('Schedule temporarily unavailable')
    const data = await res.json()
    const age = Number(res.headers.get('Age'))
    if (Number.isFinite(age) && age >= 60) throw Error('Estimate is too old')
    if (request !== req) return
    updates = readFeed(data, stop)
    fetchedAt = Date.now()
    failures = 0
    failed = false
  } catch {
    if (request !== req) return
    updates = []
    failed = true
    failures = Math.min(failures + 1, 2)
  } finally {
    clearTimeout(timeout)
    if (request === req) {
      busy = false
      nextRequest = Date.now() + (reminders?.watching() && !failures ? 30000 : backoffs[failures])
      render()
    }
  }
}
function setUp() {
  reminders = attachReminders({
    board: () => ({
      table,
      stop,
      name: stopNames.get(stop),
      prefs,
      updates,
      checkedAt: fetchedAt,
      failed,
    }),
    save: (walk, extra) => {
      prefs.walk = walk
      prefs.extra = extra
      keep()
    },
    redraw: () => {
      render()
      if (reminders.watching() && (!fetchedAt || Date.now() - fetchedAt > 30000)) refresh()
    },
  })
  el('alertsOpen').disabled = false
  el('search').oninput = showOptions
  el('picker').onclick = el('route').onclick = picker
  for (const button of document.querySelectorAll('[data-close]'))
    button.onclick = () => button.closest('dialog').close()
  for (const id of ['walkTime', 'extra']) {
    for (let n = 1; n <= (id === 'extra' ? 10 : 25); n++) el(id).add(new Option(n + ' min', String(n)))
    el(id).onchange = updateSummary
  }
  function updateSummary() {
    text(
      'summary',
      'Plan to leave ' + (+el('walkTime').value + +el('extra').value) + ' minutes before arrival.'
    )
  }
  el('preferences').onclick = () => {
    el('walkTime').value = String(prefs.walk)
    el('extra').value = String(prefs.extra)
    updateSummary()
    el('prefs').showModal()
  }
  el('save').onclick = () => {
    prefs.walk = +el('walkTime').value
    prefs.extra = +el('extra').value
    keep()
    el('prefs').close()
    render()
  }
  el('refresh').onclick = refresh
  el('refresh').hidden = !LIVE
  function suspend() {
    request?.abort()
    request = undefined
    busy = false
    updates = []
    fetchedAt = nextRequest = 0
    render()
  }
  function resume() {
    if (document.hidden) return
    render()
    if (Date.now() >= nextRequest) refresh()
  }
  document.addEventListener('visibilitychange', () => (document.hidden ? suspend() : resume()))
  window.addEventListener('pagehide', suspend)
  window.addEventListener('pageshow', resume)
  window.addEventListener('online', resume)
  window.addEventListener('offline', suspend)
  setInterval(resume, 5000)
}
async function start() {
  try {
    const response = await fetch('./times.json')
    if (!response.ok) throw Error()
    table = await response.json()
    table.stops.forEach(([id, name]) => stopNames.set(id, name))
    setUp()
    // The bookmark's fragment is local to the browser. A tab can receive
    // another bookmark without a document reload, including while offline.
    function openBookmark() {
      const fragment = new URLSearchParams(location.hash.slice(1))
      const code = fragment.get('stop')
      if (fragment.has('stop')) history.replaceState(null, '', location.pathname)
      if (!stopNames.has(code)) return
      if (el('stops').open) el('stops').close()
      prefs.stop = code
      keep()
      if (stop !== code) select(code)
    }
    window.addEventListener('hashchange', openBookmark)
    openBookmark()
    if (!stop) select(stopNames.has(prefs.stop) ? prefs.stop : table.stops[0][0])
  } catch {
    text('status', 'Timetable unavailable')
    text('indicator', 'Offline')
    text('message', 'Check your connection, then refresh to load the timetable.')
    el('refresh').onclick = () => location.reload()
    el('picker').disabled = el('preferences').disabled = el('route').disabled = true
  }
}
if ('serviceWorker' in navigator)
  navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {})
start()
