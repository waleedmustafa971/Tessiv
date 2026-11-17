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
  { id: 'accessibility', label: 'Control the screen', kind: 'role', settings: 'accessibility', detail: 'Can read what is on your screen and tap for you (Android calls this accessibility).' },
  { id: 'notification_listener', label: 'Read notifications', kind: 'special', settings: 'notification_listener', detail: 'Can read every notification, including messages and one-time codes.' },
  { id: 'overlay', label: 'Draw over other apps', kind: 'special', settings: 'overlay', detail: 'Can show things on top of other apps, such as bubbles or pop-ups.' },
  { id: 'install_apps', label: 'Install other apps', kind: 'special', settings: 'install_apps', detail: 'Can install apps that do not come from an app store.' },
  { id: 'usage_access', label: 'See which apps you use', kind: 'special', settings: 'usage', detail: 'Can see which apps you use and for how long.' },
  { id: 'all_files', label: 'All your files', kind: 'special', settings: 'all_files', detail: 'Can read and change all your photos, downloads and documents.' },
  { id: 'write_settings', label: 'Change phone settings', kind: 'special', settings: 'write_settings', detail: 'Can change settings such as brightness and ringtones.' },
  { id: 'admin', label: 'Manage the phone', kind: 'role', settings: 'security', detail: 'Can lock the phone, change its password rules or erase it (Android calls this device admin).' },
  { id: 'battery_unrestricted', label: 'Run freely in the background', kind: 'special', settings: 'battery', detail: 'Android does not limit it to save battery, so it can keep working in the background.' },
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
 * Which listed apps a clean will cover. Every mode cleans app by app; Android's own clean-all dialog only trims
 * what it chooses, so it is never treated as a full clean.
 */
