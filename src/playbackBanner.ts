import {copy, type UiLanguage} from './copy';
import {BADGE_COLORS, channelLabels} from './guidePresentation';
import {JST_OFFSET_MS} from './guideTime';
import type {GuideChannel, GuideProgram} from './xmltv';

export interface PlaybackBannerModel {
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

function formatDuration(ms: number): string {
  const totalMinutes = Math.floor(Math.max(0, ms) / 60_000);
  return `${Math.floor(totalMinutes / 60)}:${String(totalMinutes % 60).padStart(2, '0')}`;
}

export function formatClockHM(ms: number): string {
  const jst = new Date(ms + JST_OFFSET_MS);
  return `${jst.getUTCHours()}:${String(jst.getUTCMinutes()).padStart(2, '0')}`;
}

export function playbackBannerModel(
  channel: GuideChannel,
  program: GuideProgram | null,
  now: number,
  language: UiLanguage,
  guideChannels: readonly GuideChannel[] = [],
): PlaybackBannerModel {
  const labels = channelLabels(channel);
  const strings = copy(language).playbackBanner;
  const index = guideChannels.findIndex(candidate => candidate.id === channel.id);
  const channelIndex = index >= 0 ? index : 0;
  const name = channel.name.trim();
  const nextProgram =
    program === null
      ? undefined
      : channel.programs.find(candidate => candidate.startMs >= program.endMs);

  return {
    serviceLabel: strings.serviceLabels[channel.type],
    serviceNumber: labels.service,
    remoteNumber: labels.remote,
    showRemote: labels.remote !== '',
    title: program?.title.trim() || name,
    nextTitle: nextProgram?.title.trim() ?? '',
    elapsed: program ? formatDuration(now - program.startMs) : '',
    remaining: program ? formatDuration(program.endMs - now) : '',
    clock: formatClockHM(now),
    pictureLabel: strings.pictureLabel,
    pictureValue: strings.pictureValue,
    audioLabel: strings.audioLabel,
    audioValue: strings.audioValue,
    ...(channel.iconUrl !== undefined ? {logoUrl: channel.iconUrl} : {}),
    monogram: name !== '' ? Array.from(name)[0] : labels.service,
    monogramColor: BADGE_COLORS[channelIndex % BADGE_COLORS.length],
  };
}
