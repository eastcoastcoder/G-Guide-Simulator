import React, { type RefObject } from 'react';
import { StyleSheet, View } from 'react-native';

import Text from './GuideText';

export default function LivePreviewSlot({
  previewRef,
  caption,
  onLayout,
}: {
  previewRef: RefObject<View | null>;
  caption: string | null;
  onLayout: () => void;
}) {
  return (
    <View
      ref={previewRef}
      testID="live-preview"
      isTVSelectable={false}
      style={styles.preview}
      onLayout={onLayout}
    >
      {caption !== null ? (
        <View style={styles.caption} pointerEvents="none">
          <Text style={styles.captionText}>{caption}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  preview: {
    width: 240,
    height: 136,
    flexShrink: 0,
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  caption: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'flex-end',
    padding: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  captionText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
});
