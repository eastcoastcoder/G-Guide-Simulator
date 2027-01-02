export interface PlaylistIdentity {
  tvgId?: string;
  tvgName?: string;
  tvgChno?: string;
  tvgLogo?: string;
  title: string;
  streamUrl?: string;
}

export interface LiveChannelRef {
  id: string;
  inputId: string;
  displayName: string;
  displayNumber: string;
  internalProviderId?: string;
}

export interface GuideChannelIdentity {
  id: string;
  name: string;
  number: string;
  serviceNumber?: string;
}

export type PlaybackTarget =
  | { kind: 'stream'; url: string }
  | { kind: 'live'; inputId: string; channelId: string };

export interface PlaybackChannelIdentity extends GuideChannelIdentity {
  liveInputId?: string;
  liveChannelId?: string;
}

export function playbackTarget(
  channel: PlaybackChannelIdentity,
  source: 'iptv' | 'live',
  identities: PlaylistIdentity[],
  rows: LiveChannelRef[],
): PlaybackTarget | null {
  if (source === 'iptv') {
    const url = matchPlaylistStream(channel, identities);
    return url === null ? null : { kind: 'stream', url };
  }
  if (
    channel.liveInputId !== undefined &&
    channel.liveChannelId !== undefined
  ) {
    return {
      kind: 'live',
      inputId: channel.liveInputId,
      channelId: channel.liveChannelId,
    };
  }
  const match = matchLiveChannel(channel, identities, rows);
  if (match === null) {
    return null;
  }
  return {
    kind: 'live',
    inputId: match.inputId,
    channelId: match.id,
  };
}

const TVIRL_PREFIX = 'by.stari4ek.tvirl/';

function normalize(value: string): string {
  let normalized = value.normalize('NFKC').trim().toLocaleLowerCase();
  normalized = normalized.replace(/^\*/, '').trim();
  normalized = normalized.replace(/\s+/g, ' ');
  return normalized;
}

function normalizeChannelId(value: string | null | undefined): string {
  return typeof value === 'string'
    ? normalize(value.replace(/^xmltv:/i, ''))
    : '';
}

function namesMatch(left: string, right: string): boolean {
  const a = normalize(left);
  const b = normalize(right);
  if (a === '' || b === '') {
    return false;
  }
  if (a === b) {
    return true;
  }
  const aAfterColon = a.includes(':') ? a.slice(a.lastIndexOf(':') + 1).trim() : '';
  const bAfterColon = b.includes(':') ? b.slice(b.lastIndexOf(':') + 1).trim() : '';
  return (
    (aAfterColon !== '' && aAfterColon === b) ||
    (bAfterColon !== '' && bAfterColon === a) ||
    (aAfterColon !== '' && bAfterColon !== '' && aAfterColon === bAfterColon)
  );
}

function playlistAttributes(line: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const pattern = /([A-Za-z0-9_-]+)\s*=\s*"([^"]*)"|([A-Za-z0-9_-]+)\s*=\s*([^\s]+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(line)) !== null) {
    const key = (match[1] ?? match[3]).toLowerCase();
    const value = match[2] ?? match[4] ?? '';
    attributes[key] = value.trim();
  }
  return attributes;
}

export function parsePlaylistIdentities(m3u: string): PlaylistIdentity[] {
  const identities: PlaylistIdentity[] = [];
  const lines = m3u.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const rawLine = lines[index];
    const line = rawLine.trim();
    if (!line.startsWith('#EXTINF')) {
      continue;
    }
    const comma = line.indexOf(',');
    if (comma < 0) {
      continue;
    }
    const header = line.slice(0, comma);
    const title = line.slice(comma + 1).trim();
    if (title === '') {
      continue;
    }
    const attributes = playlistAttributes(header);
    let streamUrl: string | undefined;
    for (let nextIndex = index + 1; nextIndex < lines.length; nextIndex += 1) {
      const candidate = lines[nextIndex].trim();
      if (candidate === '') {
        continue;
      }
      if (candidate.startsWith('#')) {
        continue;
      }
      streamUrl = candidate;
      index = nextIndex;
      break;
    }
    identities.push({
      tvgId: attributes['tvg-id'] || undefined,
      tvgName: attributes['tvg-name'] || undefined,
      tvgChno: attributes['tvg-chno'] || undefined,
      tvgLogo: /^https?:\/\//i.test(attributes['tvg-logo'] ?? '')
        ? attributes['tvg-logo'].trim()
        : undefined,
      title,
      streamUrl,
    });
  }
  return identities;
}

