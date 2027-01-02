import React from 'react';
import { StyleSheet, View } from 'react-native';

import { colors } from '../theme';
import Text from './GuideText';

export default function StreamFaultStrip({
  headline,
  detail,
}: {
  headline: string;
  detail: string;
}) {
  return (
    <View testID="stream-fault" style={styles.strip}>
      <Text style={styles.headline}>{headline}</Text>
      {detail !== '' ? (
        <Text style={styles.detail}>{detail}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    marginHorizontal: 8,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.error,
  },
  headline: {
    color: '#1a0000',
    fontSize: 18,
    fontWeight: '700',
  },
  detail: {
    color: '#1a0000',
    fontSize: 14,
    fontWeight: '700',
  },
});
