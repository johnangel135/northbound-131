// Display clocks and service days always use the schedule's local time zone.
const zone = 'America/Los_Angeles'
const parts = new Intl.DateTimeFormat('en-CA', {
  timeZone: zone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hourCycle: 'h23',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})
const timeFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: zone,
  hour: 'numeric',
  minute: '2-digit',
})
const shortDay = new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short' })
export function serviceDate(at) {
  return new Date(day(at) * dayLength).toISOString().slice(0, 10)
}
export function serviceDayStart(iso) {
  return toLocal(Date.parse(iso + 'T00:00:00Z'))
}
export function scheduledForDate(data, stop, iso) {
  const start = serviceDayStart(iso)
  return timetable(data, stop, start - 1000).filter((b) => serviceDate(b.at) === iso)
}
export const clock = (ms) => timeFormat.format(ms).replace(/\s+/g, ' ')
function wallTime(ms) {
  const obj = Object.fromEntries(parts.formatToParts(ms).map(({ type, value }) => [type, value]))
  return Date.UTC(+obj.year, +obj.month - 1, +obj.day, +obj.hour, +obj.minute, +obj.second)
}
function toLocal(naive) {
  let t = naive + 8 * 3600000
  for (let i = 0; i < 3; i++) {
    const delta = naive - wallTime(t)
    if (!delta) break
    t += delta
  }
  return t
}
const dayLength = 86400000
function day(ms) {
  return Math.floor(wallTime(ms) / dayLength)
}
export function relative(at, now) {
  const days = day(at) - day(now)
  if (days === 1) return 'Tomorrow'
  if (days > 1) return shortDay.format(at)
  const left = Math.round((at - now) / 60000)
  if (left <= 1) return '< 2 min'
  if (left < 60) return 'in ' + left + ' min'
  return 'in ' + Math.floor(left / 60) + 'h' + (left % 60 ? ' ' + (left % 60) + 'm' : '')
}
export function timetable(data, stop, now) {
  const today = day(now) * dayLength
  const list = []
  for (let delta = -1; delta <= 4; delta++) {
    const start = today + delta * dayLength
    const key = new Date(start).toISOString().slice(0, 10)
    for (const id of data.dates[key] || []) {
      for (const sec of data.services[id]?.[stop] || []) {
        const at = toLocal(start + sec * 1000)
        if (at > now) list.push({ at, scheduled: at, eta: false, cancelled: false })
      }
    }
    if (delta >= 1 && list.length >= 5) break
  }
  return list.sort((a, b) => a.at - b.at)
}
export function readFeed(feed, stop) {
  if (!Array.isArray(feed?.stopTimes)) throw new Error('Invalid arrivals')
  const rows = []
  const seen = new Set()
  for (const trip of feed.stopTimes) {
    const p = trip.place
    if (
      !p ||
      trip.routeId !== 'us-wa-Metro-Transit_100030' ||
      String(trip.directionId) !== '1' ||
      p.stopId !== 'us-wa-Metro-Transit_' + stop ||
      String(p.stopCode) !== stop ||
      !trip.tripId ||
      seen.has(trip.tripId)
    )
      continue
    const cancelled = !!(
      trip.cancelled ||
      trip.tripCancelled ||
      p.cancelled ||
      p.pickupType === 'NOT_ALLOWED'
    )
    const scheduled = Date.parse(p.scheduledDeparture || p.scheduledArrival)
    const when = Date.parse(p.departure || p.arrival)
    if (!Number.isFinite(scheduled)) continue
    const eta =
      trip.realTime === true &&
      !cancelled &&
      Number.isFinite(when) &&
      ['PREDICTED', 'PROPAGATED', 'OBSERVED'].includes(
        p.departureTimestampReason || p.arrivalTimestampReason
      )
    rows.push({ scheduled, eta, cancelled, at: eta ? when : scheduled })
    seen.add(trip.tripId)
  }
  return rows
}
export function combine(planned, updates, now) {
  const byTime = new Map(planned.map((b) => [Math.floor(b.scheduled / 60000), b]))
  // Metro GTFS has seconds, while public predictions can be minute-precision.
  for (const b of updates) {
    const slot = Math.floor(b.scheduled / 60000)
    const scheduled = byTime.get(slot)?.scheduled ?? b.scheduled
    byTime.set(slot, { ...b, scheduled, at: b.eta ? b.at : scheduled })
  }
  return [...byTime.values()].filter((b) => b.at > now).sort((a, b) => a.at - b.at)
}
