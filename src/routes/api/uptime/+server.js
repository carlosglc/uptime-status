import { json } from '@sveltejs/kit';
import { readFile } from 'node:fs/promises';

// If you mount /proc/uptime from the host into /host/proc/uptime,
// set HOST_UPTIME_PATH=/host/proc/uptime to report host uptime.
// Otherwise this reports the container's uptime.
const UPTIME_PATH = process.env.HOST_UPTIME_PATH || '/proc/uptime';

export async function GET() {
  try {
    const content = await readFile(UPTIME_PATH, 'utf8');
    const seconds = parseFloat(content.trim().split(/\s+/)[0]);
    return json({
      uptimeSeconds: seconds,
      source: UPTIME_PATH,
      ts: Date.now()
    });
  } catch (err) {
    return json({ error: String(err) }, { status: 500 });
  }
}
