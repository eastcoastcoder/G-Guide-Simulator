import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';

import type { LivePreviewStatus } from '../liveChannels';
import type { LiveChannelRef, PlaylistIdentity } from '../liveMatch';
import type { StreamFault } from '../streamFault';
import * as liveChannels from '../liveChannels';
import {
  loadLivePreviewEnabled,
  loadPlaybackSource,
  saveLivePreviewEnabled,
  savePlaybackSource,
  type PlaybackSource,
} from '../sources';

export interface LivePlaybackController {
  liveRows: LiveChannelRef[];
  setLiveRows: Dispatch<SetStateAction<LiveChannelRef[]>>;
  playlistIdentities: PlaylistIdentity[];
  setPlaylistIdentities: Dispatch<SetStateAction<PlaylistIdentity[]>>;
  liveStatus: LivePreviewStatus;
  setLiveStatus: Dispatch<SetStateAction<LivePreviewStatus>>;
  streamUnavailable: boolean;
  setStreamUnavailable: Dispatch<SetStateAction<boolean>>;
  streamFault: StreamFault | null;
  setStreamFault: Dispatch<SetStateAction<StreamFault | null>>;
  playlistFault: StreamFault | null;
  setPlaylistFault: Dispatch<SetStateAction<StreamFault | null>>;
  livePreviewEnabled: boolean;
  setLivePreviewEnabled: Dispatch<SetStateAction<boolean>>;
  playbackSource: PlaybackSource;
  setPlaybackSource: Dispatch<SetStateAction<PlaybackSource>>;
  playbackActive: boolean;
  setPlaybackActive: Dispatch<SetStateAction<boolean>>;
  tuneTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  toggleLivePreview: () => Promise<boolean>;
  togglePlaybackSource: () => Promise<PlaybackSource>;
}

export default function useGuideLivePlayback(): LivePlaybackController {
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
  const livePreviewDirtyRef = useRef(false);
  const playbackSourceDirtyRef = useRef(false);
  const tuneTimerRef =
    useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadLivePreviewEnabled()
      .then(enabled => {
        if (!cancelled && !livePreviewDirtyRef.current) {
          setLivePreviewEnabled(enabled);
        }
      })
      .catch(() => undefined);
    loadPlaybackSource()
      .then(source => {
        if (!cancelled && !playbackSourceDirtyRef.current) {
          setPlaybackSource(source);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleLivePreview = useCallback(async (): Promise<boolean> => {
    const next = !livePreviewEnabled;
    livePreviewDirtyRef.current = true;
    setLivePreviewEnabled(next);
    if (!next) {
      setPlaybackActive(false);
      liveChannels.stop();
    }
    await saveLivePreviewEnabled(next);
    return next;
  }, [livePreviewEnabled]);

  const togglePlaybackSource = useCallback(async (): Promise<PlaybackSource> => {
    const next: PlaybackSource =
      playbackSource === 'iptv' ? 'live' : 'iptv';
    playbackSourceDirtyRef.current = true;
    if (tuneTimerRef.current !== null) {
      clearTimeout(tuneTimerRef.current);
      tuneTimerRef.current = null;
    }
    liveChannels.stop();
    setPlaybackSource(next);
    setStreamUnavailable(false);
    await savePlaybackSource(next);
    return next;
  }, [playbackSource]);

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
    tuneTimerRef,
    toggleLivePreview,
    togglePlaybackSource,
  };
}
