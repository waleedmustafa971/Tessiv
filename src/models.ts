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
  running: boolean;
  index?: number;
  total?: number;
  current?: string | null;
  cleaned?: number;
  skipped?: number;
  freed?: number;
  last?: { cleaned: number; skipped: number; freed: number; total: number; stopped: boolean; time: number } | null;
};
export type Routes = {
  Main: undefined;
  Settings: undefined;
  AppDetails: { packageName: string };
  Storage: undefined;
  EventDetails: { id: string };
  Licenses: undefined;
  DeviceCheck: undefined;
  CacheCleaner: undefined;
  AiAnalyst: undefined;
  AskTessiv:
    | { task?: 'summary' | 'prioritize' | 'ask'; days?: number; question?: string; packageName?: string; appName?: string }
    | undefined;
};
