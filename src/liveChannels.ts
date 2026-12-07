import {
  NativeModules,
  NativeEventEmitter,
  Platform,
  type EmitterSubscription,
} from 'react-native';
import type { LiveChannelRef } from './liveMatch';

export type LivePreviewStatus = 'tuning' | 'playing' | 'unavailable' | 'permission';

export interface LiveChannelListResult {
  channels: LiveChannelRef[];
  status: LivePreviewStatus;
}

export interface LiveProgrammeRef {
  channelId: string;
  title: string;
  description: string;
  genre: string;
  startMs: number;
  endMs: number;
}

export interface LiveProgramListResult {
  channels: LiveChannelRef[];
  programs: LiveProgrammeRef[];
  status: LivePreviewStatus;
}

const native = Platform.OS === 'android'
  ? NativeModules.LivePreview
  : null;

const emitter =
  native !== null ? new NativeEventEmitter(native) : null;

export async function listChannels(): Promise<LiveChannelListResult> {
  if (native === null) {
    return { channels: [], status: 'unavailable' };
  }
  const result = await native.listChannels();
  return {
    channels: Array.isArray(result?.channels) ? result.channels : [],
    status: result?.status ?? 'unavailable',
  };
}

export function setFrame(
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  native?.setFrame(x, y, width, height);
}

export function tune(inputId: string, channelId: string): void {
  native?.tune(inputId, channelId);
}

export function playStream(url: string): void {
  native?.playStream(url);
}

export function stop(): void {
  native?.stop();
}

export function enterPlayback(inputId: string, channelId: string): void {
  native?.enterPlayback(inputId, channelId);
}

export function enterStreamPlayback(url: string): void {
  native?.enterStreamPlayback(url);
}

export function exitPlayback(): void {
  native?.exitPlayback();
}

export async function listPrograms(): Promise<LiveProgramListResult> {
  if (native === null) {
    return {channels: [], programs: [], status: 'unavailable'};
  }
  const result = await native.listPrograms();
  return {
    channels: Array.isArray(result?.channels) ? result.channels : [],
    programs: Array.isArray(result?.programs) ? result.programs : [],
    status: result?.status ?? 'unavailable',
  };
}

export function subscribeStatus(
  listener: (status: LivePreviewStatus) => void,
): EmitterSubscription | null {
  if (emitter === null) {
    return null;
  }
  return emitter.addListener('LivePreviewStatus', event => {
    if (
      event?.status === 'tuning' ||
      event?.status === 'playing' ||
      event?.status === 'unavailable' ||
      event?.status === 'permission'
    ) {
      listener(event.status);
    }
  });
}
