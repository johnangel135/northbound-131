import { clock, relative, timetable, combine } from './arrivals.js'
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
const delayWindow = 20 * 60000
const metroSearch = 'https://tripplanner.kingcounty.gov/#/app/nextdepartures'
let directLink = false
let table,
  scheduled = [],
  stop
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

  scheduled = timetable(table, stop, Date.now() - delayWindow)
  render()
}
function render() {
  if (!table || !stop) return
  const now = Date.now()
  if (!scheduled.length || scheduled.at(-1).at <= now)
    scheduled = timetable(table, stop, now - delayWindow)
  const earlier = scheduled.findLast((b) => b.at <= now && b.at > now - delayWindow)
  const buses = combine(scheduled, [], now)
  const bus = buses.find((b) => !b.cancelled)
  const next = buses.filter((b) => b !== bus).slice(0, 3)
  const leave = bus?.at - (prefs.walk + prefs.extra) * 60000
  text('status', navigator.onLine ? 'Route 131 · Seattle time' : 'Offline · Saved schedule')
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
      : leave <= now
        ? 'Planned walk time has passed'
        : 'Plan to leave by ' + clock(leave)
  )
  text(
    'details',
    !bus ? 'See Metro for current service.' : prefs.walk + ' min walk + ' + prefs.extra + ' min extra'
  )
  let note = 'Buses can run early or late. Choose 131 Downtown Seattle on Metro for updates.'
  if (earlier)
    note = 'For the earlier ' + clock(earlier.at) + ' trip, check 131 Downtown Seattle on Metro.'
  if (!bus) note = 'No more trips in this timetable. Check Metro for current service.'
  if (!directLink) note = 'Enter stop ' + stop + ' on Metro and choose 131 Downtown Seattle.'
  if (!navigator.onLine)
    note = bus
      ? 'Offline. Times are from the saved timetable.'
      : 'Offline. No more trips in this timetable.'
  text('message', note)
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
function setUp() {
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
  el('refresh').hidden = true
  const visible = () => {
    if (!document.hidden) render()
  }
  document.addEventListener('visibilitychange', visible)
  window.addEventListener('offline', visible)
  window.addEventListener('online', visible)
  setInterval(visible, 10000)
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
