'use strict';
function appPriority(app, trusted = []) {
  if (trusted.includes(app.packageName)) return 'trusted';
  const findings = app.findings || [];
  if (findings.some(f => f.severity === 'danger')) return 'critical';
  if (findings.some(f => f.priority === 'high')) return 'high';
  if (findings.some(f => f.severity === 'warning')) return 'moderate';
  return findings.length ? 'informational' : 'no_findings';
}
function reviewCount(app) {
  return (app.findings || []).filter(f => f.severity === 'warning' || f.severity === 'danger').length;
}
function priorityRank(app, trusted = []) {
  return {critical:5,high:4,moderate:3,informational:2,no_findings:1,trusted:0}[appPriority(app, trusted)];
}
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return 'Unavailable';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(4, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}
function protectionStatus({ dnsMonitor = false, blockedApps = 0, findings, deviceReview = 0, lastScan }) {
  if (findings > 0 || deviceReview > 0)
    return {
      title: 'Attention Required',
      detail:
        findings > 0 && deviceReview > 0
          ? 'Review the observed application signals and device checks. They do not establish malware.'
          : deviceReview > 0
            ? 'Some device checks need review. Open Device check for details.'
            : 'Review the observed application signals. They do not establish malware.',
      tone: 'warning',
    };
  if (dnsMonitor)
    return {
      title: 'DNS Monitoring Active',
      detail:
        'Lookups are observed on this device and your DNS rules are enforced. This does not certify the device as secure.',
      tone: 'safe',
    };
  if (blockedApps > 0)
    return {
      title: 'Internet Blocker Active',
      detail: `${blockedApps} app${blockedApps === 1 ? ' has' : 's have'} no internet while the blocker runs. This does not certify the device as secure.`,
      tone: 'safe',
    };
  return {
    title: 'Monitoring Disabled',
    detail: lastScan
      ? 'Application audit available. Start the DNS monitor in Network to observe lookups.'
      : 'Run an application audit to understand your device.',
    tone: 'neutral',
  };
}
const ACCESS_TYPES = [
  { id: 'CAMERA', label: 'Camera', kind: 'permission', permission: 'android.permission.CAMERA', settings: 'permissions', detail: 'Can take photos and record video while permitted.' },
  { id: 'RECORD_AUDIO', label: 'Microphone', kind: 'permission', permission: 'android.permission.RECORD_AUDIO', settings: 'permissions', detail: 'Can record audio while permitted.' },
  { id: 'background_location', label: 'Background location', kind: 'special', settings: 'location', detail: 'Can read your location while you are not using the app.' },
  { id: 'accessibility', label: 'Accessibility', kind: 'role', settings: 'accessibility', detail: 'Can read screen content and act on your behalf.' },
  { id: 'notification_listener', label: 'Notification access', kind: 'special', settings: 'notification_listener', detail: 'Can read every notification, including message text and one-time codes.' },
  { id: 'overlay', label: 'Display over apps', kind: 'special', settings: 'overlay', detail: 'Can draw on top of other apps.' },
  { id: 'install_apps', label: 'Install unknown apps', kind: 'special', settings: 'install_apps', detail: 'Can ask Android to install other apps.' },
  { id: 'usage_access', label: 'Usage access', kind: 'special', settings: 'usage', detail: 'Can see which apps you use and for how long.' },
  { id: 'all_files', label: 'All files access', kind: 'special', settings: 'all_files', detail: 'Can read and change all shared storage.' },
  { id: 'write_settings', label: 'Modify system settings', kind: 'special', settings: 'write_settings', detail: 'Can change system settings such as brightness and ringtones.' },
  { id: 'admin', label: 'Device admin', kind: 'role', settings: 'security', detail: 'Can enforce lock-screen and wipe policies.' },
  { id: 'battery_unrestricted', label: 'Unrestricted battery', kind: 'special', settings: 'battery', detail: 'Exempt from battery optimization, so it can do more in the background.' },
];
/** allowed | denied | unavailable for apps that request the access; null when the app doesn't request it. */
function accessState(app, id) {
  const type = ACCESS_TYPES.find(t => t.id === id);
  if (!type) return null;
  if (type.kind === 'permission') {
    const p = (app.permissions || []).find(x => x.name === type.permission);
    return p ? (p.granted ? 'allowed' : 'denied') : null;
  }
  if (id === 'accessibility' || id === 'admin') {
    const [enabled, declared] = id === 'accessibility' ? [app.accessibilityEnabled, app.accessibilityDeclared] : [app.adminActive, app.adminDeclared];
    if (enabled === true) return 'allowed';
    if (!declared) return null;
    return enabled === false ? 'denied' : 'unavailable';
  }
  if (!Array.isArray(app.special)) return null;
  const entry = app.special.find(x => x.id === id);
  return entry ? entry.state : null;
}
function accessCounts(apps, id) {
  const counts = { allowed: 0, denied: 0, unavailable: 0 };
  for (const app of apps) {
    const state = accessState(app, id);
    if (state) counts[state] += 1;
  }
  return counts;
}
/** Special access needs a rescan with the current build before results exist. */
function specialAccessScanned(apps) {
  return apps.some(a => Array.isArray(a.special));
}
function integritySummary(integrity) {
  const summary = { ok: 0, review: 0, info: 0, unavailable: 0, total: 0 };
  for (const check of (integrity && integrity.checks) || []) {
    if (summary[check.status] === undefined) continue;
    summary[check.status] += 1;
    summary.total += 1;
  }
  return summary;
}
/** Bytes per second between two TrafficStats snapshots; null when counters are unsupported or reset. */
function trafficRate(previous, next, key) {
  if (!previous || !next) return null;
  const a = previous[key], b = next[key], seconds = (next.time - previous.time) / 1000;
  if (typeof a !== 'number' || typeof b !== 'number' || !(seconds > 0) || b < a) return null;
  return (b - a) / seconds;
}
function formatRate(bytesPerSecond) {
  if (bytesPerSecond === null || bytesPerSecond === undefined) return '—';
  return `${formatBytes(Math.round(bytesPerSecond))}/s`;
}
const HEAT_LABELS = { normal: 'Normal', warm: 'Warm', hot: 'Hot', very_hot: 'Very hot', unknown: 'Unavailable' };
const HEAT_ORDER = ['normal', 'warm', 'hot', 'very_hot'];
/**
 * Combines Android's thermal status (PowerManager, 0 = none .. 6 = shutdown) with battery temperature and
 * reports the worse of the two. Battery temperature is the only temperature Android exposes to ordinary apps.
 */
