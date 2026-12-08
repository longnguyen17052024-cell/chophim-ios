import { requireOptionalNativeModule } from 'expo-modules-core';

export interface RegisteredHlsManifest {
  url: string;
  session: string;
}

interface ChophimHlsNativeModule {
  getDiagnostics(): string;
  registerManifest(
    manifest: string,
    baseURL: string,
    headers: Record<string, string>
  ): RegisteredHlsManifest;
  releaseSession(session: string): void;
}

// The native side registers the expo-video transport provider in OnCreate.
// Requiring the module here makes sure that happens before the first player
// source is created. Optional so web and Android bundles still load.
const ChophimHls =
  requireOptionalNativeModule<ChophimHlsNativeModule>('ChophimHls');

export default ChophimHls;
