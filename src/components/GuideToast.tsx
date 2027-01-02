import React from 'react';
import { StyleSheet, View } from 'react-native';

import { copy, type UiLanguage } from '../copy';
import { colors } from '../theme';
import Text from './GuideText';

export type TranslationStatus =
  | { kind: 'translating'; textCount: number }
  | { kind: 'complete'; textCount: number }
  | { kind: 'not-needed' }
  | { kind: 'partial'; failedCount: number }
  | { kind: 'failed' };

export function translationToastMessage(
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

export default function GuideToast({
  status,
  language,
  bottom,
}: {
  status: TranslationStatus;
  language: UiLanguage;
  bottom: number;
}) {
  return (
    <View
      pointerEvents="none"
      testID="guide-toast"
      accessibilityLiveRegion="polite"
      style={[styles.toast, { bottom }]}
    >
      <View style={styles.card}>
        <Text
          style={
            status.kind === 'partial' || status.kind === 'failed'
              ? styles.error
              : styles.text
          }
        >
          {translationToastMessage(status, language)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 48,
    right: 48,
    zIndex: 40,
    alignItems: 'center',
  },
  card: {
    maxWidth: 720,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(48, 48, 48, 0.94)',
  },
  text: {
    color: '#f2f2f2',
    fontSize: 14,
    textAlign: 'center',
  },
  error: {
    color: colors.error,
    fontSize: 14,
    textAlign: 'center',
  },
});
