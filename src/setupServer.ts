import {
  DeviceEventEmitter,
  NativeModules,
  Platform,
  type EmitterSubscription,
} from 'react-native';

const native = Platform.OS === 'android'
  ? NativeModules.SetupServer
  : null;

export interface SetupServerSave {
  epgUrl: string;
  playlistUrl: string;
}

export function setSetupServerSources(
  playlistUrl: string,
  epgUrl: string,
): void {
  if (native !== null && typeof native.setSources === 'function') {
    native.setSources(playlistUrl, epgUrl);
  }
}

export async function getSetupServerUrl(): Promise<string | null> {
  if (native === null || typeof native.getUrl !== 'function') {
    return null;
  }
  try {
    const value: unknown = await native.getUrl();
    return typeof value === 'string' && value !== '' ? value : null;
  } catch {
    return null;
  }
}

export async function detectSetupPlaylist(
  playlistUrl: string,
): Promise<string | null> {
  if (native === null || typeof native.detectPlaylist !== 'function') {
    return null;
  }
  try {
    const value: unknown = await native.detectPlaylist(playlistUrl);
    return typeof value === 'string' && value !== '' ? value : null;
  } catch {
    return null;
  }
}

export function subscribeSetupServerSave(
  listener: (save: SetupServerSave) => void,
): EmitterSubscription | null {
  if (native === null) {
    return null;
  }
  return DeviceEventEmitter.addListener('SetupServerSave', event => {
    if (
      typeof event === 'object' &&
      event !== null &&
      typeof (event as Record<string, unknown>).playlistUrl === 'string'
    ) {
      const record = event as Record<string, unknown>;
      listener({
        playlistUrl: String(record.playlistUrl),
        epgUrl: typeof record.epgUrl === 'string' ? record.epgUrl : '',
      });
    }
  });
}
