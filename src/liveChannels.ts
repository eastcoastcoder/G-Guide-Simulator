import {
  NativeModules,
  NativeEventEmitter,
  Platform,
  type EmitterSubscription,
} from 'react-native';
import type { LiveChannelRef } from './liveMatch';

export type LivePreviewStatus = 'tuning' | 'playing' | 'unavailable' | 'permission';

export interface PlaybackFaultDetail {
  httpStatus: number | null;
  errorCode: string | null;
}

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

export interface PlaybackBannerPayload {
  serviceLabel: string;
  serviceNumber: string;
  remoteNumber: string;
  showRemote: boolean;
  title: string;
  nextTitle: string;
  elapsed: string;
  remaining: string;
  clock: string;
  pictureLabel: string;
  pictureValue: string;
  audioLabel: string;
  audioValue: string;
  logoUrl?: string;
  monogram: string;
  monogramColor: string;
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

export function showPlaybackBanner(payload: PlaybackBannerPayload): void {
  if (typeof native?.showPlaybackBanner === 'function') {
    native.showPlaybackBanner(payload);
  }
}

export function hidePlaybackBanner(): void {
  if (typeof native?.hidePlaybackBanner === 'function') {
    native.hidePlaybackBanner();
  }
}

export interface AiringInfoPayload {
  channelName: string;
  title: string;
  time: string;
  description: string;
  dismissLabel: string;
}

export function showAiringInfo(payload: AiringInfoPayload): void {
  if (typeof native?.showAiringInfo === 'function') {
    native.showAiringInfo(payload);
  }
}

export function hideAiringInfo(): void {
  if (typeof native?.hideAiringInfo === 'function') {
    native.hideAiringInfo();
  }
}

export function showStreamNotice(message: string): void {
  if (typeof native?.showStreamNotice === 'function') {
    native.showStreamNotice(message);
  }
}

export function hideStreamNotice(): void {
  if (typeof native?.hideStreamNotice === 'function') {
    native.hideStreamNotice();
  }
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

function finiteHttpStatus(value: unknown): number | null {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 100 &&
    value <= 599
    ? value
    : null;
}

function safeErrorCode(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return /^ERROR_CODE_[A-Z0-9_]+$/.test(trimmed) ? trimmed : null;
}

export function subscribeStatus(
  listener: (
    status: LivePreviewStatus,
    fault?: PlaybackFaultDetail,
  ) => void,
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
      listener(event.status, {
        httpStatus: finiteHttpStatus(event?.httpStatus),
        errorCode: safeErrorCode(event?.errorCode),
      });
    }
  });
}
