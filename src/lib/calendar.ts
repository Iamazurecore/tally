import { addDays, parts } from './dates';
import { interval } from './bills';
import { leadDays } from './notify';
import { money } from './money';
import type { Bill, Settings } from './types';

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');

/** iCalendar lines are limited to 75 bytes; longer ones continue after a leading space. */
function fold(line: string) {
  const enc = new TextEncoder();
  let out = '';
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > 74) {
      out += '\r\n ';
      size = 1;
    }
    out += ch;
    size += n;
  }
  return out;
}

export function recurrence(b: Bill) {
  const { every, unit } = interval(b);
  const freq = { day: 'DAILY', week: 'WEEKLY', month: 'MONTHLY', year: 'YEARLY' }[unit];
  let rule = `FREQ=${freq};INTERVAL=${every}`;
  // "The 31st" must fall back to the last day of shorter months instead of skipping them.
  if (b.anchorDay > 28 && (unit === 'month' || unit === 'year')) {
    const days = Array.from({ length: b.anchorDay - 27 }, (_, i) => 28 + i).join(',');
    rule += `${unit === 'year' ? `;BYMONTH=${parts(b.nextDue)[1]}` : ''};BYMONTHDAY=${days};BYSETPOS=-1`;
  }
  return rule;
}

/** Calendar events with alarms: the one reminder that works with the app closed on every phone. */
export function billsToICS(bills: Bill[], settings: Settings, stamp = new Date()): string {
  const n = settings.notifications;
  const [h, m] = n.time.split(':').map(Number);
  const dt = (d: string) => d.replaceAll('-', '');
  const alarm = (daysBefore: number) => {
    const offset = h * 60 + m - daysBefore * 1440;
    const abs = Math.abs(offset);
    return ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Bill reminder',
      `TRIGGER:${offset < 0 ? '-' : ''}P${Math.floor(abs / 1440)}DT${Math.floor((abs % 1440) / 60)}H${abs % 60}M`, 'END:VALARM'];
  };
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tally//Bills//EN', 'CALSCALE:GREGORIAN'];
  for (const b of bills) {
    const lead = leadDays(b, n);
    lines.push('BEGIN:VEVENT', `UID:${b.id}@tally.local`,
      `DTSTAMP:${stamp.toISOString().replace(/[-:]|\.\d{3}/g, '')}`,
      `DTSTART;VALUE=DATE:${dt(b.nextDue)}`, `DTEND;VALUE=DATE:${dt(addDays(b.nextDue, 1))}`,
      `RRULE:${recurrence(b)}`, `SUMMARY:${esc(`${b.name} · ${money(b.amount, settings.currency)}`)}`, 'TRANSP:TRANSPARENT');
    if (b.notes) lines.push(`DESCRIPTION:${esc(b.notes)}`);
    if (lead !== null) lines.push(...(lead > 0 ? alarm(lead) : []), ...alarm(0));
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
