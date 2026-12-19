import { clock, serviceDate, serviceDayStart, scheduledForDate } from './arrivals.js?v=5'

const minute = 60000
const windowLength = 75 * minute
const checkMaxAge = minute

// Only the current visible tab can issue this single-use, estimate-based alert.
// No push registration, personal endpoint or background worker is involved.
export function matchDeparture(rows, watch, now, checkedAt) {
  if (!watch || watch.until <= now || !checkedAt || checkedAt > now || now - checkedAt >= checkMaxAge)
    return
  const walk = watch.walk * minute
  return rows.find(
    (b) =>
      b.eta && !b.cancelled && b.at - now > walk + 30000 && b.at - now <= walk + watch.extra * minute
  )
}

const stamp = (value) =>
  new Date(value)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d+Z$/, 'Z')
function escapeText(input) {
  return String(input)
    .replace(/\\/g, '\\\\')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/([,;])/g, '\\$1')
}
// RFC 5545 folds physical lines at 75 octets. Do not split a UTF-8 character.
function fold(line) {
  const encoder = new TextEncoder()
  let count = 0,
    out = ''
  for (const ch of line) {
    const bytes = encoder.encode(ch).length
    if (count + bytes > 75) {
      out += '\r\n '
      count = 1
    }
    out += ch
    count += bytes
  }
  return out
}

export function calendarFile({ stop, name, arrival, walk, extra }, now = Date.now()) {
  if (
    !/^\d{1,8}$/.test(stop) ||
    !Number.isSafeInteger(arrival) ||
    !Number.isInteger(walk) ||
    walk < 1 ||
    walk > 25 ||
    !Number.isInteger(extra) ||
    extra < 1 ||
    extra > 10 ||
    arrival - (walk + extra) * minute <= now
  )
    throw new RangeError('Choose a later trip.')
  const place = name + ' (Stop ' + stop + ')'
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Northbound 131//Seattle timetable//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:nb131-' + stop + '-' + stamp(arrival) + '@johnangel135.github.io',
    'DTSTAMP:' + stamp(now),
    'DTSTART:' + stamp(arrival),
    'DTEND:' + stamp(arrival + minute),
    'SUMMARY:131 to Downtown Seattle (scheduled)',
    'LOCATION:' + escapeText(place),
    'DESCRIPTION:' +
      escapeText(
        'Scheduled trip. Check the latest estimate before leaving. ' +
          walk +
          ' min walk + ' +
          extra +
          ' min extra.'
      ),
    'URL:https://johnangel135.github.io/northbound-131/#stop=' + stop,
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'TRIGGER:-PT' + (walk + extra) + 'M',
    'ACTION:DISPLAY',
    'DESCRIPTION:' + escapeText('Walk to ' + place + ' for the scheduled 131. Check for delays.'),
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n')
}