function cachePlan(apps, keep) {
  const kept = new Set(keep);
  const selected = apps.filter(a => !kept.has(a.packageName));
  return {
    selected,
    keptCount: apps.length - selected.length,
    bytes: selected.reduce((n, a) => n + a.cache, 0),
    mode: selected.length === 0 ? 'none' : selected.length === apps.length ? 'all' : 'some',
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
/**
 * Zero-click checklist. Each step is "done", "todo", "self" (only you can check it) or "unavailable" on this phone.
 * The list reduces exposure; it never claims the phone is protected against every attack.
 */
function zeroClickChecklist({ integrity, hardening, apps = /** @type {any[]} */ ([]), settings = /** @type {Record<string, string>} */ ({}), network, trusted = /** @type {string[]} */ ([]) }) {
  const check = id => ((integrity && integrity.checks) || []).find(c => c.id === id);
  const items = [];
  const add = (id, title, status, detail, action) => items.push({ id, title, status, detail, action: action || null });
  const patch = check('security_patch');
  add('updates', 'Install security updates',
    !integrity ? 'todo' : !patch || patch.status === 'unavailable' ? 'unavailable' : patch.status === 'ok' ? 'done' : 'todo',
    !integrity ? 'Run a phone check so Tessiv can see when your phone last got a security update.'
      : patch && patch.status !== 'unavailable' ? `Last security update: ${patch.value}. Updates fix the flaws that zero-click attacks use, so install them as soon as they arrive.${Date.parse(patch.value) < Date.now() - 365 * 86400000 ? ' This is over a year old: the maker may have stopped updating this phone, which makes a newer phone the strongest protection.' : ''}`
        : 'Android did not say when the last security update was installed.',
    !integrity ? { label: 'Check my phone', route: 'DeviceCheck' } : { label: 'Look for updates', settings: 'update' });
  const days = hardening && Number.isFinite(hardening.uptime) ? Math.floor(hardening.uptime / 86400000) : null;
  add('restart', 'Restart your phone every week',
    days === null ? 'unavailable' : days < 7 ? 'done' : 'todo',
    days === null ? 'Tessiv could not read when the phone last restarted.'
      : `${days === 0 ? 'Restarted today' : `On for ${days} day${days === 1 ? '' : 's'} since the last restart`}. A restart wipes most zero-click spyware from the phone, so attackers have to break in again.`,
    null);
  const ap = hardening && hardening.advancedProtection;
  add('advanced', 'Turn on Advanced Protection',
    ap === 'on' ? 'done' : ap === 'off' ? 'todo' : ap === 'unsupported' || !ap ? 'unavailable' : 'self',
    ap === 'on' ? "Android's strongest security mode is on."
      : ap === 'off' ? "Android's strongest security mode blocks risky features attackers use. Find it in Settings, under Security."
        : ap === 'unsupported' || !ap ? 'Needs Android 16 or newer. On older phones, the other steps here matter even more.'
          : 'Android did not let Tessiv read this. Check Settings, under Security, for Advanced Protection.',
    ap === 'off' || ap === 'unavailable' ? { label: 'Open security settings', settings: 'security' } : null);
  const watching = Boolean(network && network.running);
  const blocking = settings.blockKnownThreats !== 'false';
  add('servers', 'Block known spyware servers',
    watching && blocking ? 'done' : 'todo',
    watching && blocking ? 'Website watch is on and blocks servers used by known spyware, including advanced spyware.'
      : !blocking ? 'Blocking known spyware servers is switched off in Network rules.'
        : 'Turn on Website watch in Network. It blocks servers that known spyware reports to, even if spyware got in.',
    { label: 'Open Network', tab: 'Network' });
  const scanned = Boolean(settings.lastScan);
  const serious = spywareSummary(apps, trusted).serious;
  add('spyware', 'No known spyware on this phone',
    !scanned ? 'todo' : serious ? 'todo' : 'done',
    !scanned ? 'Check your apps for known spyware and fake apps.'
      : serious ? `${serious} app${serious === 1 ? ' needs' : 's need'} your attention.`
        : 'No installed app matches known spyware. New spyware can still be missed.',
    { label: 'Open spyware check', route: 'SpywareCheck' });
  const installers = apps.filter(a => !a.system && accessState(a, 'install_apps') === 'allowed').length;
  add('installs', 'Limit apps that can install other apps',
    !scanned ? 'todo' : installers ? 'todo' : 'done',
    !scanned ? 'Check your apps first.' : installers
      ? `${installers} app${installers === 1 ? ' is' : 's are'} allowed to install other apps. Allow only the ones you need, such as an app store.`
      : 'No downloaded app is allowed to install other apps.',
    { label: 'Review', settings: 'install_apps' });
  const lock = check('screen_lock');
  add('lock', 'Use a screen lock',
    !lock || lock.status === 'unavailable' ? 'unavailable' : lock.status === 'ok' ? 'done' : 'todo',
    lock && lock.status === 'ok' ? 'Your phone is locked with a PIN, pattern or password.' : 'A PIN, pattern or password keeps someone with your phone from installing spyware.',
    lock && lock.status === 'ok' ? null : { label: 'Set a screen lock', settings: 'lock' });
  const api = hardening && hardening.api;
  add('2g', 'Turn off 2G',
    api && api < 31 ? 'unavailable' : settings.zcTwoG === 'true' ? 'done' : 'self',
    api && api < 31 ? 'This switch needs Android 12 or newer.'
      : 'Fake phone masts use old 2G connections to attack phones. In mobile network settings, switch off "Allow 2G".',
    api && api < 31 ? null : { label: 'Open mobile network settings', settings: 'mobile_network', confirm: 'zcTwoG' });
  add('messaging', 'Stop automatic downloads in chat apps',
    settings.zcMessaging === 'true' ? 'done' : 'self',
    'Zero-click attacks often arrive as a file or picture that downloads by itself. In WhatsApp, Telegram and similar apps, turn off automatic media download.',
    { label: 'I have done this', confirm: 'zcMessaging' });
  const done = items.filter(i => i.status === 'done').length;
  const counted = items.filter(i => i.status !== 'unavailable').length;
  return { items, done, counted };
}
/** Plain names for how much attention an app's findings need. */
const PRIORITY_WORDS = {
  critical: 'Act now',
  high: 'Check soon',
  moderate: 'Worth a look',
  informational: 'Good to know',
  no_findings: 'Nothing found',
  trusted: 'Trusted by you',
};
/**
 * The five areas on Home's ring. Each is good, warning, danger or unknown ("not checked yet"), with plain words.
 * There is no overall score: the headline only counts areas that need a look.
 */
function dashboardAreas({ apps = /** @type {any[]} */ ([]), trusted = /** @type {string[]} */ ([]), settings = /** @type {Record<string, string>} */ ({}), integrity, network, blocker, zeroClick }) {
  const scanned = Boolean(settings.lastScan);
  const counts = { critical: 0, high: 0, moderate: 0 };
  for (const app of apps) {
    const p = appPriority(app, trusted);
    if (p in counts) counts[p] += 1;
  }
  const spy = spywareSummary(apps, trusted).serious;
  const device = integritySummary(integrity);
  // Until the phone has been checked once, the zero-click steps are unknown rather than "to do".
  const zc = zeroClick && (scanned || device.total) ? zeroClick.items.filter(i => i.status === 'todo').length : null;
  const areas = [
    { id: 'apps', title: 'Apps',
      state: !scanned ? 'unknown' : counts.critical || counts.high ? 'danger' : counts.moderate ? 'warning' : 'good',
      words: !scanned ? 'Not checked yet' : counts.critical + counts.high ? `${counts.critical + counts.high} need${counts.critical + counts.high === 1 ? 's' : ''} a look soon` : counts.moderate ? `${counts.moderate} worth a look` : 'Nothing needs you' },
    { id: 'spyware', title: 'Spyware',
      state: !scanned ? 'unknown' : spy ? 'danger' : 'good',
      words: !scanned ? 'Not checked yet' : spy ? `${spy} possible spy app${spy === 1 ? '' : 's'}` : 'None known found' },
    { id: 'phone', title: 'Phone settings',
      state: !device.total ? 'unknown' : device.review ? 'warning' : 'good',
      words: !device.total ? 'Not checked yet' : device.review ? `${device.review} to improve` : 'Set up well' },
    { id: 'zeroclick', title: 'Zero-click',
      state: zc === null ? 'unknown' : zc ? 'warning' : 'good',
      words: zc === null ? 'Not checked yet' : zc ? `${zc} step${zc === 1 ? '' : 's'} to do` : 'Steps done' },
    { id: 'internet', title: 'Internet',
      state: (network && network.running) || (blocker && blocker.running) ? 'good' : 'unknown',
      words: network && network.running ? 'Website watch on' : blocker && blocker.running ? `Blocking ${blocker.blocked.length} app${blocker.blocked.length === 1 ? '' : 's'}` : 'Watch is off' },
  ];
  const attention = areas.filter(a => a.state === 'danger' || a.state === 'warning').length;
  const unknown = areas.filter(a => a.state === 'unknown').length;
  const headline = attention ? `${attention} thing${attention === 1 ? '' : 's'} to check`
    : unknown === areas.length ? "Let's check your phone"
      : unknown ? 'Looking good so far' : 'All clear for now';
  const detail = attention ? 'Tap an area below to see what to do.'
    : unknown ? 'Some areas have not been checked yet.'
      : 'Nothing Tessiv checks needs you right now. That is not a guarantee the phone is safe.';
  return { areas, headline, detail, attention };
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
  PRIORITY_WORDS,
  dashboardAreas,
  zeroClickChecklist,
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
