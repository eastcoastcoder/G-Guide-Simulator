import React from 'react';
import { StyleSheet, View } from 'react-native';

import { copy, type UiLanguage } from '../copy';
import { chrome } from '../theme';
import type { XmltvDownloadProgress } from '../xmltv';
import Text from './GuideText';
import GuideLoadingProgress from './GuideLoadingProgress';

export default function GuideEmptyState({
  language,
  progress,
  loading,
  error,
}: {
  language: UiLanguage;
  progress: XmltvDownloadProgress | null;
  loading: boolean;
  error: string | null;
}) {
  return (
    <View pointerEvents="box-none" style={styles.empty}>
      {loading ? (
        <>
          <Text style={styles.body}>{copy(language).loadingBody}</Text>
          <GuideLoadingProgress language={language} progress={progress} />
        </>
      ) : error === null ? (
        <>
          <Text style={styles.title}>{copy(language).emptyTitle}</Text>
          <Text style={styles.body}>{copy(language).emptyBody}</Text>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  title: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 8,
  },
  body: {
    color: chrome.muted,
    fontSize: 15,
    lineHeight: 22,
  },
});
