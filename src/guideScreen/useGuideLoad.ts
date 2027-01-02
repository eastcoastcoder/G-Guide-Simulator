import { useState } from 'react';

import type { UiLanguage } from '../copy';
import type {
  ChannelType,
  XmltvDownloadProgress,
  XmltvGuide,
} from '../xmltv';

export function guideLoadErrorMessage(
  message: string,
  language: UiLanguage,
): string {
  return language === 'English' ? message : message;
}

export default function useGuideLoad() {
  const [url, setUrl] = useState('');
  const [playlistUrl, setPlaylistUrl] = useState('');
  const [setupUrl, setSetupUrl] = useState<string | null>(null);
  const [language, setLanguage] = useState<UiLanguage>('Japanese');
  const [guide, setGuide] = useState<XmltvGuide | null>(null);
  const [channelType, setChannelType] =
    useState<ChannelType | null>(null);
  const [dayStart, setDayStart] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [xmltvProgress, setXmltvProgress] =
    useState<XmltvDownloadProgress | null>(null);
  const [initialLoadSettled, setInitialLoadSettled] = useState(false);
  const [bootLoading, setBootLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  return {
    url,
    setUrl,
    playlistUrl,
    setPlaylistUrl,
    setupUrl,
    setSetupUrl,
    language,
    setLanguage,
    guide,
    setGuide,
    channelType,
    setChannelType,
    dayStart,
    setDayStart,
    loading,
    setLoading,
    xmltvProgress,
    setXmltvProgress,
    initialLoadSettled,
    setInitialLoadSettled,
    bootLoading,
    setBootLoading,
    error,
    setError,
  };
}
