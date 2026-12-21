const STORAGE_KEY = 'toolstack_scheduled_meetings';
const REMINDER_STORAGE_KEY = 'toolstack_meeting_reminders_sent';

export function loadSentReminders() {
  try {
    const raw = localStorage.getItem(REMINDER_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function markReminderSent(meetingId, phase) {
  try {
    const current = loadSentReminders();
    current[`${meetingId}:${phase}`] = Date.now();
    localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(current));
  } catch {}
}

export function clearRemindersForMeeting(meetingId) {
  try {
    const current = loadSentReminders();
    delete current[`${meetingId}:soon`];
    delete current[`${meetingId}:live`];
    localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(current));
  } catch {}
}

export function playReminderChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    [587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.38);
    });

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1000);
  } catch {}
}

export async function showLocalNotification({ title, body, tag, code, onClick }) {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const options = {
    body,
    icon: '/logo192.png',
    badge: '/logo192.png',
    tag,
    requireInteraction: true,
    data: code ? { code } : undefined,
  };

  // Prefer direct `new Notification()` on desktop (routes through main browser app in macOS
  // System Settings rather than "Google Chrome Helper (Alerts)", which is often off by default).
  // Falls back to Service Worker `showNotification()` where `new Notification()` is disallowed
  // (e.g. Android Chrome).
  try {
    const notif = new Notification(title, options);
    notif.onclick = () => {
      window.focus();
      notif.close();
      if (onClick) onClick();
    };
    return true;
  } catch {}

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('/');
      if (reg && reg.active && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }
  } catch {}

  return false;
}

export function createReminderWorker(onTick, intervalMs = 5000) {
  if (typeof window === 'undefined') return () => {};

  if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined') {
    try {
      const workerCode = `setInterval(function(){ postMessage('tick'); }, ${intervalMs});`;
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      const worker = new Worker(url);
      worker.onmessage = () => onTick();
      return () => {
        worker.terminate();
        URL.revokeObjectURL(url);
      };
    } catch {}
  }

  const id = setInterval(onTick, intervalMs);
  return () => clearInterval(id);
}

export function generateMeetingCode() {
  return 'MEET-' + Math.floor(1000 + Math.random() * 9000);
}

export function loadScheduledMeetings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((m) => m && m.code && m.scheduledAt)
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  } catch {
    return [];
  }
}

export function saveScheduledMeetings(meetings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(meetings));
  } catch {}
}

