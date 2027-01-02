import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { copy, type UiLanguage } from '../copy';
import { chrome } from '../theme';
import Text from './GuideText';

function ColorKey({
  color,
  label,
  disabled,
  onPress,
}: {
  color: string;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ focused }) => [
        styles.button,
        disabled && styles.disabled,
        focused && styles.focused,
      ]}
    >
      <View style={[styles.keyDot, { backgroundColor: color }]} />
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function GuideFooter({
  language,
  bottom,
  guideLoaded,
  dayIndex,
  dayCount,
  topControlsPreferred,
  onSubmenu,
  onBack,
  onPreviousDay,
  onNextDay,
  onJumpToNow,
  onCycleChannelType,
}: {
  language: UiLanguage;
  bottom: number;
  guideLoaded: boolean;
  dayIndex: number;
  dayCount: number;
  topControlsPreferred: boolean;
  onSubmenu: () => void;
  onBack: () => void;
  onPreviousDay: () => void;
  onNextDay: () => void;
  onJumpToNow: () => void;
  onCycleChannelType: () => void;
}) {
  return (
    <View style={[styles.footer, { paddingBottom: bottom }]}>
      <View style={styles.group}>
        <Pressable
          accessibilityLabel="Submenu"
          isTVSelectable={topControlsPreferred}
          onPress={onSubmenu}
          style={({ focused }) => [
            styles.button,
            focused && styles.focused,
          ]}
        >
          <Text style={styles.icon}>Ｓ</Text>
          <Text style={styles.label} numberOfLines={1}>
            {copy(language).footerSubmenu}
          </Text>
        </Pressable>
        <Pressable
          accessibilityLabel="Back"
          isTVSelectable={topControlsPreferred}
          onPress={onBack}
          style={({ focused }) => [
            styles.button,
            focused && styles.focused,
          ]}
        >
          <Text style={styles.icon}>○</Text>
          <Text style={styles.label} numberOfLines={1}>
            {copy(language).footerBack}
          </Text>
        </Pressable>
      </View>
      <View style={styles.group}>
        <ColorKey
          color={chrome.blue}
          label={copy(language).footerPreviousDay}
          disabled={!guideLoaded || dayIndex <= 0}
          onPress={onPreviousDay}
        />
        <ColorKey
          color={chrome.red}
          label={copy(language).footerNextDay}
          disabled={!guideLoaded || dayIndex < 0 || dayIndex >= dayCount - 1}
          onPress={onNextDay}
        />
        <ColorKey
          color={chrome.green}
          label={copy(language).footerCurrentGuide}
          disabled={!guideLoaded}
          onPress={onJumpToNow}
        />
        <ColorKey
          color={chrome.yellow}
          label={copy(language).footerChannelView}
          disabled={!guideLoaded}
          onPress={onCycleChannelType}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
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
  group: {
    flexDirection: 'row',
    flexShrink: 0,
    alignItems: 'center',
    gap: 10,
  },
  button: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
    paddingHorizontal: 2,
  },
  icon: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '800',
  },
  label: {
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
  focused: {
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  disabled: {
    opacity: 0.35,
  },
});
