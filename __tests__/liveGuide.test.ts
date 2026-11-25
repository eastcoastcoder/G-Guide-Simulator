import {guideFromLiveListings} from '../src/liveGuide';

describe('guideFromLiveListings', () => {
  test('cleans names and classifies provider ids', () => {
    const guide = guideFromLiveListings(
      [
        {
          id: '10',
          inputId: 'by.stari4ek.tvirl/test',
          displayName: '*Prefix: ＮＨＫ総合',
          displayNumber: '011',
          internalProviderId: 'xmltv:gd011',
        },
        {
          id: '20',
          inputId: 'by.stari4ek.tvirl/test',
          displayName: '*Prefix: ＢＳ',
          displayNumber: '101',
          internalProviderId: 'xmltv:bs1',
        },
      ],
      [],
      Date.now(),
    );

    expect(guide?.channels.map(channel => [
      channel.name,
      channel.type,
      channel.number,
    ])).toEqual([
      ['ＮＨＫ総合', 'GR', '011'],
      ['ＢＳ', 'BS', '101'],
    ]);
  });

  test('assigns programmes and skips invalid ranges', () => {
    const now = Date.now();
    const guide = guideFromLiveListings(
      [
        {
          id: '10',
          inputId: 'by.stari4ek.tvirl/test',
          displayName: 'Channel',
          displayNumber: '10',
        },
      ],
      [
        {
          channelId: '10',
          title: 'Valid',
          description: 'Description',
          genre: 'news',
          startMs: now - 1000,
          endMs: now + 1000,
        },
        {
          channelId: '10',
          title: 'Invalid',
          description: '',
          genre: '',
          startMs: now,
          endMs: now,
        },
      ],
      now,
    );

    expect(guide?.channels[0].programs).toHaveLength(1);
    expect(guide?.channels[0].programs[0]).toMatchObject({
      id: `live-10-${now - 1000}`,
      channelId: 'live:10',
      title: 'Valid',
      description: 'Description',
      genre: 'news',
    });
  });

  test('adds a placeholder for a channel without programmes', () => {
    const now = Date.now();
    const guide = guideFromLiveListings(
      [
        {
          id: '30',
          inputId: 'by.stari4ek.tvirl/test',
          displayName: '*JP: 空チャンネル',
          displayNumber: '30',
        },
      ],
      [],
      now,
    );

    expect(guide?.channels[0].programs).toHaveLength(1);
    expect(guide?.channels[0].programs[0]).toMatchObject({
      title: '空チャンネル',
      channelId: 'live:30',
    });
  });

  test('returns null when no channels are available', () => {
    expect(guideFromLiveListings([], [], Date.now())).toBeNull();
  });
});
