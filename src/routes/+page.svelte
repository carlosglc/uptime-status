<script>
  import { onMount, onDestroy } from 'svelte';

  let uptimeSeconds = 0;
  let bootDate = null;
  let uptimeError = null;
  let history = null;
  let historyError = null;
  let uptimeInterval;
  let historyInterval;

  // "Components" — all reflect server uptime. Multiple just to match
  // the corporate look. Edit this list to suit.
  const services = [
    'Hardware',
    'Operating System',
    'Network',
    'Storage',
    'Background Services',
    'SSH Daemon'
  ];

  async function fetchUptime() {
    try {
      const res = await fetch('/api/uptime');
      const data = await res.json();
      if (data.error) { uptimeError = data.error; return; }
      uptimeSeconds = data.uptimeSeconds;
      bootDate = new Date(Date.now() - uptimeSeconds * 1000);
      uptimeError = null;
    } catch (e) {
      uptimeError = String(e);
    }
  }

  async function fetchHistory() {
    try {
      const res = await fetch('/api/history');
      const data = await res.json();
      if (data.error) { historyError = data.error; return; }
      history = data;
      historyError = null;
    } catch (e) {
      historyError = String(e);
    }
  }

  onMount(() => {
    fetchUptime();
    fetchHistory();
    uptimeInterval = setInterval(fetchUptime, 1000);
    historyInterval = setInterval(fetchHistory, 60_000);
  });

  onDestroy(() => {
    if (uptimeInterval) clearInterval(uptimeInterval);
    if (historyInterval) clearInterval(historyInterval);
  });

  function formatUptime(secs) {
    if (!secs || secs < 0) return '—';
    const days = Math.floor(secs / 86400);
    const hours = Math.floor((secs % 86400) / 3600);
    const minutes = Math.floor((secs % 3600) / 60);
    const seconds = Math.floor(secs % 60);
    const parts = [];
    if (days) parts.push(`${days}d`);
    if (hours || days) parts.push(`${hours}h`);
    if (minutes || hours || days) parts.push(`${minutes}m`);
    parts.push(`${seconds}s`);
    return parts.join(' ');
  }

  function formatDateLong(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('en-US', {
      weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
    });
  }

  function formatDateShort(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric'
    });
  }

  function tooltipFor(day) {
    if (day.status === 'no-data') {
      return `${formatDateLong(day.date)}\nNo data exists for this day.`;
    }
    const uptimeHrs = (day.upSeconds / 3600).toFixed(1);
    return `${formatDateLong(day.date)}\n${day.pct.toFixed(2)}% uptime (${uptimeHrs}h up)`;
  }

  $: pastIncidents = (() => {
    if (!history) return [];
    const last15 = history.days.slice(-15).reverse();
    return last15.map((d, idx) => {
      let line = 'No incidents reported.';
      if (d.status === 'no-data') {
        line = 'No data available.';
      } else if (d.status !== 'operational') {
        const downSec = Math.max(0, 86400 - d.upSeconds);
        const downMin = Math.round(downSec / 60);
        const h = Math.floor(downMin / 60);
        const m = downMin % 60;
        const dur = h ? `${h}h ${m}m` : `${m}m`;
        line = `Downtime detected: server unreachable for approximately ${dur}.`;
      }
      if (idx === 0 && d.status === 'operational') line = 'No incidents reported today.';
      return { date: d.date, line, status: d.status };
    });
  })();

  $: overallStatus = uptimeError ? 'Reading Uptime Failed' : 'All Systems Operational';
</script>

<svelte:head>
  <title>Server Status</title>
</svelte:head>

