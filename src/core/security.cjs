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
function protectionStatus({ vpnAvailable, vpnRunning, findings, lastScan }) {
  if (findings > 0)
    return {
      title: 'Attention Required',
      detail:
        'Review the observed application signals. They do not establish malware.',
      tone: 'warning',
    };
  if (vpnAvailable && vpnRunning)
    return {
      title: 'Protection Active',
      detail:
        'Local network monitoring is operating. This does not certify the device as secure.',
      tone: 'safe',
    };
  return {
    title: 'Monitoring Disabled',
    detail: lastScan
      ? 'Application audit available. Network monitoring is unavailable in this build.'
      : 'Run an application audit to understand your device.',
    tone: 'neutral',
  };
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
  appPriority,
  reviewCount,
  priorityRank,
  formatBytes,
  protectionStatus,
  eventMatches,
  parseThreatDatabase,
  aggregateTraffic,
};
