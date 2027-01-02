import { useState } from 'react';

import type { LivePreviewStatus } from '../liveChannels';
import type { LiveChannelRef, PlaylistIdentity } from '../liveMatch';
import type { StreamFault } from '../streamFault';
import type { PlaybackSource } from '../sources';

export default function useLivePlayback() {
  const [liveRows, setLiveRows] = useState<LiveChannelRef[]>([]);
  const [playlistIdentities, setPlaylistIdentities] =
    useState<PlaylistIdentity[]>([]);
  const [liveStatus, setLiveStatus] =
    useState<LivePreviewStatus>('unavailable');
  const [streamUnavailable, setStreamUnavailable] = useState(false);
  const [streamFault, setStreamFault] =
    useState<StreamFault | null>(null);
  const [playlistFault, setPlaylistFault] =
    useState<StreamFault | null>(null);
  const [livePreviewEnabled, setLivePreviewEnabled] = useState(true);
  const [playbackSource, setPlaybackSource] =
    useState<PlaybackSource>('iptv');
  const [playbackActive, setPlaybackActive] = useState(false);

  return {
    liveRows,
    setLiveRows,
    playlistIdentities,
    setPlaylistIdentities,
    liveStatus,
    setLiveStatus,
    streamUnavailable,
    setStreamUnavailable,
    streamFault,
    setStreamFault,
    playlistFault,
    setPlaylistFault,
    livePreviewEnabled,
    setLivePreviewEnabled,
    playbackSource,
    setPlaybackSource,
    playbackActive,
    setPlaybackActive,
  };
}