function heatLevel({ temperature, thermalStatus } = {}) {
  const levels = [];
  if (Number.isInteger(thermalStatus) && thermalStatus >= 0)
    levels.push(thermalStatus === 0 ? 'normal' : thermalStatus === 1 ? 'warm' : thermalStatus === 2 ? 'hot' : 'very_hot');
  if (typeof temperature === 'number' && Number.isFinite(temperature))
    levels.push(temperature < 38 ? 'normal' : temperature < 42 ? 'warm' : temperature < 46 ? 'hot' : 'very_hot');
  if (!levels.length) return 'unknown';
  return levels.reduce((a, b) => (HEAT_ORDER.indexOf(b) > HEAT_ORDER.indexOf(a) ? b : a));
}
/** Used share of a capacity; null when either figure is missing or inconsistent. */
function usage(total, free) {
  if (!Number.isFinite(total) || !Number.isFinite(free) || total <= 0 || free < 0 || free > total) return null;
  return { used: total - free, percent: Math.round(((total - free) / total) * 100) };
}
/** Comma-separated package list from settings, ignoring blanks and duplicates. */
function parseKeep(value) {
  return [...new Set(String(value || '').split(',').map(x => x.trim()).filter(Boolean))];
}
function serializeKeep(packages) {
  return [...new Set(packages)].sort().join(',');
}
/**
 * Android's one-tap dialog always clears every app, so it is only used when nothing is kept.
 * Keeping any app switches to a guided clean of just the selected apps.
 */
