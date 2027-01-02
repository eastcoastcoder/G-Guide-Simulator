import React from 'react';
import { StyleSheet, View } from 'react-native';

export default function FocusCursor({
  enabled,
  position,
}: {
  enabled: boolean;
  position: { x: number; y: number } | null;
}) {
  if (!enabled || position === null) {
    return null;
  }
  return (
    <View
      testID="focus-cursor"
      pointerEvents="none"
      style={[
        styles.cursor,
        { left: position.x - 26, top: position.y - 30 },
      ]}
    >
      <View style={styles.hand}>☝</View>
      <View style={styles.cuff} />
    </View>
  );
}

const styles = StyleSheet.create({
  cursor: {
    position: 'absolute',
    width: 52,
    height: 60,
    zIndex: 100,
  },
  hand: {
    position: 'absolute',
    top: -5,
    left: 0,
    color: '#ffffff',
    fontSize: 56,
    lineHeight: 60,
  },
  cuff: {
    position: 'absolute',
    bottom: 1,
    left: 13,
    width: 23,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#168bff',
  },
});
