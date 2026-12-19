// All machine inputs are UTC. Destination clocks derive from one instant.
// Use Gregorian calendar parts and a 00–23 clock regardless of browser locale.
const clocks = ['UTC', 'America/New_York', 'America/Los_Angeles', 'Asia/Tokyo'].map(
  (timeZone) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
      timeZoneName: 'short',
    }),
);
export const startUTC = ({ date, time }) => (time ? date + 'T' + time + ':00Z' : null);
export function times(event) {
  if (!event.time) return [];
  const stamp = new Date(startUTC(event));
  return clocks.map((clock, i) => {
    const t = Object.fromEntries(clock.formatToParts(stamp).map(({ type, value }) => [type, value]));
    const date = t.year + '-' + t.month + '-' + t.day;
    const zone = ['UTC', t.timeZoneName, t.timeZoneName, 'JST'][i];
    return {
      zone,
      date,
      weekday: t.weekday,
      time: t.hour + ':' + t.minute,
      delta: date === event.date ? 0 : date < event.date ? -1 : 1,
    };
  });
}