const dayLabel = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  weekday: 'short',
  month: 'short',
  day: 'numeric',
})
export function attachReminders({ board, save, redraw }) {
  const el = (id) => document.getElementById(id)
  const put = (id, value) => {
    if (el(id).textContent !== value) el(id).textContent = value
  }
  const dialog = el('alertSetup')
  const open = el('alertsOpen')
  const walk = el('alertWalk'),
    extra = el('alertExtra')
  const day = el('calendarDay'),
    trip = el('calendarTrip')
  const sound = el('sound')
  const modeButtons = [el('tabLive'), el('tabCalendar')]
  let current,
    notice,
    ctx,
    calendar = false,
    lastStop
  const Audio = window.AudioContext || window.webkitAudioContext
  if (!Audio) el('soundBox').hidden = true
  for (const [input, max] of [
    [walk, 25],
    [extra, 10],
  ]) {
    for (let i = 1; i <= max; i++) input.add(new Option(i + ' min', String(i)))
    input.onchange = updateTimes
  }
  const duration = () => (+walk.value + +extra.value) * minute
  function stopSound() {
    if (ctx) {
      ctx.close().catch(() => {})
      ctx = undefined
    }
  }
  function chime() {
    if (!ctx || ctx.state !== 'running') return
    for (const [i, hz] of [523.25, 659.25, 783.99].entries()) {
      const osc = ctx.createOscillator(),
        gain = ctx.createGain()
      const t = ctx.currentTime + i * 0.17
      osc.frequency.value = hz
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime(0.1, t + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.46)
    }
  }
  function selectMode(isCalendar) {
    calendar = isCalendar
    modeButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === Number(calendar))))
    el('liveForm').hidden = calendar
    el('calendarForm').hidden = !calendar
    updateTimes()
  }
  modeButtons[0].onclick = () => selectMode(false)
  modeButtons[1].onclick = () => selectMode(true)
  function updateTimes() {
    put('alertLead', 'Target · ' + duration() / minute + ' min before arrival')
    if (!calendar) return
    const before = day.value,
      previous = trip.value
    const now = Date.now()
    const { table, stop, updates, checkedAt } = board()
    const skipped = new Set(
      (now - checkedAt < 120000 ? updates : [])
        .filter((b) => b.cancelled)
        .map((b) => Math.floor(b.scheduled / minute))
    )
    const available = (iso) =>
      scheduledForDate(table, stop, iso).filter(
        (b) => b.at - duration() > now && !skipped.has(Math.floor(b.at / minute))
      )
    day.replaceChildren()
    const today = serviceDate(now)
    for (let i = 0; i < 14; i++) {
      const iso = new Date(Date.parse(today + 'T00:00:00Z') + i * 86400000).toISOString().slice(0, 10)
      if (available(iso).length)
        day.add(
          new Option(
            (i === 0 ? 'Today · ' : i === 1 ? 'Tomorrow · ' : '') +
              dayLabel.format(serviceDayStart(iso)),
            iso
          )
        )
    }
    if ([...day.options].some((o) => o.value === before)) day.value = before
    trip.replaceChildren()
    if (day.value) for (const b of available(day.value)) trip.add(new Option(clock(b.at), String(b.at)))
    if ([...trip.options].some((o) => o.value === previous)) trip.value = previous
    day.disabled = !day.value
    trip.disabled = !trip.value
    showAlarmTime()
  }
  function showAlarmTime() {
    el('download').disabled = !trip.value
    const target = +trip.value - duration()
    const stamp = trip.value
      ? (serviceDate(target) !== day.value ? dayLabel.format(target) + ' · ' : '') + clock(target)
      : ''
    put(
      'alarmTime',
      trip.value
        ? 'Reminder at ' + stamp + ' Seattle time'
        : 'No future trips available in the next 14 days.'
    )
  }
  day.onchange = updateTimes
  trip.onchange = showAlarmTime
  el('download').onclick = () => {
    const { stop, name, updates, checkedAt } = board()
    const arrival = +trip.value
    if (
      arrival - duration() <= Date.now() ||
      (Date.now() - checkedAt < 120000 &&
        updates.some(
          (b) => b.cancelled && Math.floor(b.scheduled / minute) === Math.floor(arrival / minute)
        ))
    ) {
      updateTimes()
      put('alarmTime', 'That trip is no longer available. Choose another time.')
      return
    }
    const content = calendarFile({ stop, name, arrival, walk: +walk.value, extra: +extra.value })
    const url = URL.createObjectURL(new Blob([content], { type: 'text/calendar;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'northbound-131-' + day.value + '-' + stop + '.ics'
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
    save(+walk.value, +extra.value)
    put('alarmTime', 'Open the .ics file in Calendar and confirm the alert time before saving.')
    redraw()
  }
  function stopWatching() {
    current = notice = undefined
    stopSound()
  }
  open.onclick = () => {
    if (current || notice) {
      stopWatching()
      redraw()
      return
    }
    const { prefs, stop, name } = board()
    walk.value = String(prefs.walk)
    extra.value = String(prefs.extra)
    put('alertStop', name + ' · ' + stop)
    day.replaceChildren()
    trip.replaceChildren()
    selectMode(!navigator.onLine)
    dialog.showModal()
  }
  el('startWatch').onclick = () => {
    stopWatching()
    const { stop } = board()
    current = { stop, walk: +walk.value, extra: +extra.value, until: Date.now() + windowLength }
    save(current.walk, current.extra)
    if (Audio && sound.checked) {
      try {
        ctx = new Audio()
        ctx
          .resume()
          .then(() => {
            if (current) chime()
          })
          .catch(() => stopSound())
      } catch {
        stopSound()
      }
    }
    dialog.close()
    redraw()
  }
  function render(rows, now) {
    const { stop, checkedAt, prefs, failed } = board()
    const previousNotice = notice
    if (lastStop && lastStop !== stop) {
      if (dialog.open) dialog.close()
      stopWatching()
    }
    lastStop = stop
    if (current && (current.walk !== prefs.walk || current.extra !== prefs.extra)) {
      current.walk = prefs.walk
      current.extra = prefs.extra
    }
    if (current && now >= current.until) {
      current = undefined
      notice = { message: 'Watch ended. No matching estimate arrived in 75 minutes.' }
    }
    if (current && !document.hidden && navigator.onLine && !failed) {
      const b = matchDeparture(rows, current, now, checkedAt)
      if (b) {
        notice = {
          at: b.at,
          scheduled: b.scheduled,
          expires: Math.min(now + 60000, b.at - current.walk * minute - 10000),
          message: 'Walk reminder · 131 estimated at ' + clock(b.at) + '. Check Metro before leaving.',
        }
        current = undefined
        chime()
      }
    }
    if (
      notice?.at &&
      (notice.expires <= now ||
        !navigator.onLine ||
        failed ||
        now - checkedAt >= checkMaxAge ||
        !rows.some(
          (b) => b.eta && !b.cancelled && b.at === notice.at && b.scheduled === notice.scheduled
        ))
    ) {
      notice = { message: 'Watch finished. Check the latest arrival before leaving.' }
    }
    const waiting =
      current && (failed || !navigator.onLine || !checkedAt || now - checkedAt >= checkMaxAge)
    put(
      'watchInfo',
      current
        ? (waiting ? 'Waiting for fresh estimates. ' : 'Watching until ' + clock(current.until) + '. ') +
            'Keep this page visible and your screen on.'
        : ''
    )
    el('watchInfo').hidden = !current
    el('watchResult').hidden = !notice
    put('watchResult', notice?.message || '')
    if (notice?.at && notice !== previousNotice && !document.querySelector('dialog[open]'))
      el('watchResult').scrollIntoView({ block: 'nearest' })
    put('alertButtonText', current ? 'Stop watching' : notice ? 'Dismiss' : 'Set a leave alert')
    open.classList.toggle('watching', !!current || !!notice)
    open.setAttribute('aria-haspopup', current || notice ? 'false' : 'dialog')
    el('startWatch').disabled = !navigator.onLine
    put('startWatch', navigator.onLine ? 'Watch for 75 minutes' : 'Connect to start watching')
  }
  return { render, watching: () => !!current }
}