function playableStreamUrl(value: string | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

export function matchPlaylistStream(
  guide: GuideChannelIdentity,
  playlist: PlaylistIdentity[],
): string | null {
  const guideId = normalizeChannelId(guide.id);

  for (const identity of playlist) {
    if (
      guideId !== '' &&
      identity.tvgId !== undefined &&
      normalizeChannelId(identity.tvgId) === guideId
    ) {
      const streamUrl = playableStreamUrl(identity.streamUrl);
      if (streamUrl !== null) {
        return streamUrl;
      }
    }
  }

  for (const identity of playlist) {
    if (
      namesMatch(identity.title, guide.name) ||
      (identity.tvgName !== undefined &&
        namesMatch(identity.tvgName, guide.name))
    ) {
      const streamUrl = playableStreamUrl(identity.streamUrl);
      if (streamUrl !== null) {
        return streamUrl;
      }
    }
  }

  const serviceNumber = (guide.serviceNumber ?? guide.number).trim();
  for (const identity of playlist) {
    if (
      identity.tvgChno !== undefined &&
      (identity.tvgChno.trim() === serviceNumber ||
        identity.tvgChno.trim() === guide.number.trim())
    ) {
      const streamUrl = playableStreamUrl(identity.streamUrl);
      if (streamUrl !== null) {
        return streamUrl;
      }
    }
  }
  return null;
}

export function parsePlaylistEpgUrl(m3u: string): string | null {
  const firstLine = m3u.split(/\r?\n/, 1)[0]?.trim() ?? '';
  if (!/^#EXTM3U\b/i.test(firstLine)) {
    return null;
  }
  const attributes = playlistAttributes(firstLine);
  for (const attribute of ['url-tvg', 'x-tvg-url', 'tvg-url']) {
    const value = attributes[attribute];
    if (typeof value !== 'string' || value === '') {
      continue;
    }
    const url = value
      .split(',')
      .map(part => part.trim())
      .find(part => /^https?:\/\//i.test(part));
    if (url !== undefined) {
      return url;
    }
  }
  return null;
}

export function matchLiveChannel(
  guide: GuideChannelIdentity,
  playlist: PlaylistIdentity[],
  live: LiveChannelRef[],
): LiveChannelRef | null {
  const liveRows = live.filter(channel =>
    channel.inputId.startsWith(TVIRL_PREFIX),
  );
  if (liveRows.length === 0) {
    return null;
  }

  const guideId = normalizeChannelId(guide.id);
  const playlistMatches = playlist.filter(identity =>
    guideId !== '' &&
    identity.tvgId !== undefined &&
    normalizeChannelId(identity.tvgId) === guideId,
  );

  const providerIdMatch = liveRows.find(channel =>
    guideId !== '' &&
    channel.internalProviderId !== undefined &&
    normalizeChannelId(channel.internalProviderId) === guideId,
  );
  if (providerIdMatch !== undefined) {
    return providerIdMatch;
  }

  for (const playlistMatch of playlistMatches) {
    for (const liveChannel of liveRows) {
      if (
        namesMatch(liveChannel.displayName, playlistMatch.title) ||
        (playlistMatch.tvgName !== undefined &&
          namesMatch(liveChannel.displayName, playlistMatch.tvgName))
      ) {
        return liveChannel;
      }
    }
  }
  for (const playlistMatch of playlistMatches) {
    if (playlistMatch.tvgChno === undefined) {
      continue;
    }
    const chno = playlistMatch.tvgChno.trim();
    const hit = liveRows.find(channel => channel.displayNumber.trim() === chno);
    if (hit !== undefined) {
      return hit;
    }
  }

  for (const liveChannel of liveRows) {
    if (namesMatch(liveChannel.displayName, guide.name)) {
      return liveChannel;
    }
  }

  const serviceNumber = guide.serviceNumber ?? guide.number;
  const tailMatch = typeof guide.id === 'string' ? guide.id.match(/(\d+)$/) : null;
  const threeDigitTail =
    tailMatch && tailMatch[1].length >= 3
      ? tailMatch[1].slice(-3)
      : serviceNumber.padStart(3, '0');
  for (const liveChannel of liveRows) {
    if (
      liveChannel.displayNumber.trim() === threeDigitTail ||
      liveChannel.displayNumber.trim() === guide.number
    ) {
      return liveChannel;
    }
  }
  return null;
}
