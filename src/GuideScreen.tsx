import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AppState,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  UIManager,
  View,
  findNodeHandle,
  useWindowDimensions,
  useTVEventHandler,
  type HWEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  broadcastDayStart,
  formatBannerDate,
  formatClock,
  formatDayTab,
  formatHeaderStamp,
  hourMarks,
  listBroadcastDays,
  timeOffsetY,
} from './guideTime';
import {
  CHANNEL_HEADER_HEIGHT,
  DAY_MS,
  MAX_CHANNEL_WIDTH,
  MIN_CHANNEL_WIDTH,
  MIN_HOUR_HEIGHT,
  TARGET_VISIBLE_CHANNELS,
  TIME_SCALE_WIDTH,
  VISIBLE_HOURS,
  chrome,
  colors,
} from './theme';
import {
  loadFocusCursorEnabled,
  loadLivePreviewEnabled,
  loadPlaybackSource,
  loadSources,
  loadCachedGuide,
  playlistProblem,
  saveCachedGuide,
  saveFocusCursorEnabled,
  saveLivePreviewEnabled,
  savePlaybackSource,
  saveSources,
  type PlaybackSource,
} from './sources';
import { copy, type UiLanguage } from './copy';
import {
  fetchXmltvGuide,
  parseXmltv,
  type ChannelType,
  type GuideChannel,
  type GuideProgram,
  type XmltvDownloadProgress,
  type XmltvGuide,
} from './xmltv';
import { translateTextsToEnglish } from './translation';
import * as liveChannels from './liveChannels';
import type { LivePreviewStatus } from './liveChannels';
import {
  matchLiveChannel,
  matchPlaylistStream,
  parsePlaylistIdentities,
  type LiveChannelRef,
  type PlaylistIdentity,
} from './liveMatch';
import {
  detectSetupPlaylist,
  getSetupServerUrl,
  subscribeSetupServerSave,
} from './setupServer';
import GuideGrid from './components/GuideGrid';
import Text from './components/GuideText';
import ProgramBanner from './components/ProgramBanner';
import GuideSettingsModal from './components/GuideSettingsModal';
import ProgramInfoModal from './components/ProgramInfoModal';
import { channelLabels } from './guidePresentation';
import {playbackBannerModel} from './playbackBanner';
import {stepChannel} from './channelStep';
import {
  previewProgramId,
  type AiringColumn,
} from './selectedProgram';
import {guideFromLiveListings} from './liveGuide';
import {
  formatStreamFault,
  isNetworkErrorCode,
  type StreamFault,
} from './streamFault';

type TranslationStatus =
  | { kind: 'translating'; textCount: number }
  | { kind: 'complete'; textCount: number }
  | { kind: 'not-needed' }
  | { kind: 'partial'; failedCount: number }
  | { kind: 'failed' };

const TRANSLATION_TOAST_MS = 4000;

function translationToastMessage(
  status: TranslationStatus,
  language: UiLanguage,
): string {
  const strings = copy(language);
  switch (status.kind) {
    case 'translating':
      return strings.translationProgress(status.textCount);
    case 'complete':
      return strings.translationComplete(status.textCount);
    case 'not-needed':
      return strings.translationNotNeeded;
    case 'partial':
      return strings.translationFailure(status.failedCount);
    case 'failed':
      return strings.translationFailed;
  }
}

interface GuideActions {
  previousDay: () => void;
  nextDay: () => void;
  jumpToNow: () => void;
  cycleChannelType: () => void;
}

