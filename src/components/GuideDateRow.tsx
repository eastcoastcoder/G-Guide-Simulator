import React, { type RefObject } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { copy, type UiLanguage } from '../copy';
import { formatDayTab } from '../guideTime';
import { chrome } from '../theme';
import type { ChannelType, XmltvGuide } from '../xmltv';
import Text from './GuideText';

export default function GuideDateRow({
  guide,
  language,
  channelType,
  dayStart,
  days,
  dayIndex,
  topControlsPreferred,
  selectedDayRef,
  settingsButtonHandle,
  onChannelType,
  onSelectDay,
}: {
  guide: XmltvGuide;
  language: UiLanguage;
  channelType: ChannelType;
  dayStart: number;
  days: number[];
  dayIndex: number;
  topControlsPreferred: boolean;
  selectedDayRef: RefObject<View | null>;
  settingsButtonHandle: number | undefined;
  onChannelType: (type: ChannelType) => void;
  onSelectDay: (day: number) => void;
}) {
  return (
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
            onPress={() => onChannelType(type)}
            style={({ focused }) => [
              styles.chip,
              type === channelType && styles.chipSelected,
              focused && styles.focused,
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
              nextFocusUp={settingsButtonHandle}
              onPress={() => onSelectDay(day)}
              style={({ focused }) => [
                styles.dayTab,
                selected && styles.dayTabSelected,
                focused && styles.focused,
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
          onPress={() => {
            if (dayIndex >= 0 && dayIndex < days.length - 1) {
              onSelectDay(days[dayIndex + 1]);
            }
          }}
          style={({ focused }) => [
            styles.dayMore,
            focused && styles.focused,
            (dayIndex < 0 || dayIndex >= days.length - 1) &&
              styles.disabled,
          ]}
        >
          <Text style={styles.dayMoreLabel}>＞</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  dateRow: {
    minHeight: 34,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  typeScroller: { flexGrow: 0, maxWidth: 280 },
  typeRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  chip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 2,
  },
  chipSelected: { backgroundColor: chrome.green },
  chipLabel: {
    color: chrome.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  chipLabelSelected: { color: '#ffffff' },
  dayScroller: { flex: 1 },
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
  dayTabSelected: { backgroundColor: chrome.tabSelected },
  dayTabText: {
    color: chrome.tabText,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 18,
  },
  dayTabTextSelected: { color: chrome.tabSelectedText },
  dayMore: { paddingHorizontal: 6, paddingVertical: 3 },
  dayMoreLabel: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  focused: { borderWidth: 2, borderColor: '#ffffff' },
  disabled: { opacity: 0.35 },
});