export function createScheduledMeeting({ title, date, time, durationMinutes = 30, notes = '' }) {
  const existing = loadScheduledMeetings();
  const usedCodes = new Set(existing.map((m) => m.code));
  let code = generateMeetingCode();
  let attempts = 0;
  while (usedCodes.has(code) && attempts < 20) {
    code = generateMeetingCode();
    attempts += 1;
  }

  const startDate = new Date(`${date}T${time}`);
  const scheduledAt = Number.isNaN(startDate.getTime()) ? new Date().toISOString() : startDate.toISOString();

  const meeting = {
    id: `sched_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    code,
    title: (title || '').trim() || 'Scheduled Meeting',
    scheduledAt,
    durationMinutes: Number(durationMinutes) || 30,
    notes: (notes || '').trim(),
    createdAt: new Date().toISOString(),
  };

  const next = [...existing, meeting].sort(
    (a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
  );
  saveScheduledMeetings(next);
  return { meeting, meetings: next };
}

export function deleteScheduledMeeting(id) {
  const next = loadScheduledMeetings().filter((m) => m.id !== id);
  saveScheduledMeetings(next);
  clearRemindersForMeeting(id);
  return next;
}

export function updateScheduledMeeting(id, { title, date, time, durationMinutes = 30, notes = '' }) {
  const startDate = new Date(`${date}T${time}`);
  const scheduledAt = Number.isNaN(startDate.getTime()) ? new Date().toISOString() : startDate.toISOString();

  let updatedMeeting = null;
  const next = loadScheduledMeetings()
    .map((m) => {
      if (m.id !== id) return m;
      updatedMeeting = {
        ...m,
        title: (title || '').trim() || 'Scheduled Meeting',
        scheduledAt,
        durationMinutes: Number(durationMinutes) || 30,
        notes: (notes || '').trim(),
      };
      return updatedMeeting;
    })
    .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());

  saveScheduledMeetings(next);
  clearRemindersForMeeting(id);
  return { meeting: updatedMeeting, meetings: next };
}

export function getDateAndTimeInputs(isoString) {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return getDefaultScheduleSlot();
  const pad = (n) => String(n).padStart(2, '0');
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

export function buildMeetingInviteUrl(meetingOrCode) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  if (typeof meetingOrCode === 'string') {
    return `${origin}/?room=${encodeURIComponent(meetingOrCode)}`;
  }
  const params = new URLSearchParams({ room: meetingOrCode.code });
  if (meetingOrCode.title) params.set('title', meetingOrCode.title);
  if (meetingOrCode.scheduledAt) params.set('at', meetingOrCode.scheduledAt);
  return `${origin}/?${params.toString()}`;
}

export function formatMeetingDateTime(isoString) {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatCountdown(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function getDefaultScheduleSlot() {
  const now = new Date();
  now.setSeconds(0, 0);
  const remainder = now.getMinutes() % 30;
  now.setMinutes(now.getMinutes() + (remainder === 0 ? 30 : 30 - remainder));

  const pad = (n) => String(n).padStart(2, '0');
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return { date, time };
}

export function getMeetingTimingStatus(isoString, durationMinutes = 30) {
  const startMs = new Date(isoString).getTime();
  if (Number.isNaN(startMs)) return 'upcoming';
  const nowMs = Date.now();
  const endMs = startMs + durationMinutes * 60 * 1000;
  if (nowMs >= startMs && nowMs <= endMs) return 'live';
  if (startMs > nowMs && startMs - nowMs <= 15 * 60 * 1000) return 'soon';
  if (nowMs > endMs) return 'past';
  return 'upcoming';
}

function toCompactUtc(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function escapeIcsText(value = '') {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function buildGoogleCalendarUrl(meeting) {
  const start = new Date(meeting.scheduledAt);
  const end = new Date(start.getTime() + (meeting.durationMinutes || 30) * 60 * 1000);
  const inviteUrl = buildMeetingInviteUrl(meeting);
  const detailsParts = [
    meeting.notes ? `${meeting.notes}\n` : '',
    `Join Toolstack Meeting: ${inviteUrl}`,
    `Meeting Code: ${meeting.code}`,
  ].filter(Boolean);

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: meeting.title,
    dates: `${toCompactUtc(start)}/${toCompactUtc(end)}`,
    details: detailsParts.join('\n'),
    location: inviteUrl,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function downloadMeetingIcs(meeting) {
  const start = new Date(meeting.scheduledAt);
  const end = new Date(start.getTime() + (meeting.durationMinutes || 30) * 60 * 1000);
  const inviteUrl = buildMeetingInviteUrl(meeting);
  const description = [
    meeting.notes || '',
    `Join Toolstack Meeting: ${inviteUrl}`,
    `Meeting Code: ${meeting.code}`,
  ]
    .filter(Boolean)
    .join('\n');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Toolstack Meetings//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${meeting.code}-${meeting.id}@toolstack-meetings`,
    `DTSTAMP:${toCompactUtc(new Date())}`,
    `DTSTART:${toCompactUtc(start)}`,
    `DTEND:${toCompactUtc(end)}`,
    `SUMMARY:${escapeIcsText(meeting.title)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    `LOCATION:${escapeIcsText(inviteUrl)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${meeting.code.toLowerCase()}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildInviteSummary(meeting) {
  const inviteUrl = buildMeetingInviteUrl(meeting);
  return [
    `Meeting: ${meeting.title}`,
    `When: ${formatMeetingDateTime(meeting.scheduledAt)} (${meeting.durationMinutes} min)`,
    `Code: ${meeting.code}`,
    `Join Link: ${inviteUrl}`,
    meeting.notes ? `Notes: ${meeting.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
