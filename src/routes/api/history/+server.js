import { json } from '@sveltejs/kit';
import { exec } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { promisify } from 'node:util';

const execAsync = promisify(exec);
const JOURNAL_ROOT = process.env.JOURNAL_ROOT || '/var/log/journal';

async function findJournalDir() {
  const entries = await readdir(JOURNAL_ROOT);
  for (const e of entries) {
    if (/^[a-f0-9]{32}$/.test(e)) return `${JOURNAL_ROOT}/${e}`;
  }
  throw new Error(`No machine-id directory under ${JOURNAL_ROOT}`);
}

async function getBootSessions() {
  const journalDir = await findJournalDir();
  const { stdout } = await execAsync(
    `journalctl --directory=${journalDir} --utc --list-boots --no-pager`,
    { maxBuffer: 8 * 1024 * 1024 }
  );

  const re = /^(-?\d+)\s+([a-f0-9]{32})\s+\w+\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})\s+\S+\s+\w+\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})\s+\S+\s*$/;

  const sessions = [];
  for (const raw of stdout.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('IDX')) continue;
    const m = line.match(re);
    if (!m) continue;
    const idx = parseInt(m[1], 10);
    const first = new Date(`${m[3]}T${m[4]}Z`);
    const last  = new Date(`${m[5]}T${m[6]}Z`);
    if (isNaN(first.getTime()) || isNaN(last.getTime())) continue;
    const end = idx === 0 ? Date.now() : last.getTime();
    sessions.push({ idx, start: first.getTime(), end });
  }
  return sessions;
}

function classify(pct) {
  if (pct >= 99.95) return 'operational';
  if (pct >= 99) return 'degraded';
  if (pct >= 50) return 'partial-outage';
  return 'major-outage';
}

function computeDailyUptime(sessions, days = 90) {
  const now = Date.now();
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const earliestStart = sessions.length
    ? Math.min(...sessions.map((s) => s.start))
    : Infinity;

  const result = [];
  for (let i = days - 1; i >= 0; i--) {
    const dayStart = new Date(today);
    dayStart.setDate(today.getDate() - i);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayStart.getDate() + 1);

    const dayStartMs = dayStart.getTime();
    const dayEndMs = dayEnd.getTime();

    if (dayEndMs <= earliestStart) {
      result.push({
        date: dayStart.toISOString().slice(0, 10),
        pct: null, upSeconds: 0, status: 'no-data'
      });
      continue;
    }

    let upMs = 0;
    for (const s of sessions) {
      const a = Math.max(s.start, dayStartMs);
      const b = Math.min(s.end, dayEndMs);
      if (b > a) upMs += b - a;
    }

    const effectiveStart = Math.max(dayStartMs, earliestStart);
    const effectiveEnd = Math.min(dayEndMs, now);
    const effectiveDuration = Math.max(effectiveEnd - effectiveStart, 0);
    const pct = effectiveDuration > 0 ? (upMs / effectiveDuration) * 100 : 0;

    result.push({
      date: dayStart.toISOString().slice(0, 10),
      pct: Math.round(pct * 1000) / 1000,
      upSeconds: Math.round(upMs / 1000),
      status: classify(pct)
    });
  }
  return result;
}

export async function GET() {
  try {
    const sessions = await getBootSessions();
    const daily = computeDailyUptime(sessions, 90);

    const dataDays = daily.filter((d) => d.status !== 'no-data');
    const overallPct = dataDays.length
      ? dataDays.reduce((s, d) => s + d.pct, 0) / dataDays.length : 100;

    return json({
      days: daily,
      overallPct: Math.round(overallPct * 1000) / 1000,
      sessionsCount: sessions.length,
      earliestBoot: sessions.length
        ? new Date(Math.min(...sessions.map((s) => s.start))).toISOString() : null,
      rebootCount: sessions.length
    });
  } catch (err) {
    return json({ error: String(err) }, { status: 500 });
  }
}