<main>
  <header class="topbar">
    <div class="container topbar-inner">
      <div class="logo">
        <span class="logo-text">SERVER</span>
        <span class="logo-sub">Status</span>
      </div>
      <a class="subscribe" href="#">
        <span class="bell">🔔</span> Subscribe to Updates
      </a>
    </div>
  </header>

  <div class="container">
    <div class="status-banner" class:degraded={!!uptimeError}>
      <span class="status-icon" aria-hidden="true">{uptimeError ? '!' : '✓'}</span>
      <span class="status-text">{overallStatus}</span>
    </div>

    <p class="uptime-info">
      {#if uptimeError}
        <span class="err">{uptimeError}</span>
      {:else}
        Uptime over the past <strong>90</strong> days.
        Server has been up for <strong>{formatUptime(uptimeSeconds)}</strong>{bootDate ? `, since ${bootDate.toLocaleString()}` : ''}.
      {/if}
    </p>

    <section class="services">
      {#each services as service}
        <div class="service">
          <div class="service-header">
            <span class="service-name">{service}</span>
            <span class="service-status">Operational</span>
          </div>
          <div class="uptime-bar" aria-label="90 day uptime">
            {#if history && history.days}
              {#each history.days as day}
                <div class="bar-segment {day.status}" title={tooltipFor(day)}></div>
              {/each}
            {:else}
              {#each Array(90) as _}
                <div class="bar-segment loading"></div>
              {/each}
            {/if}
          </div>
          <div class="uptime-labels">
            <span>90 days ago</span>
            <span class="uptime-pct">
              {#if history}{history.overallPct.toFixed(1)} % uptime{:else}— % uptime{/if}
            </span>
            <span>Today</span>
          </div>
        </div>
      {/each}
    </section>

    <div class="legend">
      <span><i class="dot operational"></i> Operational</span>
      <span><i class="dot degraded"></i> Degraded Performance</span>
      <span><i class="dot partial-outage"></i> Partial Outage</span>
      <span><i class="dot major-outage"></i> Major Outage</span>
      <span><i class="dot no-data"></i> No data</span>
    </div>

    <h2 class="incidents-title">Past Incidents</h2>
    <section class="incidents">
      {#if historyError}
        <p class="err">Could not load history: {historyError}</p>
      {:else if !history}
        <p class="muted">Loading…</p>
      {:else}
        {#each pastIncidents as inc}
          <div class="incident-day">
            <h3>{formatDateShort(inc.date)}</h3>
            <p class:bad={inc.status !== 'operational' && inc.status !== 'no-data'}>
              {inc.line}
            </p>
          </div>
        {/each}
      {/if}
    </section>

    <footer class="foot">
      <a href="#">← Incident History</a>
      <span class="powered">
        Powered by <strong>your EliteDesk</strong>
      </span>
    </footer>
  </div>
</main>

<style>
  :global(body) {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Helvetica, Arial, sans-serif;
    background: #ffffff;
    color: #3c3c3c;
    -webkit-font-smoothing: antialiased;
  }
  :global(a) { color: #757575; text-decoration: none; }
  :global(a:hover) { text-decoration: underline; }

  .container {
    max-width: 980px;
    margin: 0 auto;
    padding: 0 20px;
  }

  .topbar { border-bottom: 1px solid #e8e8e8; background: #fff; }
  .topbar-inner {
    padding: 16px 20px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .logo { display: flex; align-items: baseline; gap: 8px; }
  .logo-text {
    font-weight: 700;
    font-size: 18px;
    color: #272727;
    letter-spacing: 0.04em;
  }
  .logo-sub { font-size: 14px; color: #757575; font-weight: 400; }
  .subscribe {
    color: #5c5c5c;
    font-size: 13px;
    border: 1px solid #e8e8e8;
    padding: 8px 14px;
    border-radius: 4px;
    background: #fff;
  }
  .subscribe:hover { text-decoration: none; background: #fafafa; }
  .bell { margin-right: 4px; }

  .status-banner {
    background: #339966;
    color: #fff;
    padding: 22px 28px;
    margin-top: 36px;
    border-radius: 4px;
    font-size: 22px;
    font-weight: 500;
    display: flex;
    align-items: center;
    gap: 14px;
    box-shadow: 0 1px 0 rgba(0,0,0,0.04);
  }
  .status-banner.degraded { background: #d4623a; }
  .status-icon {
    background: #fff;
    color: #339966;
    border-radius: 50%;
    width: 28px; height: 28px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    font-size: 16px;
  }
  .status-banner.degraded .status-icon { color: #d4623a; }

  .uptime-info {
    color: #757575;
    font-size: 13px;
    margin: 14px 0 32px;
  }
  .uptime-info strong { color: #3c3c3c; font-weight: 600; }
  .err { color: #b0432a; }

  .services { border-top: 1px solid #e8e8e8; }
  .service {
    padding: 22px 0 18px;
    border-bottom: 1px solid #e8e8e8;
  }
  .service-header {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-bottom: 10px;
  }
  .service-name { font-size: 15px; color: #3c3c3c; }
  .service-status { color: #339966; font-size: 14px; }

  .uptime-bar {
    display: flex;
    gap: 2px;
    height: 34px;
    margin-bottom: 6px;
  }
  .bar-segment {
    flex: 1;
    min-width: 2px;
    border-radius: 1px;
    transition: transform 80ms ease;
    cursor: default;
  }
  .bar-segment:hover { transform: scaleY(1.1); }
  .bar-segment.operational    { background: #339966; }
  .bar-segment.degraded       { background: #f4b740; }
  .bar-segment.partial-outage { background: #f08c2e; }
  .bar-segment.major-outage   { background: #e94b3c; }
  .bar-segment.no-data        { background: #e8e8e8; }
  .bar-segment.loading        { background: #ededed; }

  .uptime-labels {
    display: flex;
    justify-content: space-between;
    font-size: 12px;
    color: #999;
  }
  .uptime-pct { color: #757575; }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 18px;
    margin-top: 22px;
    padding-top: 16px;
    font-size: 12px;
    color: #757575;
  }
  .legend .dot {
    display: inline-block;
    width: 10px; height: 10px;
    border-radius: 2px;
    margin-right: 6px;
    vertical-align: middle;
  }
  .legend .operational    { background: #339966; }
  .legend .degraded       { background: #f4b740; }
  .legend .partial-outage { background: #f08c2e; }
  .legend .major-outage   { background: #e94b3c; }
  .legend .no-data        { background: #e8e8e8; }

  .incidents-title {
    margin: 56px 0 14px;
    font-size: 22px;
    font-weight: 500;
    color: #3c3c3c;
    border-bottom: 1px solid #e8e8e8;
    padding-bottom: 14px;
  }
  .incident-day {
    padding: 14px 0;
    border-bottom: 1px solid #f0f0f0;
  }
  .incident-day:last-child { border-bottom: none; }
  .incident-day h3 {
    font-size: 14px;
    color: #3c3c3c;
    margin: 0 0 6px;
    font-weight: 600;
  }
  .incident-day p {
    margin: 0;
    color: #999;
    font-size: 14px;
  }
  .incident-day p.bad { color: #b0432a; }
  .muted { color: #999; font-size: 14px; }

  .foot {
    padding: 28px 0 56px;
    font-size: 13px;
    display: flex;
    justify-content: space-between;
    color: #999;
  }
  .powered strong { color: #5c5c5c; font-weight: 600; }

  @media (max-width: 640px) {
    .status-banner { font-size: 18px; padding: 18px 20px; }
    .uptime-bar { height: 28px; gap: 1px; }
    .bar-segment { min-width: 1px; }
    .topbar-inner { flex-direction: column; align-items: flex-start; gap: 10px; }
    .legend { gap: 12px; font-size: 11px; }
  }
</style>
