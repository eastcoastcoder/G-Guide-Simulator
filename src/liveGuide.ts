import {broadcastDayStart} from './guideTime';
import {DAY_MS} from './theme';
import type {LiveChannelRef} from './liveMatch';
import type {LiveProgrammeRef} from './liveChannels';
import {
  classifyChannel,
  type ChannelType,
  type GuideChannel,
  type GuideProgram,
  type XmltvGuide,
} from './xmltv';

function cleanLiveName(displayName: string): string {
  const withoutStar = displayName.trim().replace(/^\*\s*/, '').trim();
  if (withoutStar.includes(':')) {
    return withoutStar.slice(withoutStar.lastIndexOf(':') + 1).trim();
  }
  return withoutStar;
}

function numericDisplayNumber(value: string): number {
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY;
}

export function guideFromLiveListings(
  channels: readonly LiveChannelRef[],
  programs: readonly LiveProgrammeRef[],
  nowMs: number,
): XmltvGuide | null {
  if (channels.length === 0) {
    return null;
  }

  const sortedChannels = [...channels].sort((left, right) => {
    const numberDifference =
      numericDisplayNumber(left.displayNumber) -
      numericDisplayNumber(right.displayNumber);
    if (numberDifference !== 0) {
      return numberDifference;
    }
    return cleanLiveName(left.displayName).localeCompare(
      cleanLiveName(right.displayName),
    );
  });

  const programsByChannel = new Map<string, LiveProgrammeRef[]>();
  for (const program of programs) {
    if (program.endMs <= program.startMs) {
      continue;
    }
    const channelPrograms = programsByChannel.get(program.channelId) ?? [];
    channelPrograms.push(program);
    programsByChannel.set(program.channelId, channelPrograms);
  }

  const guideChannels: GuideChannel[] = [];
  let earliestMs = Number.POSITIVE_INFINITY;
  let latestMs = Number.NEGATIVE_INFINITY;
  const countByType = new Map<ChannelType, number>();

  for (const channel of sortedChannels) {
    const name = cleanLiveName(channel.displayName) || channel.displayName;
    const providerId =
      channel.internalProviderId?.replace(/^xmltv:/i, '') ?? '';
    const type = classifyChannel(providerId);
    const channelPrograms: GuideProgram[] = [];
    const livePrograms = programsByChannel.get(channel.id) ?? [];
    livePrograms.sort((left, right) => left.startMs - right.startMs);

    for (const program of livePrograms) {
      channelPrograms.push({
        id: `live-${channel.id}-${program.startMs}`,
        channelId: `live:${channel.id}`,
        title: program.title.trim() !== '' ? program.title : name,
        description: program.description,
        genre: program.genre,
        startMs: program.startMs,
        endMs: program.endMs,
      });
      earliestMs = Math.min(earliestMs, program.startMs);
      latestMs = Math.max(latestMs, program.endMs);
    }

    if (channelPrograms.length === 0) {
      const startMs = broadcastDayStart(nowMs);
      const endMs = startMs + DAY_MS;
      channelPrograms.push({
        id: `live-${channel.id}-${startMs}`,
        channelId: `live:${channel.id}`,
        title: name,
        description: '',
        genre: '',
        startMs,
        endMs,
      });
      earliestMs = Math.min(earliestMs, startMs);
      latestMs = Math.max(latestMs, endMs);
    }

    countByType.set(type, (countByType.get(type) ?? 0) + 1);
    guideChannels.push({
      id: `live:${channel.id}`,
      name,
      type,
      number: channel.displayNumber,
      programs: channelPrograms,
      liveInputId: channel.inputId,
      liveChannelId: channel.id,
    });
  }

  const channelTypes: ChannelType[] = ([
    'GR',
    'BS',
    'CS',
    'SKY',
    'BS4K',
  ] as ChannelType[]).filter(
    type => (countByType.get(type) ?? 0) > 0,
  );

  return {
    channels: guideChannels,
    earliestMs: Number.isFinite(earliestMs) ? earliestMs : broadcastDayStart(nowMs),
    latestMs:
      Number.isFinite(latestMs)
        ? latestMs
        : broadcastDayStart(nowMs) + DAY_MS,
    channelTypes,
  };
}
