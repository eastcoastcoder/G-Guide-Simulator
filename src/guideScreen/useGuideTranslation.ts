import { useEffect, useState } from 'react';

import type { TranslationStatus } from '../components/GuideToast';

const TRANSLATION_TOAST_MS = 4000;

export default function useGuideTranslation() {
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

  return {
    translationStatus,
    setTranslationStatus,
    translationRetry,
    setTranslationRetry,
  };
}
