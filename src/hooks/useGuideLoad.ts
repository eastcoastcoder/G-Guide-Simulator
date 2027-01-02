import {
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';

import { copy, type UiLanguage } from '../copy';
import type {
  ChannelType,
  XmltvDownloadProgress,
  XmltvGuide,
} from '../xmltv';

export function guideLoadErrorMessage(
  message: string,
  language: UiLanguage,
): string {
  const strings = copy(language);
  if (message.includes('URL is not set')) {
    return strings.xmltvUrlNotSet;
  }
  if (message.includes('Failed to fetch')) {
    return `${strings.failedFetch}. (${message})`;
  }
  if (message.includes('not valid XML')) {
    return strings.invalidXml;
  }
  if (message.includes('does not contain programmes')) {
    return strings.noPrograms;
  }
  return message;
}

export interface GuideLoadController {
  url: string;
  setUrl: Dispatch<SetStateAction<string>>;
  playlistUrl: string;
  setPlaylistUrl: Dispatch<SetStateAction<string>>;
  setupUrl: string | null;
  setSetupUrl: Dispatch<SetStateAction<string | null>>;
  language: UiLanguage;
  setLanguage: Dispatch<SetStateAction<UiLanguage>>;
  guide: XmltvGuide | null;
  setGuide: Dispatch<SetStateAction<XmltvGuide | null>>;
  channelType: ChannelType | null;
  setChannelType: Dispatch<SetStateAction<ChannelType | null>>;
  dayStart: number | null;
  setDayStart: Dispatch<SetStateAction<number | null>>;
  loading: boolean;
  setLoading: Dispatch<SetStateAction<boolean>>;
  xmltvProgress: XmltvDownloadProgress | null;
  setXmltvProgress: Dispatch<SetStateAction<XmltvDownloadProgress | null>>;
  initialLoadSettled: boolean;
  setInitialLoadSettled: Dispatch<SetStateAction<boolean>>;
  bootLoading: boolean;
  setBootLoading: Dispatch<SetStateAction<boolean>>;
  error: string | null;
  setError: Dispatch<SetStateAction<string | null>>;
}

export default function useGuideLoad(): GuideLoadController {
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