function cachePlan(apps, keep) {
  const kept = new Set(keep);
  const selected = apps.filter(a => !kept.has(a.packageName));
  return {
    selected,
    keptCount: apps.length - selected.length,
    bytes: selected.reduce((n, a) => n + a.cache, 0),
    mode: selected.length === 0 ? 'none' : selected.length === apps.length ? 'all' : 'guided',
  };
}
/** Spyware and impostor findings, grouped from strongest to weakest evidence; trusted apps are kept but marked. */
const SPYWARE_GROUPS = [
  { id: 'known', title: 'Known stalkerware', findings: ['stalkerware_certificate', 'stalkerware_package'] },
  { id: 'fake', title: 'Fake or modified apps', findings: ['repackaged', 'impostor_name'] },
  { id: 'hidden', title: 'Hidden apps with monitoring access', findings: ['hidden_monitoring'] },
  { id: 'monitoring', title: 'Monitoring apps', findings: ['monitoring_app'] },
  { id: 'review', title: 'Worth a look', findings: ['system_disguise', 'hidden_persistent', 'no_icon_access'] },
];
function spywareSummary(apps, trusted = []) {
  const groups = SPYWARE_GROUPS.map(g => ({ ...g, apps: [] }));
  for (const app of apps) {
    const ids = new Set((app.findings || []).map(f => f.id));
    const group = groups.find(g => g.findings.some(id => ids.has(id)));
    if (group) group.apps.push({ app, trusted: trusted.includes(app.packageName), findings: (app.findings || []).filter(f => group.findings.includes(f.id)) });
  }
  const serious = groups.filter(g => g.id !== 'review' && g.id !== 'monitoring').reduce((n, g) => n + g.apps.filter(a => !a.trusted).length, 0);
  return { groups: groups.filter(g => g.apps.length), serious };
}
function eventMatches(event, filter) {
  if (filter === 'all') return true;
  if (filter === 'critical') return event.severity === 'danger';
  if (filter === 'warning') return event.severity === 'warning';
  return event.category === filter;
}
function parseThreatDatabase(input) {
  if (typeof input !== 'string' || input.length > 5 * 1024 * 1024)
    throw Error('Invalid database size');
  const db = JSON.parse(input);
  if (
    db.schemaVersion !== 1 ||
    !Number.isSafeInteger(db.databaseVersion) ||
    db.databaseVersion < 1 ||
    db.databaseVersion > 2147483647 ||
    !Array.isArray(db.signatures) ||
    db.signatures.length > 10000
  )
    throw Error('Invalid schema');
  const seen = new Set();
  for (const s of db.signatures) {
    if (
      typeof s.sha256 !== 'string' ||
      !/^[0-9a-f]{64}$/.test(s.sha256) ||
      seen.has(s.sha256) ||
      typeof s.label !== 'string' ||
      s.label.length < 1 ||
      s.label.length > 200 ||
      typeof s.source !== 'string' ||
      !s.source.startsWith('https://') ||
      s.source.length > 2048
    )
      throw Error('Invalid signature');
    const source = new URL(s.source);
    if (source.protocol !== 'https:' || !source.hostname || source.username || source.password)
      throw Error('Invalid attribution URL');
    seen.add(s.sha256);
  }
  return db;
}
function aggregateTraffic(samples) {
  let uploaded = 0,
    downloaded = 0;
  for (const s of samples) {
    if (
      !Number.isSafeInteger(s.uploaded) ||
      !Number.isSafeInteger(s.downloaded) ||
      s.uploaded < 0 ||
      s.downloaded < 0
    )
      throw Error('Invalid traffic sample');
    uploaded += s.uploaded;
    downloaded += s.downloaded;
    if (!Number.isSafeInteger(uploaded) || !Number.isSafeInteger(downloaded))
      throw Error('Traffic overflow');
  }
  return { uploaded, downloaded };
}
module.exports = {
  SPYWARE_GROUPS,
  spywareSummary,
  parseKeep,
  serializeKeep,
  cachePlan,
  HEAT_LABELS,
  heatLevel,
  usage,
  ACCESS_TYPES,
  accessState,
  accessCounts,
  specialAccessScanned,
  integritySummary,
  trafficRate,
  formatRate,
  appPriority,
  reviewCount,
  priorityRank,
  formatBytes,
  protectionStatus,
  eventMatches,
  parseThreatDatabase,
  aggregateTraffic,
};
