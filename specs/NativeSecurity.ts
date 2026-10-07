import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';
export interface Spec extends TurboModule {
  capabilities(): Promise<string>;
  snapshot(): Promise<string>;
  scan(): Promise<string>;
  setSetting(key: string, value: string): Promise<void>;
  setTrusted(packageName: string, trusted: boolean): Promise<void>;
  openSettings(target: string): Promise<void>;
  appIcon(packageName: string): Promise<string>;
  hashApk(packageName: string): Promise<string>;
  pickFolder(): Promise<string>;
  deleteFiles(selection: string): Promise<string>;
  clearHistory(): Promise<void>;
  exportDiagnostics(): Promise<void>;
}
export default TurboModuleRegistry.getEnforcing<Spec>('Security');
