import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';
export interface Spec extends TurboModule {
  capabilities(): Promise<string>;
  snapshot(): Promise<string>;
  scan(): Promise<string>;
  integrity(): Promise<string>;
  setSetting(key: string, value: string): Promise<void>;
  setTrusted(packageName: string, trusted: boolean): Promise<void>;
  openSettings(target: string): Promise<void>;
  appIcon(packageName: string): Promise<string>;
  hashApk(packageName: string): Promise<string>;
  pickFolder(): Promise<string>;
  deleteFiles(selection: string): Promise<string>;
  clearHistory(): Promise<void>;
  exportDiagnostics(): Promise<void>;
  networkStatus(): Promise<string>;
  appTraffic(days: number): Promise<string>;
  dnsActivity(): Promise<string>;
  setNetworkRule(target: string, enabled: boolean): Promise<void>;
  startDnsMonitor(): Promise<string>;
  stopDnsMonitor(): Promise<void>;
  deviceVitals(): Promise<string>;
  cacheScan(): Promise<string>;
  clearAppCache(): Promise<string>;
  appCache(packageName: string): Promise<string>;
}
export default TurboModuleRegistry.getEnforcing<Spec>('Security');
