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
};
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
export type Routes = {
  Main: undefined;
  Settings: undefined;
  AppDetails: { packageName: string };
  Storage: undefined;
  EventDetails: { id: string };
  Licenses: undefined;
};
