import React, { type RefObject } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { copy, type UiLanguage } from '../copy';
import { formatHeaderStamp } from '../guideTime';
import { chrome } from '../theme';
import type { ChannelType } from '../xmltv';
import Text from './GuideText';

export default function GuideBrandRow({
  language,
  channelType,
  now,
  guideLoaded,
  topControlsPreferred,
  settingsVisible,
  settingsButtonRef,
  selectedDayHandle,
  onOpenSettings,
}: {
  language: UiLanguage;
  channelType: ChannelType | null;
  now: number;
  guideLoaded: boolean;
  topControlsPreferred: boolean;
  settingsVisible: boolean;
  settingsButtonRef: RefObject<View | null>;
  selectedDayHandle: number | undefined;
  onOpenSettings: () => void;
}) {
  const title = copy(language).guideTitles[channelType ?? 'GR'];
  const displayContent = copy(language).displayContent[channelType ?? 'GR'];
  return (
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
        focusable={!guideLoaded || topControlsPreferred}
        isTVSelectable={topControlsPreferred || !guideLoaded}
        hasTVPreferredFocus={!guideLoaded && !settingsVisible}
        nextFocusDown={selectedDayHandle}
        onPressIn={onOpenSettings}
        onPress={onOpenSettings}
        style={({ focused }) => [
          styles.settingsButton,
          focused && styles.focusedControl,
        ]}
      >
        <Text style={styles.loadLabel}>{copy(language).settings}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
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
  focusedControl: {
    borderWidth: 2,
    borderColor: '#ffffff',
  },
});
