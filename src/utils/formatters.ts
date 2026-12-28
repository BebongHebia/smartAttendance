import { SubscriptionComputedStatus } from '../types/schema';

export function getNextId(items: { id: number }[]): number {
  if (items.length === 0) return 1;
  return Math.max(...items.map((i) => i.id)) + 1;
}

export function generateCode(prefix: string, nextNum: number, pad = 3): string {
  return `${prefix}-${String(nextNum).padStart(pad, '0')}`;
}

export function simpleHash(input: string): string {
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 33) ^ input.charCodeAt(i);
  }
  return `sa_${(hash >>> 0).toString(16)}`;
}

export function formatDateShort(dateStr: string): string {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDateCompact(dateStr: string): string {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(baseDateStr: string, days: number): string {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dt = y && m && d ? new Date(y, m - 1, d) : new Date();
  dt.setDate(dt.getDate() + days);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, '0');
  const nd = String(dt.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function daysBetweenISO(fromStr: string, toStr: string): number {
  const [y1, m1, d1] = fromStr.split('-').map(Number);
  const [y2, m2, d2] = toStr.split('-').map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return 0;
  const dt1 = new Date(y1, m1 - 1, d1).getTime();
  const dt2 = new Date(y2, m2 - 1, d2).getTime();
  return Math.round((dt2 - dt1) / (1000 * 60 * 60 * 24));
}

export function getSubscriptionStatus(
  dateAcquired: string,
  dateExpired: string,
  refDate = getTodayISO()
): { status: SubscriptionComputedStatus; daysRemaining: number } {
  if (!dateAcquired || !dateExpired) {
    return { status: 'Expired', daysRemaining: 0 };
  }
  if (refDate < dateAcquired) {
    return { status: 'Scheduled', daysRemaining: daysBetweenISO(refDate, dateExpired) };
  }
  const daysRemaining = daysBetweenISO(refDate, dateExpired);
  if (daysRemaining < 0) {
    return { status: 'Expired', daysRemaining };
  }
  if (daysRemaining <= 14) {
    return { status: 'Expiring Soon', daysRemaining };
  }
  return { status: 'Active', daysRemaining };
}

export function getCurrentTimeFormatted(): string {
  return new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function getRecentWeekdaysISO(count: number): string[] {
  const dates: string[] = [];
  const cursor = new Date();
  while (dates.length < count) {
    const day = cursor.getDay();
    if (day !== 0 && day !== 6) {
      const y = cursor.getFullYear();
      const m = String(cursor.getMonth() + 1).padStart(2, '0');
      const d = String(cursor.getDate()).padStart(2, '0');
      dates.push(`${y}-${m}-${d}`);
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  return dates.reverse();
}

export function calculateAttendanceRate(
  presentCount: number,
  lateCount: number,
  totalCount: number
): number {
  if (totalCount === 0) return 0;
  return Math.round(((presentCount + lateCount) / totalCount) * 1000) / 10;
}

export function exportToCSV(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | undefined | null)[][]
): void {
  const escapeCell = (value: string | number | boolean | undefined | null): string => {
    const str = value === null || value === undefined ? '' : String(value);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const csv = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const SCHEDULE_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const DAY_ABBR: Record<string, string> = {
  Mon: 'M',
  Tue: 'T',
  Wed: 'W',
  Thu: 'Th',
  Fri: 'F',
  Sat: 'S',
};

export interface ParsedSchedule {
  days: string[];
  timeRange: string;
  startHour: number;
  startMinutes: number;
  endMinutes: number;
}

function parseTimeToMinutes(time12: string): number | null {
  const match = time12.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!match) return null;
  let h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const period = match[3].toUpperCase();
  if (period === 'PM' && h < 12) h += 12;
  if (period === 'AM' && h === 12) h = 0;
  return h * 60 + m;
}

export function minutesToTime24(mins: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(mins)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function time24ToMinutes(time24: string): number {
  const [hStr, mStr] = (time24 || '08:00').split(':');
  return (parseInt(hStr, 10) || 0) * 60 + (parseInt(mStr, 10) || 0);
}

export function formatScheduleString(days: string[], startTime24: string, endTime24: string): string {
  const ordered = SCHEDULE_WEEKDAYS.filter((d) => days.includes(d));
  const dayStr = ordered.map((d) => DAY_ABBR[d]).join('');
  const range = `${fromTime24(startTime24)} - ${fromTime24(endTime24)}`;
  return dayStr ? `${dayStr} ${range}` : range;
}

export function parseSchedule(schedule: string): ParsedSchedule {
  const days: string[] = [];
  const trimmed = schedule.trim();
  const spaceIdx = trimmed.indexOf(' ');
  const dayPart = spaceIdx > -1 ? trimmed.slice(0, spaceIdx) : trimmed;
  const timeRange = spaceIdx > -1 ? trimmed.slice(spaceIdx + 1).trim() : '';

  if (/TTh|Th/i.test(dayPart)) {
    if (dayPart.includes('Th')) days.push('Thu');
    const withoutTh = dayPart.replace(/Th/g, '');
    if (withoutTh.includes('M')) days.push('Mon');
    if (withoutTh.includes('T')) days.push('Tue');
    if (withoutTh.includes('W')) days.push('Wed');
    if (withoutTh.includes('F')) days.push('Fri');
    if (withoutTh.includes('S')) days.push('Sat');
  } else {
    if (dayPart.includes('M')) days.push('Mon');
    if (dayPart.includes('T')) days.push('Tue');
    if (dayPart.includes('W')) days.push('Wed');
    if (dayPart.includes('F')) days.push('Fri');
    if (dayPart.includes('S')) days.push('Sat');
  }

  const timeMatches = timeRange.match(/(\d{1,2}:\d{2}\s*(?:AM|PM))/gi) ?? [];
  const startMinutes = timeMatches[0] ? parseTimeToMinutes(timeMatches[0]) ?? 480 : 480;
  const endMinutes = timeMatches[1]
    ? parseTimeToMinutes(timeMatches[1]) ?? startMinutes + 60
    : startMinutes + 60;

  return {
    days,
    timeRange,
    startHour: startMinutes / 60,
    startMinutes,
    endMinutes: endMinutes > startMinutes ? endMinutes : startMinutes + 60,
  };
}

export function schedulesOverlap(a: ParsedSchedule, b: ParsedSchedule): string[] {
  const sharedDays = a.days.filter((d) => b.days.includes(d));
  if (sharedDays.length === 0) return [];
  const overlapsTime = a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes;
  return overlapsTime ? sharedDays : [];
}

export function suggestFreeTimeSlots(
  days: string[],
  durationMinutes: number,
  blockingSchedules: ParsedSchedule[],
  maxSuggestions = 3
): { startTime24: string; endTime24: string; schedule: string }[] {
  if (days.length === 0 || durationMinutes <= 0) return [];
  const results: { startTime24: string; endTime24: string; schedule: string }[] = [];
  const dayStart = 7 * 60 + 30; // 7:30 AM
  const dayEnd = 17 * 60; // 5:00 PM

  for (let start = dayStart; start + durationMinutes <= dayEnd; start += 30) {
    const end = start + durationMinutes;
    const candidate: ParsedSchedule = {
      days,
      timeRange: '',
      startHour: start / 60,
      startMinutes: start,
      endMinutes: end,
    };
    const hasConflict = blockingSchedules.some(
      (existing) => schedulesOverlap(candidate, existing).length > 0
    );
    if (!hasConflict) {
      const startTime24 = minutesToTime24(start);
      const endTime24 = minutesToTime24(end);
      results.push({
        startTime24,
        endTime24,
        schedule: formatScheduleString(days, startTime24, endTime24),
      });
      if (results.length >= maxSuggestions) break;
    }
  }
  return results;
}

export function toTime24(time12: string): string {
  const mins = parseTimeToMinutes(time12);
  if (mins === null) return '08:00';
  return minutesToTime24(mins);
}

export function fromTime24(time24: string): string {
  if (!time24) return '08:00 AM';
  const [hStr, mStr] = time24.split(':');
  let h = parseInt(hStr, 10);
  const period = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  if (h === 0) h = 12;
  return `${String(h).padStart(2, '0')}:${mStr || '00'} ${period}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return 'AD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