function playbackTarget(
  channel: GuideChannel,
  source: PlaybackSource,
  identities: PlaylistIdentity[],
  rows: LiveChannelRef[],
):
  | {kind: 'stream'; url: string}
  | {kind: 'live'; inputId: string; channelId: string}
  | null {
  const identity = {
    id: channel.id,
    name: channel.name,
    number: channel.number,
    serviceNumber: channelLabels(channel).service,
  };
  if (source === 'iptv') {
    const url = matchPlaylistStream(identity, identities);
    return url === null ? null : {kind: 'stream', url};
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
  const match = matchLiveChannel(identity, identities, rows);
  if (match === null) {
    return null;
  }
  return {
    kind: 'live',
    inputId: match.inputId,
    channelId: match.id,
  };
}

function airingColumns(
  source: readonly {
    channel: {id: string};
    programs: readonly {program: AiringColumn['programs'][number]}[];
  }[],
): AiringColumn[] {
  return source.map(column => ({
    channelId: column.channel.id,
    programs: column.programs.map(item => item.program),
  }));
}

function GuideLoadingProgress({
  language,
  progress,
}: {
  language: UiLanguage;
  progress: XmltvDownloadProgress | null;
}) {
  const totalBytes = progress?.totalBytes;
  const percent =
    progress === null ||
    totalBytes === null ||
    totalBytes === undefined ||
    totalBytes <= 0
      ? null
      : Math.min(100, Math.floor((progress.loadedBytes / totalBytes) * 100));
  return (
    <>
      <View
        testID="guide-loading-progress"
        accessibilityRole="progressbar"
        accessibilityValue={
          percent === null ? undefined : { min: 0, max: 100, now: percent }
        }
        style={styles.loadingProgressTrack}
      >
        <View
          style={[
            styles.loadingProgressSegment,
            { width: `${percent ?? 0}%` },
          ]}
        />
      </View>
      <Text style={styles.loadingProgressLabel}>
        {percent !== null
          ? copy(language).loadingProgress(percent)
          : progress !== null
          ? copy(language).loadingBytes(
              Math.ceil(progress.loadedBytes / 1024),
            )
          : copy(language).loadingBody}
      </Text>
    </>
  );
}

export default function GuideScreen() {
  const insets = useSafeAreaInsets();
  const windowDimensions = useWindowDimensions();
  const [url, setUrl] = useState('');
  const [playlistUrl, setPlaylistUrl] = useState('');
  const [setupUrl, setSetupUrl] = useState<string | null>(null);
  const [language, setLanguage] = useState<UiLanguage>('Japanese');
  const [guide, setGuide] = useState<XmltvGuide | null>(null);
  const [channelType, setChannelType] = useState<ChannelType | null>(null);
  const [dayStart, setDayStart] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [xmltvProgress, setXmltvProgress] =
    useState<XmltvDownloadProgress | null>(null);
  const [initialLoadSettled, setInitialLoadSettled] = useState(false);
  const [bootLoading, setBootLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [translationStatus, setTranslationStatus] =
    useState<TranslationStatus | null>(null);
  const [translationRetry, setTranslationRetry] = useState(0);

  useEffect(() => {
    if (translationStatus === null) {
      return;
    }
    const timer = setTimeout(() => {
      setTranslationStatus(null);
    }, TRANSLATION_TOAST_MS);
    return () => clearTimeout(timer);
  }, [translationStatus]);
  const [focused, setFocused] = useState<GuideProgram | null>(null);
  const [selectedPreviewChannelId, setSelectedPreviewChannelId] = useState<
    string | null
  >(null);
  const [infoProgram, setInfoProgram] = useState<{
    program: GuideProgram;
    channelName: string;
  } | null>(null);
  const [gridSize, setGridSize] = useState({ width: 0, height: 0 });
  const [viewportScrollX, setViewportScrollX] = useState(0);
  const [viewportScrollY, setViewportScrollY] = useState(0);
  const clockOffsetRef = useRef(0);
  const [now, setNow] = useState(() => Date.now() + clockOffsetRef.current);
  const [preferredToken, setPreferredToken] = useState<string | null>(null);
  const [scrollToken, setScrollToken] = useState(0);
  const [liveRows, setLiveRows] = useState<LiveChannelRef[]>([]);
  const [playlistIdentities, setPlaylistIdentities] = useState<
    PlaylistIdentity[]
  >([]);
  const [liveStatus, setLiveStatus] =
    useState<LivePreviewStatus>('unavailable');
  const [streamUnavailable, setStreamUnavailable] = useState(false);
  const [streamFault, setStreamFault] = useState<StreamFault | null>(null);
  const [playlistFault, setPlaylistFault] = useState<StreamFault | null>(null);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [topControlsPreferred, setTopControlsPreferred] = useState(false);
  const [focusCursorEnabled, setFocusCursorEnabled] = useState(true);
  const [livePreviewEnabled, setLivePreviewEnabled] = useState(true);
  const [playbackSource, setPlaybackSource] =
    useState<PlaybackSource>('iptv');
  const [playbackActive, setPlaybackActive] = useState(false);
  const [focusCursorPosition, setFocusCursorPosition] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const screenRef = useRef<View>(null);
  const focusCursorDirty = useRef(false);
  const livePreviewDirty = useRef(false);
  const playbackSourceDirty = useRef(false);
  const previewRef = useRef<View>(null);
  const epgFocusEngagedRef = useRef(false);
  const tuneTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealFrame = useRef<number | null>(null);
  const lastMatchedRef = useRef<LiveChannelRef | null>(null);
  const lastStreamUrlRef = useRef<string | null>(null);
  const selectedPreviewChannelIdRef = useRef<string | null>(null);
  const playbackActiveRef = useRef(false);
  const airingInfoVisibleRef = useRef(false);
  const hideAiringInfoRef = useRef(() => {});
  const showAiringInfoRef = useRef<
    (channel: GuideChannel, program: GuideProgram | null) => void
  >(() => {});
  const playbackInfoVisibleRef = useRef(false);
  const playbackInfoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const fullscreenSelectAtRef = useRef(0);
  const hidePlaybackInfoRef = useRef(() => {});
  const showPlaybackInfoRef = useRef<
    (channel: GuideChannel, program: GuideProgram | null) => void
  >(() => {});
  const handleFullscreenSelectRef = useRef(() => {});
  const guideRef = useRef<XmltvGuide | null>(null);
  const settingsVisibleRef = useRef(false);
  const infoProgramRef = useRef<{
    program: GuideProgram;
    channelName: string;
  } | null>(null);
  const topControlsPreferredRef = useRef(false);
  const settingsButtonRef = useRef<View>(null);
  const selectedDayRef = useRef<View>(null);

  const bodyRef = useRef<ScrollView>(null);
  const timeLeftRef = useRef<ScrollView>(null);
  const timeRightRef = useRef<ScrollView>(null);
  const horizontalRef = useRef<ScrollView>(null);
  const urlRef = useRef<TextInput>(null);
  const guideFetchController = useRef<AbortController | null>(null);
  const urlDirty = useRef(false);
  const playlistDirty = useRef(false);
  const lastFetchedXml = useRef<string | null>(null);
  const displayedXmlRef = useRef<string | null>(null);
  const loadGeneration = useRef(0);
  const translationXml = useRef<string | null>(null);
  const translationBaseGuide = useRef<XmltvGuide | null>(null);
  const translations = useRef(new Map<string, string>());
  const translationQueue = useRef(new Set<string>());
  const requestedTranslations = useRef(new Set<string>());
  const translationRunning = useRef(false);
  const translationRetryTimer = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const deferredTranslations = useRef(new Set<string>());
  const translatedTextCount = useRef(0);
  const failedTranslationCount = useRef(0);
  const scrollX = useRef(0);
  const scrollY = useRef(0);
  const actions = useRef<GuideActions>({
    previousDay: () => undefined,
    nextDay: () => undefined,
    jumpToNow: () => undefined,
    cycleChannelType: () => undefined,
  });

  guideRef.current = guide;
  settingsVisibleRef.current = settingsVisible;
  infoProgramRef.current = infoProgram;
  topControlsPreferredRef.current = topControlsPreferred;
  playbackActiveRef.current = playbackActive;
  const playbackSourceRef = useRef(playbackSource);
  playbackSourceRef.current = playbackSource;
  const playlistIdentitiesRef = useRef(playlistIdentities);
  playlistIdentitiesRef.current = playlistIdentities;
  const liveRowsRef = useRef(liveRows);
  liveRowsRef.current = liveRows;
  const languageRef = useRef(language);
  languageRef.current = language;

  function currentGuideTime(): number {
    return Date.now() + clockOffsetRef.current;
  }

  function clearTranslationRetry(): void {
    if (translationRetryTimer.current !== null) {
      clearTimeout(translationRetryTimer.current);
      translationRetryTimer.current = null;
    }
    deferredTranslations.current.clear();
  }

  const days = useMemo(
    () =>
      guide === null ? [] : listBroadcastDays(guide.earliestMs, guide.latestMs),
    [guide],
  );

  const columns = useMemo(() => {
    if (guide === null || channelType === null) {
      return [];
    }
    return guide.channels.filter(channel => channel.type === channelType);
  }, [guide, channelType]);

  const programViewport = Math.max(0, gridSize.height - CHANNEL_HEADER_HEIGHT);
  const trackWidth = Math.max(0, gridSize.width - TIME_SCALE_WIDTH * 2);
  const hourHeight = Math.max(
    MIN_HOUR_HEIGHT,
    programViewport > 0 ? programViewport / VISIBLE_HOURS : MIN_HOUR_HEIGHT,
  );
  const fittedColumn =
    trackWidth > 0 ? trackWidth / TARGET_VISIBLE_CHANNELS : MIN_CHANNEL_WIDTH;
  const columnWidth = Math.min(
    MAX_CHANNEL_WIDTH,
    Math.max(MIN_CHANNEL_WIDTH, fittedColumn),
  );
  const gridContentHeight = 24 * hourHeight;

  const laidOut = useMemo(() => {
    if (dayStart === null) {
      return [];
    }
    const dayEnd = dayStart + DAY_MS;
    return columns.map(channel => ({
      channel,
      programs: channel.programs
        .filter(program => program.endMs > dayStart && program.startMs < dayEnd)
        .map(program => ({
          program,
          top: timeOffsetY(program.startMs, dayStart, hourHeight),
          height:
            ((program.endMs - program.startMs) / (60 * 60 * 1000)) * hourHeight,
        })),
    }));
  }, [columns, dayStart, hourHeight]);
  const columnsRef = useRef(columns);
  columnsRef.current = columns;
  const laidOutRef = useRef(laidOut);
  laidOutRef.current = laidOut;

  const renderedLaidOut = useMemo(() => {
    if (laidOut.length === 0) {
      return [];
    }
    const horizontalBuffer = columnWidth;
    const firstX = Math.max(0, viewportScrollX - horizontalBuffer);
    const lastX = viewportScrollX + trackWidth + horizontalBuffer;
    const firstColumn = Math.floor(firstX / columnWidth);
    const lastColumn = Math.ceil(lastX / columnWidth);
    const verticalBuffer = hourHeight * 2;
    const firstY = Math.max(0, viewportScrollY - verticalBuffer);
    const lastY = viewportScrollY + programViewport + verticalBuffer;

    return laidOut
      .map((column, columnIndex) => ({ column, columnIndex }))
      .filter(
        ({ columnIndex }) =>
          columnIndex >= firstColumn && columnIndex <= lastColumn,
      )
      .map(({ column, columnIndex }) => ({
        ...column,
        columnIndex,
        programs: column.programs.filter(
          item =>
            (item.top + item.height >= firstY && item.top <= lastY) ||
            (item.program.startMs <= now && item.program.endMs > now),
        ),
      }));
  }, [
    laidOut,
    columnWidth,
    trackWidth,
    viewportScrollX,
    viewportScrollY,
    programViewport,
    hourHeight,
    now,
  ]);

  useEffect(() => {
    if (
      language !== 'English' ||
      guide === null ||
      translationXml.current === null
    ) {
      return;
    }

    const visibleTexts = new Set<string>();
    for (const column of renderedLaidOut) {
      const columnLeft = column.columnIndex * columnWidth;
      if (
        columnLeft >= viewportScrollX + trackWidth ||
        columnLeft + columnWidth <= viewportScrollX
      ) {
        continue;
      }
      visibleTexts.add(column.channel.name);
      for (const item of column.programs) {
        if (
          item.top + item.height < viewportScrollY ||
          item.top > viewportScrollY + programViewport
        ) {
          continue;
        }
        visibleTexts.add(item.program.title);
        if (item.height >= 88 && item.program.description !== '') {
          visibleTexts.add(item.program.description);
        }
      }
    }
    if (infoProgram !== null) {
      visibleTexts.add(infoProgram.program.title);
      visibleTexts.add(infoProgram.program.description);
    }

    translationQueue.current.clear();
    for (const text of visibleTexts) {
      if (
        /[\u3040-\u30ff\u3400-\u9fff]/.test(text) &&
        !translations.current.has(text) &&
        !requestedTranslations.current.has(text)
      ) {
        translationQueue.current.add(text);
      }
    }
    if (translationQueue.current.size === 0 || translationRunning.current) {
      return;
    }

    translationRunning.current = true;
    (async () => {
      let translatedGeneration: number | null = null;
      try {
        while (translationQueue.current.size > 0) {
          const batch = [...translationQueue.current];
          translationQueue.current.clear();
          const generation = loadGeneration.current;
          const xml = translationXml.current;
          if (xml === null) {
            break;
          }
          batch.forEach(text => requestedTranslations.current.add(text));
          setTranslationStatus({
            kind: 'translating',
            textCount: batch.length,
          });
          try {
            const result = await translateTextsToEnglish(batch);
            if (generation !== loadGeneration.current) {
              continue;
            }
            for (const [source, translated] of result.translations) {
              if (!translations.current.has(source)) {
                translatedTextCount.current += 1;
              }
              translations.current.set(source, translated);
            }
            failedTranslationCount.current += result.failedCount;
            for (const source of result.failedTexts) {
              requestedTranslations.current.delete(source);
            }
            if (result.deferredTexts.length > 0) {
              result.deferredTexts.forEach(source =>
                deferredTranslations.current.add(source),
              );
              if (
                translationRetryTimer.current === null &&
                result.retryAfterMs !== undefined
              ) {
                translationRetryTimer.current = setTimeout(() => {
                  translationRetryTimer.current = null;
                  if (generation !== loadGeneration.current) {
                    deferredTranslations.current.clear();
                    return;
                  }
                  deferredTranslations.current.forEach(source =>
                    requestedTranslations.current.delete(source),
                  );
                  deferredTranslations.current.clear();
                  setTranslationRetry(retry => retry + 1);
                }, Math.min(result.retryAfterMs, 2_147_483_647));
              }
            }

            const base = translationBaseGuide.current;
            if (base !== null && result.translations.size > 0) {
              translatedGeneration = generation;
            }
            setTranslationStatus(
              result.deferredTexts.length > 0 &&
                failedTranslationCount.current === 0
                ? null
                : failedTranslationCount.current > 0
                ? {
                    kind: 'partial',
                    failedCount: failedTranslationCount.current,
                  }
                : {
                    kind: 'complete',
                    textCount: translatedTextCount.current,
                  },
            );
          } catch (error) {
            if (generation === loadGeneration.current) {
              console.error(
                '[translation] EPG translation batch failed.',
                error,
              );
              failedTranslationCount.current += batch.length;
              batch.forEach(text => requestedTranslations.current.delete(text));
              setTranslationStatus({ kind: 'failed' });
            }
          }
        }
        if (
          translatedGeneration === loadGeneration.current &&
          translationBaseGuide.current !== null
        ) {
          const base = translationBaseGuide.current;
          const next: XmltvGuide = {
            ...base,
            channels: base.channels.map(channel => ({
              ...channel,
              name: translations.current.get(channel.name) ?? channel.name,
              programs: channel.programs.map(program => ({
                ...program,
                title: translations.current.get(program.title) ?? program.title,
                description:
                  translations.current.get(program.description) ??
                  program.description,
                genre: translations.current.get(program.genre) ?? program.genre,
              })),
            })),
          };
          setGuide(next);
          setFocused(current => {
            if (current === null) {
              return null;
            }
            return (
              next.channels
                .flatMap(channel => channel.programs)
                .find(program => program.id === current.id) ?? current
            );
          });
        }
      } finally {
        translationRunning.current = false;
      }
    })().catch(error => {
      console.error('[translation] EPG translation runner failed.', error);
      setTranslationStatus(current =>
        current?.kind === 'translating' ? { kind: 'failed' } : current,
      );
    });
  }, [
    language,
    guide,
    renderedLaidOut,
    columnWidth,
    viewportScrollX,
    trackWidth,
    viewportScrollY,
    programViewport,
    infoProgram,
    translationRetry,
  ]);

  const onAirEntry = useMemo(() => {
    for (const column of laidOut) {
      const current = column.programs.find(
        item => item.program.startMs <= now && item.program.endMs > now,
      );
      if (current !== undefined) {
        return { channel: column.channel, program: current.program };
      }
    }
    return null;
  }, [laidOut, now]);

  const onAir = onAirEntry?.program ?? null;
  const bannerProgram = focused ?? onAir;
  const highlightedId = focused?.id ?? onAir?.id ?? null;
  const selectedPreviewColumn =
    selectedPreviewChannelId === null
      ? null
      : laidOut.find(column => column.channel.id === selectedPreviewChannelId)
          ?.channel ?? null;
  const previewColumn =
    selectedPreviewColumn ?? onAirEntry?.channel ?? laidOut[0]?.channel ?? null;
  const showingProgramId = previewProgramId(
    airingColumns(laidOut),
    selectedPreviewChannelId,
    now,
  );

  const previewLiveMatch = useMemo(() => {
    if (playbackSource !== 'live' || previewColumn === null) {
      return null;
    }
    const labels = channelLabels(previewColumn);
    return matchLiveChannel(
      {
        id: previewColumn.id,
        name: previewColumn.name,
        number: previewColumn.number,
        serviceNumber: labels.service,
      },
      playlistIdentities,
      liveRows,
    );
  }, [playbackSource, previewColumn, playlistIdentities, liveRows]);

  const previewStreamUrl = useMemo(() => {
    if (playbackSource !== 'iptv' || previewColumn === null) {
      return null;
    }
    const labels = channelLabels(previewColumn);
    return matchPlaylistStream(
      {
        id: previewColumn.id,
        name: previewColumn.name,
        number: previewColumn.number,
        serviceNumber: labels.service,
      },
      playlistIdentities,
    );
  }, [playbackSource, previewColumn, playlistIdentities]);

  const previewMatch = useMemo(() => {
    if (playbackSource === 'iptv') {
      return previewStreamUrl;
    }
    if (previewColumn === null) {
      return null;
    }
    return previewLiveMatch;
  }, [playbackSource, previewColumn, previewStreamUrl, previewLiveMatch]);

  useEffect(() => {
    if (
      !livePreviewEnabled ||
      playbackActiveRef.current
    ) {
      return;
    }
    if (tuneTimer.current !== null) {
      clearTimeout(tuneTimer.current);
    }
    if (previewMatch === null) {
      lastMatchedRef.current = null;
      lastStreamUrlRef.current = null;
      return;
    }
    tuneTimer.current = setTimeout(() => {
      if (playbackSource === 'iptv') {
        if (typeof previewMatch !== 'string') {
          return;
        }
        if (lastStreamUrlRef.current === previewMatch) {
          return;
        }
        lastStreamUrlRef.current = previewMatch;
        liveChannels.playStream(previewMatch);
      } else {
        if (typeof previewMatch === 'string') {
          return;
        }
        const lastMatched = lastMatchedRef.current;
        if (
          lastMatched?.inputId === previewMatch.inputId &&
          lastMatched.id === previewMatch.id
        ) {
          return;
        }
        lastMatchedRef.current = previewMatch;
        liveChannels.tune(previewMatch.inputId, previewMatch.id);
      }
    }, 250);
    return () => {
      if (tuneTimer.current !== null) {
        clearTimeout(tuneTimer.current);
      }
    };
  }, [previewMatch, livePreviewEnabled, playbackSource]);

  const preferredId = useMemo(() => {
    if (dayStart === null) {
      return null;
    }
    const current = now;
    const dayEnd = dayStart + DAY_MS;
    for (const column of laidOut) {
      const airing = column.programs.find(
        item => item.program.startMs <= current && item.program.endMs > current,
      );
      if (airing !== undefined) {
        return airing.program.id;
      }
    }
    for (const column of laidOut) {
      const first = column.programs.find(
        item => item.program.endMs > dayStart && item.program.startMs < dayEnd,
      );
      if (first !== undefined) {
        return first.program.id;
      }
    }
    return null;
  }, [laidOut, dayStart, now]);

  useEffect(() => {
    const timer = setInterval(() => setNow(currentGuideTime()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    return () => {
      clearTranslationRetry();
      if (revealFrame.current !== null) {
        cancelAnimationFrame(revealFrame.current);
      }
      if (playbackInfoTimerRef.current !== null) {
        clearTimeout(playbackInfoTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (playbackActiveRef.current) {
      return;
    }
    if (!livePreviewEnabled) {
      liveChannels.stop();
      return;
    }
    previewRef.current?.measureInWindow((x, y, width, height) => {
      if (width > 0 && height > 0) {
        liveChannels.setFrame(x, y, width, height);
      }
    });
  }, [
    windowDimensions.width,
    windowDimensions.height,
    livePreviewEnabled,
    guide,
    channelType,
  ]);

  useEffect(() => {
    const subscription = liveChannels.subscribeStatus((status, fault) => {
      setLiveStatus(status);
      if (playbackSource === 'iptv') {
        const failed = status === 'unavailable';
        setStreamUnavailable(failed);
        setStreamFault(
          failed
            ? {
                httpStatus: fault?.httpStatus ?? null,
                errorCode: fault?.errorCode ?? null,
                network: isNetworkErrorCode(fault?.errorCode ?? null),
              }
            : null,
        );
      }
    });
    return () => subscription?.remove();
  }, [playbackSource]);

  useEffect(() => {
    let cancelled = false;
    if (playbackSource !== 'live') {
      setLiveRows([]);
      setLiveStatus('unavailable');
      return;
    }
    async function refreshLive() {
      const result = await liveChannels.listChannels();
      if (!cancelled) {
        setLiveRows(result.channels);
        setLiveStatus(result.status);
      }
    }
    refreshLive().catch(() => undefined);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        refreshLive().catch(() => undefined);
      }
    });
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [guide, playbackSource]);

  useEffect(() => {
    let cancelled = false;
    if (playlistUrl.trim() === '') {
      setPlaylistIdentities([]);
      setPlaylistFault(null);
      return;
    }
    if (playlistProblem(playlistUrl) !== null) {
      setPlaylistIdentities([]);
      setPlaylistFault(null);
      return;
    }
    fetch(playlistUrl.trim())
      .then(async response => {
        if (!response.ok) {
          if (!cancelled) {
            setPlaylistIdentities([]);
            setPlaylistFault({
              httpStatus: response.status,
              errorCode: null,
              network: response.status === 408 || response.status >= 500,
            });
          }
          return null;
        }
        return response.text();
      })
      .then(text => {
        if (cancelled || text === null) {
          return;
        }
        setPlaylistFault(null);
        setPlaylistIdentities(parsePlaylistIdentities(text));
      })
      .catch(() => {
        if (!cancelled) {
          setPlaylistIdentities([]);
          setPlaylistFault({
            httpStatus: null,
            errorCode: null,
            network: true,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [playlistUrl, url, language]);

  const faultNotice = useMemo(() => {
    const fault = streamFault ?? playlistFault;
    if (playbackSource !== 'iptv' || fault === null) {
      return null;
    }
    return formatStreamFault(fault, language);
  }, [streamFault, playlistFault, playbackSource, language]);

  useEffect(() => {
    return () => {
      liveChannels.hideStreamNotice();
    };
  }, []);

  useEffect(() => {
    if (faultNotice === null) {
      liveChannels.hideStreamNotice();
      return;
    }
    const text =
      faultNotice.detail === ''
        ? faultNotice.headline
        : `${faultNotice.headline}\n${faultNotice.detail}`;
    liveChannels.showStreamNotice(text);
  }, [faultNotice]);

  useEffect(() => {
    if (!epgFocusEngagedRef.current) {
      setPreferredToken(preferredId);
    }
  }, [preferredId, dayStart, channelType]);

  useEffect(() => {
    if (dayStart === null || programViewport <= 0) {
      return;
    }
    const current = currentGuideTime();
    const y =
      current >= dayStart && current < dayStart + DAY_MS
        ? Math.max(
            0,
            Math.floor((current - dayStart) / (60 * 60 * 1000)) * hourHeight,
          )
        : 0;
    const frame = requestAnimationFrame(() => {
      scrollY.current = y;
      scrollX.current = 0;
      setViewportScrollX(0);
      setViewportScrollY(y);
      bodyRef.current?.scrollTo({ y, animated: false });
      timeLeftRef.current?.scrollTo({ y, animated: false });
      timeRightRef.current?.scrollTo({ y, animated: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [dayStart, channelType, programViewport, hourHeight, scrollToken]);

  hideAiringInfoRef.current = () => {
    airingInfoVisibleRef.current = false;
    liveChannels.hideAiringInfo();
  };
  showAiringInfoRef.current = (channel, program) => {
    const language = languageRef.current;
    const time =
      program === null
        ? ''
        : `${formatBannerDate(program.startMs, language)} ${formatClock(
            program.startMs,
          )}～${formatClock(program.endMs)}`;
    airingInfoVisibleRef.current = true;
    liveChannels.showAiringInfo({
      channelName: channel.name,
      title: program?.title.trim() || channel.name,
      time,
      description: program?.description.trim() || copy(language).noProgramme,
      dismissLabel: copy(language).close,
    });
  };
  hidePlaybackInfoRef.current = () => {
    if (playbackInfoTimerRef.current !== null) {
      clearTimeout(playbackInfoTimerRef.current);
      playbackInfoTimerRef.current = null;
    }
    playbackInfoVisibleRef.current = false;
    liveChannels.hidePlaybackBanner();
  };
  showPlaybackInfoRef.current = (channel, program) => {
    const streamUrl = lastStreamUrlRef.current;
    const matchedIdentity = playlistIdentitiesRef.current.find(
      identity =>
        identity.tvgLogo !== undefined &&
        (identity.streamUrl === streamUrl ||
          (identity.tvgId !== undefined &&
            identity.tvgId.replace(/^xmltv:/i, '') ===
              channel.id.replace(/^xmltv:/i, ''))),
    );
    const logoChannel =
      matchedIdentity?.tvgLogo !== undefined
        ? {...channel, iconUrl: matchedIdentity.tvgLogo}
        : channel;
    if (playbackInfoTimerRef.current !== null) {
      clearTimeout(playbackInfoTimerRef.current);
    }
    playbackInfoVisibleRef.current = true;
    liveChannels.showPlaybackBanner(
      playbackBannerModel(
        logoChannel,
        program,
        Date.now(),
        languageRef.current,
        guideRef.current?.channels ?? [],
      ),
    );
    // Native LivePreviewModule hides the same banner after 5 seconds.
    playbackInfoTimerRef.current = setTimeout(() => {
      playbackInfoTimerRef.current = null;
      playbackInfoVisibleRef.current = false;
    }, 5000);
  };
  handleFullscreenSelectRef.current = () => {
    if (!playbackActiveRef.current) {
      return;
    }
    const nowMs = Date.now();
    if (nowMs - fullscreenSelectAtRef.current < 100) {
      return;
    }
    fullscreenSelectAtRef.current = nowMs;
    if (airingInfoVisibleRef.current) {
      hideAiringInfoRef.current();
      return;
    }
    const channelId = selectedPreviewChannelIdRef.current;
    const channel =
      channelId === null
        ? undefined
        : columnsRef.current.find(item => item.id === channelId);
    if (channel === undefined) {
      return;
    }
    const guideNow = currentGuideTime();
    const program =
      channel.programs.find(
        item => item.startMs <= guideNow && item.endMs > guideNow,
      ) ?? null;
    showAiringInfoRef.current(channel, program);
  };

  const handleBack = useCallback((): boolean => {
    if (airingInfoVisibleRef.current) {
      hideAiringInfoRef.current();
      return true;
    }
    if (playbackActiveRef.current) {
      playbackActiveRef.current = false;
      setPlaybackActive(false);
      hidePlaybackInfoRef.current();
      liveChannels.exitPlayback();
      return true;
    }
    if (settingsVisibleRef.current) {
      settingsVisibleRef.current = false;
      setSettingsVisible(false);
      setTopControlsPreferred(true);
      topControlsPreferredRef.current = true;
      return true;
    }
    if (infoProgramRef.current !== null) {
      infoProgramRef.current = null;
      setInfoProgram(null);
      return true;
    }
    if (epgFocusEngagedRef.current) {
      epgFocusEngagedRef.current = false;
      setPreferredToken(null);
      setFocused(null);
      setTopControlsPreferred(true);
      topControlsPreferredRef.current = true;
      return true;
    }
    return false;
  }, []);

  const onRemote = useCallback((event: HWEvent) => {
    if (
      event.eventType === 'select' &&
      guideRef.current === null &&
      !settingsVisibleRef.current
    ) {
      settingsVisibleRef.current = true;
      topControlsPreferredRef.current = false;
      setTopControlsPreferred(false);
      setSettingsVisible(true);
      return;
    }
    if (event.eventKeyAction === 0) {
      return;
    }
    if (event.eventType === 'select' && playbackActiveRef.current) {
      handleFullscreenSelectRef.current();
      return;
    }
    if (
      (event.eventType === 'channelUp' || event.eventType === 'channelDown') &&
      playbackActiveRef.current
    ) {
      const currentId = selectedPreviewChannelIdRef.current;
      if (currentId === null) {
        return;
      }
      const nextChannel = stepChannel(
        columnsRef.current,
        currentId,
        event.eventType === 'channelUp' ? 'next' : 'previous',
        channel =>
          playbackTarget(
            channel,
            playbackSourceRef.current,
            playlistIdentitiesRef.current,
            liveRowsRef.current,
          ) !== null,
      );
      if (nextChannel === null) {
        return;
      }
      const nowMs = currentGuideTime();
      const airing =
        nextChannel.programs.find(
          program => program.startMs <= nowMs && program.endMs > nowMs,
        ) ?? null;
      if (!openPlaybackRef.current(nextChannel, airing)) {
        return;
      }
      if (airing !== null) {
        epgFocusEngagedRef.current = true;
        setPreferredToken(airing.id);
        setFocused(airing);
      }
      const columnIndex = columnsRef.current.findIndex(
        channel => channel.id === nextChannel.id,
      );
      if (columnIndex < 0) {
        return;
      }
      const cell = laidOutRef.current
        .find(column => column.channel.id === nextChannel.id)
        ?.programs.find(
          item => airing !== null && item.program.id === airing.id,
        );
      if (cell !== undefined) {
        revealRef.current(columnIndex, cell.top, cell.height);
      } else {
        revealRef.current(columnIndex, scrollY.current + 8, 1);
      }
      return;
    }
    if (event.eventType === 'back') {
      handleBack();
    } else if (event.eventType === 'blue') {
      actions.current.previousDay();
    } else if (event.eventType === 'red') {
      actions.current.nextDay();
    } else if (event.eventType === 'green') {
      actions.current.jumpToNow();
    } else if (event.eventType === 'yellow') {
      actions.current.cycleChannelType();
    }
  }, [handleBack]);
  useTVEventHandler(onRemote);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      handleBack,
    );
    return () => subscription.remove();
  }, [handleBack]);

  async function runGuideLoad(
    epgUrl: string,
    loadLanguage: UiLanguage = language,
  ): Promise<boolean> {
    guideFetchController.current?.abort();
    const requestController = new AbortController();
    guideFetchController.current = requestController;
    const generation = loadGeneration.current + 1;
    loadGeneration.current = generation;
    clearTranslationRetry();
    setLoading(true);
    setXmltvProgress(null);
    setError(null);
    setTranslationStatus(null);
    translationXml.current = null;
    translationBaseGuide.current = null;
    translations.current = new Map();
    translationQueue.current.clear();
    requestedTranslations.current.clear();
    translatedTextCount.current = 0;
    failedTranslationCount.current = 0;
    let fetchedXml: string | null = null;
    try {
      const next = await fetchXmltvGuide(
        epgUrl,
        'Japanese',
        xml => {
          fetchedXml = xml;
          lastFetchedXml.current = xml;
        },
        serverTimeMs => {
          clockOffsetRef.current = serverTimeMs - Date.now();
          setNow(currentGuideTime());
        },
        undefined,
        undefined,
        requestController.signal,
        setXmltvProgress,
      );
      if (generation !== loadGeneration.current) {
        return false;
      }
      if (fetchedXml !== null && fetchedXml === displayedXmlRef.current) {
        // The refresh produced the XML already displayed.
      } else {
        applyGuide(next, guideRef.current !== null);
      }
      if (fetchedXml !== null) {
        lastFetchedXml.current = fetchedXml;
        displayedXmlRef.current = fetchedXml;
        saveCachedGuide(epgUrl, fetchedXml).catch(() => undefined);
      }
      if (loadLanguage === 'English' && fetchedXml !== null) {
        translateGuideInBackground(
          fetchedXml,
          parseXmltv(fetchedXml, 'English'),
        );
      }
      return true;
    } catch (loadError) {
      if (generation === loadGeneration.current) {
        failGuide(loadError, loadLanguage);
      }
      return false;
    } finally {
      if (guideFetchController.current === requestController) {
        guideFetchController.current = null;
      }
      if (generation === loadGeneration.current) {
        setLoading(false);
      }
    }
  }

  function translateGuideInBackground(
    xml: string,
    baseGuide: XmltvGuide,
  ): void {
    translationXml.current = xml;
    translationBaseGuide.current = baseGuide;
    setGuide(baseGuide);
  }

  function applyGuide(next: XmltvGuide, preserveSelection = false) {
    const nextDays = listBroadcastDays(next.earliestMs, next.latestMs);
    const today = broadcastDayStart(currentGuideTime());
    setGuide(next);
    if (
      preserveSelection &&
      channelType !== null &&
      next.channelTypes.includes(channelType)
    ) {
      setChannelType(channelType);
    } else {
      setChannelType(next.channelTypes[0] ?? null);
    }
    if (
      preserveSelection &&
      dayStart !== null &&
      nextDays.includes(dayStart)
    ) {
      setDayStart(dayStart);
    } else {
      setDayStart(nextDays.includes(today) ? today : nextDays[0] ?? null);
    }
    setFocused(null);
    selectedPreviewChannelIdRef.current = null;
    setSelectedPreviewChannelId(null);
    setScrollToken(token => token + 1);
  }

  function failGuide(
    loadError: unknown,
    failureLanguage: UiLanguage = language,
  ) {
    if (guideRef.current === null) {
      setGuide(null);
      setChannelType(null);
      setDayStart(null);
    }
    const t = copy(failureLanguage);
    if (loadError instanceof Error) {
      if (loadError.message.includes('URL is not set')) {
        setError(t.xmltvUrlNotSet);
      } else if (loadError.message.includes('Failed to fetch')) {
        setError(`${t.failedFetch}. (${loadError.message})`);
      } else if (loadError.message.includes('not valid XML')) {
        setError(t.invalidXml);
      } else if (loadError.message.includes('does not contain programmes')) {
        setError(t.noPrograms);
      } else {
        setError(loadError.message);
      }
    } else {
      setError(t.failedFetch);
    }
  }

  async function detectPlaylistEpg(): Promise<void> {
    if (url.trim() !== '' || urlDirty.current) {
      return;
    }
    const detected = await detectSetupPlaylist(playlistUrl.trim());
    if (detected !== null && url.trim() === '' && !urlDirty.current) {
      setUrl(detected);
    }
  }

  async function loadGuide(): Promise<boolean> {
    urlDirty.current = true;
    playlistDirty.current = true;
    const problem = playlistProblem(playlistUrl);
    if (problem !== null) {
      setError(copy(language).playlistError);
      return false;
    }

    const epgUrl = url.trim();
    const nextPlaylist = playlistUrl.trim();
    let saved = true;
    let saveError: unknown = null;
    try {
      await saveSources({ epgUrl, playlistUrl: nextPlaylist, language });
    } catch (caught) {
      saved = false;
      saveError = caught;
    }
    const loaded = await runGuideLoad(epgUrl);
    if (loaded && !saved) {
      const underlying =
        saveError instanceof Error
          ? saveError.message
          : String(saveError ?? '');
      setError(
        `${underlying ? `${underlying}: ` : ''}${copy(language).saveFailure}`,
      );
    } else if (saved) {
      setError(null);
    }
    if (loaded) {
      epgFocusEngagedRef.current = false;
      setTopControlsPreferred(false);
      setSettingsVisible(false);
    }
    return loaded;
  }

  async function toggleLanguage() {
    const nextLanguage: UiLanguage =
      language === 'Japanese' ? 'English' : 'Japanese';
    const generation = loadGeneration.current + 1;
    loadGeneration.current = generation;
    clearTranslationRetry();
    setLanguage(nextLanguage);
    setTranslationStatus(null);
    translationXml.current = null;
    translationBaseGuide.current = null;
    translations.current = new Map();
    translationQueue.current.clear();
    requestedTranslations.current.clear();
    translatedTextCount.current = 0;
    failedTranslationCount.current = 0;
    try {
      await saveSources({
        epgUrl: url.trim(),
        playlistUrl: playlistUrl.trim(),
        language: nextLanguage,
      });
      setError(null);
    } catch (caught) {
      const underlying =
        caught instanceof Error ? caught.message : String(caught);
      setError(`${underlying}: ${copy(nextLanguage).saveFailure}`);
    }
    const xml = lastFetchedXml.current;
    if (xml !== null) {
      try {
        const next = parseXmltv(xml, nextLanguage);
        if (generation !== loadGeneration.current) {
          return;
        }
        applyGuide(next);
        if (nextLanguage === 'English') {
          translationXml.current = xml;
          translationBaseGuide.current = next;
        }
      } catch (parseError) {
        if (generation === loadGeneration.current) {
          failGuide(parseError, nextLanguage);
        }
      }
    }
  }

  const runGuideLoadRef = useRef(runGuideLoad);
  runGuideLoadRef.current = runGuideLoad;

  useEffect(() => {
    getSetupServerUrl().then(setSetupUrl).catch(() => setSetupUrl(null));
    const subscription = subscribeSetupServerSave(save => {
      urlDirty.current = true;
      playlistDirty.current = true;
      setUrl(save.epgUrl);
      setPlaylistUrl(save.playlistUrl);
      Promise.resolve(saveSources({
        epgUrl: save.epgUrl,
        playlistUrl: save.playlistUrl,
        language,
      })).catch(() => undefined).then(() =>
        runGuideLoadRef.current(save.epgUrl, language),
      ).then(loaded => {
        if (loaded) {
          setSettingsVisible(false);
        }
      })
        .catch(() => undefined);
    });
    return () => subscription?.remove();
  }, [language]);

  useEffect(() => {
    let cancelled = false;
    loadFocusCursorEnabled()
      .then(enabled => {
        if (!cancelled && !focusCursorDirty.current) {
          setFocusCursorEnabled(enabled);
        }
      })
      .catch(caught => {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : String(caught));
        }
      });
    loadLivePreviewEnabled()
      .then(enabled => {
        if (!cancelled && !livePreviewDirty.current) {
          setLivePreviewEnabled(enabled);
        }
      })
      .catch(caught => {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : String(caught));
        }
      });
    loadPlaybackSource()
      .then(source => {
        if (!cancelled && !playbackSourceDirty.current) {
          setPlaybackSource(source);
        }
      })
      .catch(caught => {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : String(caught));
        }
      });
    loadSources()
      .then(async sources => {
        if (cancelled) {
          return;
        }
        const bootPlaybackSource = await loadPlaybackSource();
        if (!cancelled && !playbackSourceDirty.current) {
          setPlaybackSource(bootPlaybackSource);
        }
        setLanguage(sources.language ?? 'Japanese');
        if (!urlDirty.current) {
          setUrl(sources.epgUrl);
        }
        if (!playlistDirty.current) {
          setPlaylistUrl(sources.playlistUrl);
        }
        const epgUrl = sources.epgUrl.trim();
        if (cancelled || urlDirty.current) {
          setInitialLoadSettled(true);
          setBootLoading(false);
          return;
        }
        if (epgUrl === '') {
          setSettingsVisible(false);
          if (bootPlaybackSource !== 'live') {
            setInitialLoadSettled(true);
            setBootLoading(false);
            return;
          }
          try {
            const result = await liveChannels.listPrograms();
            if (cancelled) {
              return;
            }
            setLiveRows(result.channels);
            setLiveStatus(result.status);
            const liveGuide = guideFromLiveListings(
              result.channels,
              result.programs,
              currentGuideTime(),
            );
            if (liveGuide !== null) {
              const liveDays = listBroadcastDays(
                liveGuide.earliestMs,
                liveGuide.latestMs,
              );
              const today = broadcastDayStart(currentGuideTime());
              setGuide(liveGuide);
              setChannelType(liveGuide.channelTypes[0] ?? null);
              setDayStart(
                liveDays.includes(today) ? today : liveDays[0] ?? null,
              );
              setFocused(null);
              selectedPreviewChannelIdRef.current = null;
              setSelectedPreviewChannelId(null);
              setScrollToken(token => token + 1);
            }
          } catch {
            // Live Listings are optional; leave the guide empty.
          }
          setInitialLoadSettled(true);
          setBootLoading(false);
          return;
        }
        try {
          const cached = await loadCachedGuide(epgUrl);
          if (!cancelled && cached !== null) {
            try {
              const cachedGuide = parseXmltv(cached.xml, sources.language);
              lastFetchedXml.current = cached.xml;
              displayedXmlRef.current = cached.xml;
              const cachedDays = listBroadcastDays(
                cachedGuide.earliestMs,
                cachedGuide.latestMs,
              );
              const today = broadcastDayStart(currentGuideTime());
              setGuide(cachedGuide);
              setChannelType(cachedGuide.channelTypes[0] ?? null);
              setDayStart(
                cachedDays.includes(today) ? today : cachedDays[0] ?? null,
              );
              setFocused(null);
            } catch {
              // Ignore an invalid cached guide.
            }
          }
        } catch {
          // Ignore cache read failures.
        }
        await runGuideLoadRef.current(epgUrl, sources.language);
        if (!cancelled) {
          setInitialLoadSettled(true);
          setBootLoading(false);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      guideFetchController.current?.abort();
      loadGeneration.current += 1;
    };
  }, []);

  function updateFocusCursor(event: { nativeEvent: { target: number } }) {
    UIManager.measureInWindow(
      event.nativeEvent.target,
      (x, y, width, height) => {
        screenRef.current?.measureInWindow((screenX, screenY) => {
          setFocusCursorPosition({
            x: x + width / 2 - screenX,
            y: y + height / 2 - screenY,
          });
        });
      },
    );
  }

  function toggleFocusCursor() {
    const next = !focusCursorEnabled;
    focusCursorDirty.current = true;
    setFocusCursorEnabled(next);
    saveFocusCursorEnabled(next).catch(caught => {
      setError(
        `${caught instanceof Error ? caught.message : String(caught)}: ${
          copy(language).settingSaveFailure
        }`,
      );
    });
  }

  function toggleLivePreview() {
    const next = !livePreviewEnabled;
    livePreviewDirty.current = true;
    setLivePreviewEnabled(next);
    if (!next) {
      playbackActiveRef.current = false;
      setPlaybackActive(false);
      hideAiringInfoRef.current();
      hidePlaybackInfoRef.current();
      liveChannels.stop();
    }
    saveLivePreviewEnabled(next).catch(caught => {
      setError(
        `${caught instanceof Error ? caught.message : String(caught)}: ${
          copy(language).settingSaveFailure
        }`,
      );
    });
  }

  function togglePlaybackSource() {
    const next: PlaybackSource =
      playbackSource === 'iptv' ? 'live' : 'iptv';
    playbackSourceDirty.current = true;
    if (tuneTimer.current !== null) {
      clearTimeout(tuneTimer.current);
      tuneTimer.current = null;
    }
    liveChannels.stop();
    setPlaybackSource(next);
    setStreamUnavailable(false);
    savePlaybackSource(next).catch(caught => {
      setError(
        `${caught instanceof Error ? caught.message : String(caught)}: ${
          copy(language).settingSaveFailure
        }`,
      );
    });
  }

  function renderFocusCursor() {
    if (!focusCursorEnabled || focusCursorPosition === null) {
      return null;
    }
    return (
      <View
        pointerEvents="none"
        testID="focus-cursor"
        style={[
          styles.focusCursor,
          {
            left: focusCursorPosition.x - 26,
            top: focusCursorPosition.y + 4,
          },
        ]}
      >
        <Text style={styles.focusCursorHand}>{'☝︎'}</Text>
        <View style={styles.focusCursorCuff} />
      </View>
    );
  }

  const reveal = useCallback(
    (columnIndex: number, top: number, height: number) => {
      const viewport = programViewport;
      const maxY = Math.max(0, gridContentHeight - viewport);
      const maxX = Math.max(0, columns.length * columnWidth - trackWidth);
      let nextX = scrollX.current;
      let nextY = scrollY.current;
      const cellLeft = columnIndex * columnWidth;
      if (cellLeft < nextX) {
        nextX = cellLeft;
      } else if (cellLeft + columnWidth > nextX + trackWidth) {
        nextX = cellLeft + columnWidth - trackWidth;
      }
      if (top < nextY + 4) {
        nextY = Math.max(0, top - 4);
      } else if (top + Math.min(height, viewport) > nextY + viewport - 4) {
        nextY = Math.max(0, top + Math.min(height, viewport) - viewport + 4);
      }
      scrollX.current = Math.min(maxX, Math.max(0, nextX));
      scrollY.current = Math.min(maxY, Math.max(0, nextY));
      setViewportScrollX(scrollX.current);
      setViewportScrollY(scrollY.current);
      if (revealFrame.current !== null) {
        cancelAnimationFrame(revealFrame.current);
      }
      revealFrame.current = requestAnimationFrame(() => {
        revealFrame.current = null;
        horizontalRef.current?.scrollTo({
          x: scrollX.current,
          animated: false,
        });
        bodyRef.current?.scrollTo({ y: scrollY.current, animated: false });
        timeLeftRef.current?.scrollTo({ y: scrollY.current, animated: false });
        timeRightRef.current?.scrollTo({ y: scrollY.current, animated: false });
      });
    },
    [
      programViewport,
      gridContentHeight,
      columns.length,
      columnWidth,
      trackWidth,
    ],
  );

  const onProgramFocus = useCallback(
    (
      program: GuideProgram,
      columnIndex: number,
      top: number,
      height: number,
    ) => {
      epgFocusEngagedRef.current = true;
      setPreferredToken(null);
      setTopControlsPreferred(false);
      setFocused(program);
      reveal(columnIndex, top, height);
    },
    [reveal],
  );
  const revealRef = useRef(reveal);
  revealRef.current = reveal;
  const openPlaybackRef = useRef<
    (channel: GuideChannel, program: GuideProgram | null) => boolean
  >(() => false);
  openPlaybackRef.current = (channel, program) => {
    const target = playbackTarget(
      channel,
      playbackSourceRef.current,
      playlistIdentitiesRef.current,
      liveRowsRef.current,
    );
    if (target === null) {
      return false;
    }
    if (tuneTimer.current !== null) {
      clearTimeout(tuneTimer.current);
      tuneTimer.current = null;
    }
    playbackActiveRef.current = true;
    setPlaybackActive(true);
    if (airingInfoVisibleRef.current) {
      hideAiringInfoRef.current();
    }
    if (target.kind === 'stream') {
      lastStreamUrlRef.current = target.url;
      lastMatchedRef.current = null;
      liveChannels.enterStreamPlayback(target.url);
    } else {
      lastStreamUrlRef.current = null;
      lastMatchedRef.current = {
        id: target.channelId,
        inputId: target.inputId,
        displayName: channel.name,
        displayNumber: channel.number,
      };
      liveChannels.enterPlayback(target.inputId, target.channelId);
    }
    showPlaybackInfoRef.current(channel, program);
    selectedPreviewChannelIdRef.current = channel.id;
    setSelectedPreviewChannelId(channel.id);
    return true;
  };

  const onProgramPress = useCallback(
    (program: GuideProgram, channel: GuideChannel) => {
      if (playbackActiveRef.current) {
        handleFullscreenSelectRef.current();
        return;
      }
      const currentTime = currentGuideTime();
      if (program.startMs > currentTime || program.endMs <= currentTime) {
        setInfoProgram({ program, channelName: channel.name });
        return;
      }
      const target = playbackTarget(
        channel,
        playbackSourceRef.current,
        playlistIdentitiesRef.current,
        liveRowsRef.current,
      );
      if (target === null) {
        selectedPreviewChannelIdRef.current = channel.id;
        setSelectedPreviewChannelId(channel.id);
        return;
      }
      if (
        selectedPreviewChannelIdRef.current === channel.id ||
        selectedPreviewChannelId === channel.id
      ) {
        openPlaybackRef.current(channel, program);
        fullscreenSelectAtRef.current = Date.now();
        return;
      }
      selectedPreviewChannelIdRef.current = channel.id;
      setSelectedPreviewChannelId(channel.id);
    },
    [selectedPreviewChannelId],
  );

  function selectDay(next: number | undefined) {
    if (next === undefined || next === dayStart) {
      return;
    }
    epgFocusEngagedRef.current = false;
    setDayStart(next);
    setFocused(null);
  }

  const dayIndex = dayStart === null ? -1 : days.indexOf(dayStart);
  actions.current = {
    previousDay: () => selectDay(days[dayIndex - 1]),
    nextDay: () => selectDay(days[dayIndex + 1]),
    jumpToNow: () => {
      if (guide === null) {
        return;
      }
      epgFocusEngagedRef.current = false;
      const today = broadcastDayStart(currentGuideTime());
      const available = listBroadcastDays(guide.earliestMs, guide.latestMs);
      if (available.includes(today)) {
        setDayStart(today);
      }
      setFocused(null);
      setScrollToken(token => token + 1);
    },
    cycleChannelType: () => {
      if (guide === null || guide.channelTypes.length === 0) {
        return;
      }
      epgFocusEngagedRef.current = false;
      setChannelType(current => {
        const index = guide.channelTypes.indexOf(
          current ?? guide.channelTypes[0],
        );
        const nextIndex =
          index < 0 ? 0 : (index + 1) % guide.channelTypes.length;
        return guide.channelTypes[nextIndex];
      });
      setFocused(null);
    },
  };

  const title = copy(language).guideTitles[channelType ?? 'GR'];
  const displayContent = copy(language).displayContent[channelType ?? 'GR'];
  const gridReady =
    gridSize.height > 0 && gridSize.width > 0 && dayStart !== null;
  const marks = dayStart === null ? [] : hourMarks(dayStart);

  function openSettings() {
    settingsVisibleRef.current = true;
    setTopControlsPreferred(false);
    setSettingsVisible(true);
  }

  return (
    <View
      ref={screenRef}
      style={[styles.screen, { paddingTop: insets.top }]}
      onFocus={updateFocusCursor}
    >
      <View style={styles.brandRow}>
        <Text style={styles.wordmark}>G-GUIDE</Text>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.displayContent}>
          {`${copy(language).showingPrefix}${
            language === 'English' ? ' ' : ''
          }${displayContent}`}
        </Text>
        <Text style={styles.stamp}>{formatHeaderStamp(now, language)}</Text>
        <Pressable
          ref={settingsButtonRef}
          testID="settings-button"
          accessibilityLabel={copy(language).settingsAccessibility}
          accessibilityRole="button"
          focusable={guide === null || topControlsPreferred}
          isTVSelectable={topControlsPreferred || guide === null}
          hasTVPreferredFocus={guide === null && !settingsVisible}
          nextFocusDown={
            findNodeHandle(selectedDayRef.current) ?? undefined
          }
          onPressIn={openSettings}
          onPress={openSettings}
          style={({ focused: tvFocused }) => [
            styles.settingsButton,
            tvFocused && styles.focusedControl,
          ]}
        >
          <Text style={styles.loadLabel}>{copy(language).settings}</Text>
        </Pressable>
      </View>
      {error !== null ? (
        <View testID="guide-message-strip" style={styles.messageStrip}>
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : null}
      {translationStatus !== null ? (
        <View
          pointerEvents="none"
          testID="guide-toast"
          accessibilityLiveRegion="polite"
          style={[styles.toast, { bottom: Math.max(insets.bottom, 28) }]}
        >
          <View style={styles.toastCard}>
            <Text
              style={
                translationStatus.kind === 'partial' ||
                translationStatus.kind === 'failed'
                  ? styles.toastError
                  : styles.toastText
              }
            >
              {translationToastMessage(translationStatus, language)}
            </Text>
          </View>
        </View>
      ) : null}

      {guide !== null && channelType !== null && dayStart !== null ? (
        <>
          <View style={styles.dateRow}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.typeScroller}
              contentContainerStyle={styles.typeRow}
            >
              {guide.channelTypes.map(type => (
                <Pressable
                  key={type}
                  accessibilityLabel={copy(language).chips[type]}
                  isTVSelectable={topControlsPreferred}
                  onPress={() => {
                    epgFocusEngagedRef.current = false;
                    setChannelType(type);
                    setFocused(null);
                  }}
                  style={({ focused: tvFocused }) => [
                    styles.chip,
                    type === channelType && styles.chipSelected,
                    tvFocused && styles.focusedControl,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipLabel,
                      type === channelType && styles.chipLabelSelected,
                    ]}
                  >
                    {copy(language).chips[type]}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.dayScroller}
              contentContainerStyle={styles.dayTabs}
            >
              {days.map(day => {
                const selected = day === dayStart;
                return (
                  <Pressable
                    key={day}
                    ref={selected ? selectedDayRef : undefined}
                    accessibilityLabel={formatDayTab(day, true, language)}
                    isTVSelectable={topControlsPreferred}
                    hasTVPreferredFocus={selected && topControlsPreferred}
                    nextFocusUp={
                      findNodeHandle(settingsButtonRef.current) ?? undefined
                    }
                    onPress={() => selectDay(day)}
                    style={({ focused: tvFocused }) => [
                      styles.dayTab,
                      selected && styles.dayTabSelected,
                      tvFocused && styles.focusedControl,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayTabText,
                        selected && styles.dayTabTextSelected,
                      ]}
                      numberOfLines={1}
                    >
                      {formatDayTab(day, selected, language)}
                    </Text>
                  </Pressable>
                );
              })}
              <Pressable
                accessibilityLabel="Show later days"
                disabled={dayIndex < 0 || dayIndex >= days.length - 1}
                isTVSelectable={topControlsPreferred}
                onPress={() => selectDay(days[dayIndex + 1])}
                style={({ focused: tvFocused }) => [
                  styles.dayMore,
                  tvFocused && styles.focusedControl,
                  (dayIndex < 0 || dayIndex >= days.length - 1) &&
                    styles.disabled,
                ]}
              >
                <Text style={styles.dayMoreLabel}>＞</Text>
              </Pressable>
            </ScrollView>
          </View>
        </>
      ) : null}

      <View style={styles.programHeader}>
        {livePreviewEnabled ? (
          <View
            ref={previewRef}
            testID="live-preview"
            isTVSelectable={false}
            style={styles.livePreview}
            onLayout={() => {
              if (playbackActiveRef.current) {
                return;
              }
              previewRef.current?.measureInWindow((x, y, width, height) => {
                if (width > 0 && height > 0) {
                  liveChannels.setFrame(x, y, width, height);
                }
              });
            }}
          >
            {playbackSource === 'live' &&
            (liveStatus === 'permission' ||
              ((liveRows.length === 0 || liveStatus === 'unavailable') &&
                previewMatch === null) ||
              (previewMatch === null &&
                previewColumn !== null &&
                liveStatus !== 'tuning')) ? (
              <View style={styles.liveCaption} pointerEvents="none">
                <Text style={styles.liveCaptionText}>
                  {liveStatus === 'permission'
                    ? copy(language).livePermissionMissing
                    : (liveRows.length === 0 || liveStatus === 'unavailable') &&
                      previewMatch === null
                    ? copy(language).liveNoChannels
                    : previewColumn === null
                    ? ''
                    : copy(language).liveNoMatch(
                        previewColumn.name.trim() ||
                          channelLabels(previewColumn).service,
                      )}
                </Text>
              </View>
            ) : playbackSource === 'iptv' &&
              (faultNotice !== null ||
                playlistIdentities.length === 0 ||
                streamUnavailable ||
                previewMatch === null) &&
              previewColumn !== null ? (
              <View style={styles.liveCaption} pointerEvents="none">
                <Text style={styles.liveCaptionText}>
                  {faultNotice !== null
                    ? faultNotice.headline
                    : playlistIdentities.length === 0
                    ? copy(language).emptyPlaylist
                    : streamUnavailable
                    ? copy(language).streamUnavailable
                    : copy(language).notInPlaylist(
                        previewColumn.name.trim() ||
                          channelLabels(previewColumn).service,
                      )}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
        {guide !== null && channelType !== null && dayStart !== null ? (
          <ProgramBanner program={bannerProgram} language={language} />
        ) : null}
      </View>

      {faultNotice !== null ? (
        <View testID="stream-fault" style={styles.streamFault}>
          <Text style={styles.streamFaultHeadline}>{faultNotice.headline}</Text>
          {faultNotice.detail !== '' ? (
            <Text style={styles.streamFaultDetail}>{faultNotice.detail}</Text>
          ) : null}
        </View>
      ) : null}

      {guide === null && (!initialLoadSettled || bootLoading) ? (
        <View pointerEvents="box-none" style={styles.empty}>
          <Text style={styles.emptyBody}>{copy(language).loadingBody}</Text>
          <GuideLoadingProgress language={language} progress={xmltvProgress} />
        </View>
      ) : guide === null && error === null ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>{copy(language).emptyTitle}</Text>
          <Text style={styles.emptyBody}>{copy(language).emptyBody}</Text>
        </View>
      ) : guide === null ? null : (
        <View
          testID="guide-grid"
          style={styles.grid}
          onLayout={event => {
            const { width, height } = event.nativeEvent.layout;
            setGridSize(current =>
              current.width === width && current.height === height
                ? current
                : { width, height },
            );
          }}
        >
          {gridReady ? (
            <GuideGrid
              columns={renderedLaidOut}
              columnCount={laidOut.length}
              columnWidth={columnWidth}
              trackWidth={trackWidth}
              programViewport={programViewport}
              gridContentHeight={gridContentHeight}
              hourHeight={hourHeight}
              marks={marks}
              language={language}
              now={now}
              highlightedId={highlightedId}
              selectedProgramId={showingProgramId}
              preferredToken={preferredToken}
              bodyRef={bodyRef}
              timeLeftRef={timeLeftRef}
              timeRightRef={timeRightRef}
              horizontalRef={horizontalRef}
              onScrollX={x => {
                scrollX.current = x;
                setViewportScrollX(x);
              }}
              onScrollY={y => {
                scrollY.current = y;
                setViewportScrollY(y);
              }}
              onProgramFocus={onProgramFocus}
              onProgramPress={onProgramPress}
            />
          ) : null}
        </View>
      )}

      <View
        style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 4) }]}
      >
        <View style={styles.footerGroup}>
          <Pressable
            accessibilityLabel="Submenu"
            isTVSelectable={topControlsPreferred}
            onPress={() => {
              setTopControlsPreferred(false);
              setSettingsVisible(true);
            }}
            style={({ focused: tvFocused }) => [
              styles.footerButton,
              tvFocused && styles.focusedControl,
            ]}
          >
            <Text style={styles.footerIcon}>Ｓ</Text>
            <Text style={styles.footerLabel} numberOfLines={1}>
              {copy(language).footerSubmenu}
            </Text>
          </Pressable>
          <Pressable
            accessibilityLabel="Back"
            isTVSelectable={topControlsPreferred}
            onPress={() => {
              if (infoProgram !== null) {
                setInfoProgram(null);
              } else {
                epgFocusEngagedRef.current = false;
                setFocused(null);
                setPreferredToken(null);
                setTopControlsPreferred(true);
              }
            }}
            style={({ focused: tvFocused }) => [
              styles.footerButton,
              tvFocused && styles.focusedControl,
            ]}
          >
            <Text style={styles.footerIcon}>○</Text>
            <Text style={styles.footerLabel} numberOfLines={1}>
              {copy(language).footerBack}
            </Text>
          </Pressable>
        </View>
        <View style={styles.footerGroup}>
          <ColorKey
            color={chrome.blue}
            label={copy(language).footerPreviousDay}
            accessibilityLabel={copy(language).footerPreviousDay}
            disabled={guide === null || dayIndex <= 0}
            onPress={() => actions.current.previousDay()}
          />
          <ColorKey
            color={chrome.red}
            label={copy(language).footerNextDay}
            accessibilityLabel={copy(language).footerNextDay}
            disabled={
              guide === null || dayIndex < 0 || dayIndex >= days.length - 1
            }
            onPress={() => actions.current.nextDay()}
          />
          <ColorKey
            color={chrome.green}
            label={copy(language).footerCurrentGuide}
            accessibilityLabel={copy(language).footerCurrentGuide}
            disabled={guide === null}
            onPress={() => actions.current.jumpToNow()}
          />
          <ColorKey
            color={chrome.yellow}
            label={copy(language).footerChannelView}
            accessibilityLabel={copy(language).footerChannelView}
            disabled={guide === null || guide.channelTypes.length < 2}
            onPress={() => actions.current.cycleChannelType()}
          />
        </View>
      </View>
      <GuideSettingsModal
        visible={settingsVisible}
        language={language}
        focusCursorEnabled={focusCursorEnabled}
        livePreviewEnabled={livePreviewEnabled}
        playbackSource={playbackSource}
        url={url}
        playlistUrl={playlistUrl}
        setupUrl={setupUrl}
        loading={loading}
        urlRef={urlRef}
        onRequestClose={() => {
          settingsVisibleRef.current = false;
          setSettingsVisible(false);
          setTopControlsPreferred(true);
          topControlsPreferredRef.current = true;
        }}
        onClose={() => {
          epgFocusEngagedRef.current = false;
          setTopControlsPreferred(false);
          topControlsPreferredRef.current = false;
          settingsVisibleRef.current = false;
          setSettingsVisible(false);
          setPreferredToken(preferredId);
        }}
        onToggleFocusCursor={toggleFocusCursor}
        onToggleLivePreview={toggleLivePreview}
        onTogglePlaybackSource={togglePlaybackSource}
        onUrlChange={value => {
          urlDirty.current = true;
          setUrl(value);
        }}
        onPlaylistUrlChange={value => {
          playlistDirty.current = true;
          setPlaylistUrl(value);
        }}
        onPlaylistUrlSubmit={() => {
          detectPlaylistEpg().catch(() => undefined);
        }}
        onPlaylistUrlEditingEnd={() => {
          detectPlaylistEpg().catch(() => undefined);
        }}
        onLoad={() => {
          loadGuide().catch(() => undefined);
        }}
        onToggleLanguage={() => {
          toggleLanguage().catch(() => undefined);
        }}
        renderFocusCursor={renderFocusCursor()}
      />
      <ProgramInfoModal
        infoProgram={infoProgram}
        language={language}
        onClose={() => setInfoProgram(null)}
        renderFocusCursor={renderFocusCursor()}
      />
      {settingsVisible || infoProgram !== null ? null : renderFocusCursor()}
    </View>
  );
}

function ColorKey({
  color,
  label,
  accessibilityLabel,
  disabled,
  onPress,
}: {
  color: string;
  label: string;
  accessibilityLabel: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={onPress}
      style={({ focused: tvFocused }) => [
        styles.footerButton,
        disabled && styles.disabled,
        tvFocused && styles.focusedControl,
      ]}
    >
      <View style={[styles.keyDot, { backgroundColor: color }]} />
      <Text style={styles.footerLabel} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: chrome.screen,
  },
  focusCursor: {
    position: 'absolute',
    width: 52,
    height: 60,
    zIndex: 100,
  },
  focusCursorHand: {
    position: 'absolute',
    top: -5,
    left: 0,
    color: '#ffffff',
    fontSize: 56,
    lineHeight: 60,
    textShadowColor: '#168bff',
    textShadowOffset: { width: 2, height: 2 },
    textShadowRadius: 3,
  },
  focusCursorCuff: {
    position: 'absolute',
    bottom: 1,
    left: 13,
    width: 23,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#168bff',
  },
  livePreview: {
    width: 240,
    height: 136,
    flexShrink: 0,
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  programHeader: {
    minHeight: 136,
    marginHorizontal: 8,
    marginBottom: 4,
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
  },
  liveCaption: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'flex-end',
    padding: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  liveCaptionText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  streamFault: {
    marginHorizontal: 8,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.error,
  },
  streamFaultHeadline: {
    color: '#1a0000',
    fontSize: 18,
    fontWeight: '700',
  },
  streamFaultDetail: {
    color: '#1a0000',
    fontSize: 14,
    fontWeight: '700',
  },
  brandRow: {
    minHeight: 32,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  wordmark: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '800',
    fontStyle: 'italic',
    letterSpacing: 0.5,
  },
  title: {
    color: chrome.title,
    fontSize: 16,
    fontWeight: '800',
  },
  displayContent: {
    color: chrome.muted,
    fontSize: 11,
  },
  stamp: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  settingsButton: {
    height: 26,
    marginLeft: 'auto',
    paddingHorizontal: 10,
    borderRadius: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: chrome.blue,
  },
  loadLabel: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  messageStrip: {
    minHeight: 20,
    marginHorizontal: 8,
    marginBottom: 2,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    columnGap: 12,
    borderRadius: 2,
    backgroundColor: 'rgba(17, 17, 17, 0.96)',
  },
  error: {
    paddingVertical: 2,
    textAlign: 'right',
    color: colors.error,
    fontSize: 12,
  },
  toast: {
    position: 'absolute',
    left: 48,
    right: 48,
    zIndex: 40,
    alignItems: 'center',
  },
  toastCard: {
    maxWidth: 720,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(48, 48, 48, 0.94)',
  },
  toastText: {
    color: '#f2f2f2',
    fontSize: 14,
    textAlign: 'center',
  },
  toastError: {
    color: colors.error,
    fontSize: 14,
    textAlign: 'center',
  },
  dateRow: {
    minHeight: 34,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  typeScroller: {
    flexGrow: 0,
    maxWidth: 280,
  },
  typeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  chip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 2,
  },
  chipSelected: {
    backgroundColor: chrome.green,
  },
  chipLabel: {
    color: chrome.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  chipLabelSelected: {
    color: '#ffffff',
  },
  dayScroller: {
    flex: 1,
  },
  dayTabs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  dayTab: {
    flexShrink: 0,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 2,
  },
  dayTabSelected: {
    backgroundColor: chrome.tabSelected,
  },
  dayTabText: {
    color: chrome.tabText,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 18,
  },
  dayTabTextSelected: {
    color: chrome.tabSelectedText,
  },
  dayMore: {
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  dayMoreLabel: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
  empty: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  emptyTitle: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 8,
  },
  emptyBody: {
    color: chrome.muted,
    fontSize: 15,
    lineHeight: 22,
  },
  loadingProgressTrack: {
    width: '100%',
    maxWidth: 480,
    height: 6,
    marginTop: 8,
    overflow: 'hidden',
    borderRadius: 3,
    backgroundColor: '#444444',
  },
  loadingProgressSegment: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: chrome.green,
  },
  loadingProgressLabel: {
    color: chrome.muted,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 6,
  },
  grid: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: chrome.grid,
  },
  footer: {
    minHeight: 36,
    paddingHorizontal: 10,
    paddingTop: 4,
    backgroundColor: '#000000',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  footerGroup: {
    flexDirection: 'row',
    flexShrink: 0,
    alignItems: 'center',
    gap: 10,
  },
  footerButton: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
    paddingHorizontal: 2,
  },
  footerIcon: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '800',
  },
  footerLabel: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 18,
    flexShrink: 0,
  },
  keyDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  focusedControl: {
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  disabled: {
    opacity: 0.35,
  },
});
