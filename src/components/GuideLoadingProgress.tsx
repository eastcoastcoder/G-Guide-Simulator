import React from 'react';
import { StyleSheet, View } from 'react-native';

import { copy, type UiLanguage } from '../copy';
import { chrome } from '../theme';
import type { XmltvDownloadProgress } from '../xmltv';
import Text from './GuideText';

export default function GuideLoadingProgress({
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
        style={styles.track}
      >
        <View
          style={[
            styles.segment,
            { width: `${percent ?? 0}%` },
          ]}
        />
      </View>
      <Text style={styles.label}>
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

const styles = StyleSheet.create({
  track: {
    width: '100%',
    maxWidth: 480,
    height: 6,
    marginTop: 8,
    overflow: 'hidden',
    borderRadius: 3,
    backgroundColor: '#444444',
  },
  segment: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: chrome.green,
  },
  label: {
    color: chrome.muted,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 6,
  },
});
