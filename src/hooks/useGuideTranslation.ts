import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type Dispatch,
  type SetStateAction,
} from 'react';

import type { TranslationStatus } from '../components/GuideToast';

const TRANSLATION_TOAST_MS = 4000;

export interface GuideTranslationController {
  status: TranslationStatus | null;
  setStatus: Dispatch<SetStateAction<TranslationStatus | null>>;
  retry: number;
  setRetry: Dispatch<SetStateAction<number>>;
  requestRetry: () => void;
  clearRetry: () => void;
  clearRetryTimer: () => void;
  retryTimerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
}

export default function useGuideTranslation(): GuideTranslationController {
  const [translationStatus, setTranslationStatus] =
    useState<TranslationStatus | null>(null);
  const [translationRetry, setTranslationRetry] = useState(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deferredTranslationsRef = useRef(new Set<string>());

  useEffect(() => {
    if (translationStatus === null) {
      return;
    }
    const timer = setTimeout(() => {
      setTranslationStatus(null);
    }, TRANSLATION_TOAST_MS);
    return () => clearTimeout(timer);
  }, [translationStatus]);

  useEffect(() => () => {
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const requestRetry = useCallback(() => {
    setTranslationRetry(retry => retry + 1);
  }, []);

  const clearRetry = useCallback(() => {
    deferredTranslationsRef.current.clear();
  }, []);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    deferredTranslationsRef.current.clear();
  }, []);

  return {
    status: translationStatus,
    setStatus: setTranslationStatus,
    retry: translationRetry,
    setRetry: setTranslationRetry,
    requestRetry,
    clearRetry,
    clearRetryTimer,
    retryTimerRef,
  };
}
