export type Finding = {
  id: string;
  severity: 'neutral' | 'warning' | 'danger';
  priority?: 'informational' | 'moderate' | 'high';
  explanation: string;
  recommendation: string;
};
export type InstalledApplication = {
  name: string;
  packageName: string;
  version: string;
  installer: string | null;
  firstInstall: number;
  lastUpdate: number;
  system: boolean;
  apkReadable: boolean;
  splitApks: number;
  permissions: { name: string; granted: boolean }[];
  certificates: string[];
  findings: Finding[];
  accessibilityDeclared: boolean;
  adminDeclared: boolean;
  accessibilityEnabled?: boolean;
  adminActive?: boolean;
  /** Absent in snapshots made before special-access collection; rescan to populate. */
  special?: { id: string; state: AccessState }[];
};
export type AccessState = 'allowed' | 'denied' | 'unavailable';
export type IntegrityCheck = {
  id: string;
  title: string;
  status: 'ok' | 'review' | 'info' | 'unavailable';
  value: string;
  detail: string;
  action: string | null;
};
export type IntegrityResult = { time: number; checks: IntegrityCheck[]; changes: number };
export type TrafficSnapshot = {
  time: number;
  rx: number | null;
  tx: number | null;
  mobileRx: number | null;
  mobileTx: number | null;
};
export type DnsQuery = {
  time: number;
  domain: string;
  type: string;
  uid: number;
  app: string;
  packageName: string | null;
  action: 'allowed' | 'blocked' | 'failed';
  rcode: number | null;
  addresses: string[];
  latency: number;
  rule: string | null;
};
export type NetworkRule = {
  target: string;
  type: 'domain' | 'app';
  value: string;
  label: string;
  created: number;
};
export type NetworkStatus = {
  running: boolean;
  startedAt: number;
  queries: number;
  blocked: number;
  failed: number;
  upstream: string | null;
  lastError: string | null;
  recent: DnsQuery[];
  rules: NetworkRule[];
  privateDnsStrict: string | null;
  otherVpn: boolean;
  attribution: boolean;
  traffic: TrafficSnapshot;
  usageAccess: boolean;
};
export type DnsAggregate = {
  id: string;
  domain: string;
  uid: number;
  app: string;
  packageName: string | null;
  queries: number;
  blocked: number;
  failed: number;
  firstSeen: number;
  lastSeen: number;
  addresses?: string[];
};
export type AppUsage = {
  uid: number;
  app: string;
  packageName: string | null;
  wifiRx: number;
  wifiTx: number;
  mobileRx: number;
  mobileTx: number;
  total: number;
};
export type AppTraffic =
  | { available: false; reason: string }
  | { available: true; start: number; end: number; apps: AppUsage[]; unavailableTypes: string[] };
export type SecurityEvent = {
  id: string;
  time: number;
  category: string;
  severity: string;
  title: string;
  detail: string;
};
export type Snapshot = {
  apps: InstalledApplication[];
  events: SecurityEvent[];
  settings: Record<string, string>;
  trusted: string[];
  integrity?: IntegrityResult | null;
};
export type Capabilities = {
  mode: string;
  manufacturer: string;
  model: string;
  android: string;
  api: number;
  abi: string[];
  notifications: boolean;
  vpn: boolean;
  dnsMonitor?: boolean;
  integrity?: boolean;
  backgroundWatch?: boolean;
  appScan: boolean;
  sensorEvents: boolean;
  firewall: boolean;
  advanced: Record<string, string>;
};
export type StorageFile = {
  uri: string;
  name: string;
  size: number;
  modified: number;
  duplicate: boolean;
  apk: boolean;
};
export type Vitals = {
  time: number;
  uptime: number;
  memory: { total: number; available: number; low: boolean } | null;
  storage: { total: number; free: number } | null;
  battery: { level: number | null; temperature: number | null; charging: boolean; plugged: boolean } | null;
  thermalStatus: number | null;
  thermalHeadroom: number | null;
  powerSave: boolean;
  traffic: TrafficSnapshot;
};
export type CacheApp = { packageName: string; name: string; cache: number; system: boolean };
export type CacheScan = {
  usageAccess: boolean;
  canClean: boolean;
  allFilesAccess: boolean;
  available: boolean;
  time?: number;
  total?: number;
  appsWithCache?: number;
  appsScanned?: number;
  unreadable?: number;
  apps?: CacheApp[];
};
export type CacheClearResult = {
  result: 'cleared' | 'cancelled' | 'refused' | 'needs_permission' | 'unsupported';
  before?: number | null;
  after?: number | null;
  freed?: number | null;
};
export type AutoCleanStatus = {
  enabled: boolean;
  /** Android has the cleaner service bound right now. It can be enabled in Settings and still not connected. */
  connected?: boolean;
  state?: 'ready' | 'off' | 'stalled';
  /** The clean is done and the freed amount is being measured. */
  measuring?: boolean;
  running: boolean;
  index?: number;
  total?: number;
  current?: string | null;
  cleaned?: number;
  skipped?: number;
  freed?: number;
  last?: { cleaned: number; skipped: number; freed: number; total: number; stopped: boolean; time: number } | null;
};
export type IndicatorStatus =
  | { verified: false; error?: string }
  | {
      verified: true;
      version: number;
      created: string;
      sources: { id: string; name: string; url: string; license: string; commit?: string }[];
      stalkerware: number;
      watchware: number;
      advanced?: number;
      packages: number;
      certificates: number;
      domains: number;
      samples: number;
      officialApps: number;
    };
export type BlockerStatus = {
  running: boolean;
  startedAt: number;
  attempts: number;
  blocked: string[];
  skipped: string[];
  selection: string[];
  wanted: boolean;
  lastError: string | null;
  lastStop: { time: number; reason: string; expected: boolean } | null;
  attribution: boolean;
  perApp: { uid: number; packageName: string | null; app: string; attempts: number }[];
  labels: Record<string, string>;
};
export type ScamSignal = {
  id: string;
  level: 'warning' | 'caution' | 'info';
  title: string;
  detail: string;
};
export type ScamLink = {
  text: string;
  scheme: string | null;
  host: string;
  unicodeHost: string;
  idn: boolean;
  registrable: string | null;
  signals: ScamSignal[];
};
export type ImageReading =
  | { result: 'cancelled' }
  | { result: 'refused'; message: string }
  | { result: 'read'; width: number; height: number; codes: { text: string; format: string }[]; text: string; ocrMillis: number; ocrError: string | null };
export type ScamReport = {
  level: 'warning' | 'caution' | 'none';
  title: string;
  detail: string;
  links: ScamLink[];
  signals: ScamSignal[];
  length: number;
  truncated: boolean;
};
export type Routes = {
  Main: undefined;
  Settings: undefined;
  AppDetails: { packageName: string };
  Storage: undefined;
  EventDetails: { id: string };
  Licenses: undefined;
  Blocker: undefined;
  SpywareCheck: undefined;
  ZeroClick: undefined;
  ScamCheck: { text?: string; image?: boolean; source?: 'share' | 'selection'; truncated?: boolean; nonce?: number } | undefined;
  DeviceCheck: undefined;
  CacheCleaner: undefined;
  AiAnalyst: undefined;
  AskTessiv:
    | { task?: 'summary' | 'prioritize' | 'ask'; days?: number; question?: string; packageName?: string; appName?: string }
    | undefined;
};
