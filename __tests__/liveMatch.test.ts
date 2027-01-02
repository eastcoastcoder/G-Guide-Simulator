import {
  matchLiveChannel,
  matchPlaylistStream,
  parsePlaylistEpgUrl,
  parsePlaylistIdentities,
  type LiveChannelRef,
  type PlaylistIdentity,
} from '../src/liveMatch';

const guide = {
  id: 'xmltv:gd011',
  name: 'NHK総合',
  number: '011',
  serviceNumber: '011',
};

const live: LiveChannelRef[] = [
  {
    id: '101',
    inputId: 'by.stari4ek.tvirl/.IptvTvInputService',
    displayName: 'NHK General',
    displayNumber: '011',
  },
  {
    id: '102',
    inputId: 'by.stari4ek.tvirl/.IptvTvInputService',
    displayName: '*GROUP:NHK総合',
    displayNumber: '027',
  },
];

test('matches tvg-id and playlist title', () => {
  const playlist = parsePlaylistIdentities(
    '#EXTM3U\n#EXTINF:-1 tvg-id="gd011" tvg-name="NHK General",NHK General\nhttp://example.test/stream',
  );
  expect(matchLiveChannel(guide, playlist, live)?.id).toBe('101');
});

test('matches Live Channels provider id when names and numbers differ', () => {
  const liveWithProviderId: LiveChannelRef[] = [
    {
      ...live[0],
      displayName: 'Provider channel name',
      displayNumber: '1',
      internalProviderId: 'gd011',
    },
  ];
  expect(matchLiveChannel(guide, [], liveWithProviderId)?.id).toBe('101');
});

test('matches tvg-id and tvg-chno', () => {
  const playlist: PlaylistIdentity[] = [
    { tvgId: 'gd011', tvgChno: '027', title: 'Other name' },
  ];
  expect(matchLiveChannel(guide, playlist, live)?.id).toBe('102');
});

test('matches display name including a leading group prefix', () => {
  expect(
    matchLiveChannel(
      { ...guide, name: 'NHK総合' },
      [],
      live,
    )?.id,
  ).toBe('102');
});

test('matches guide service number', () => {
  expect(
    matchLiveChannel(
      { id: 'xmltv:other', name: 'Unknown', number: '011', serviceNumber: '011' },
      [],
      live,
    )?.id,
  ).toBe('101');
});

test('returns no match', () => {
  expect(
    matchLiveChannel(
      { id: 'xmltv:none', name: 'No channel', number: '999', serviceNumber: '999' },
      [],
      live,
    ),
  ).toBeNull();
});

test('handles a null guide channel id', () => {
  const malformedGuide = {
    id: null,
    name: 'Unknown',
    number: '999',
    serviceNumber: '999',
  } as unknown as typeof guide;
  expect(matchLiveChannel(malformedGuide, [], live)).toBeNull();
});

test('parser keeps stream URLs', () => {
  const playlist = parsePlaylistIdentities(
    '#EXTM3U\n#EXTINF:-1 tvg-id="gd011",NHK総合\nhttp://example.test/stream.m3u8',
  );
  expect(playlist).toEqual([
    {
      tvgId: 'gd011',
      tvgName: undefined,
      tvgChno: undefined,
      tvgLogo: undefined,
      title: 'NHK総合',
      streamUrl: 'http://example.test/stream.m3u8',
    },
  ]);
});

test('reads an optional tvg-logo', () => {
  const playlist = parsePlaylistIdentities(
    '#EXTM3U\n#EXTINF:-1 tvg-id="gd011" tvg-logo="https://example.com/logo.png",NHK総合\nhttps://example.test/stream.m3u8',
  );
  expect(playlist[0]?.tvgLogo).toBe('https://example.com/logo.png');
});

test('skips comment lines between EXTINF and the stream URL', () => {
  const playlist = parsePlaylistIdentities(
    '#EXTM3U\n#EXTINF:-1 tvg-id="gd011",NHK総合\n#EXTGRP,News\n#EXTVLCOPT:http-referrer=test\nhttps://example.test/stream.m3u8',
  );
  expect(playlist[0]?.streamUrl).toBe(
    'https://example.test/stream.m3u8',
  );
});

test('matches playlist streams by tvg-id, name, and channel number', () => {
  expect(
    matchPlaylistStream(
      guide,
      parsePlaylistIdentities(
        '#EXTM3U\n#EXTINF:-1 tvg-id="gd011",NHK総合\nhttp://example.test/by-id.m3u8',
      ),
    ),
  ).toBe('http://example.test/by-id.m3u8');
  expect(
    matchPlaylistStream(
      guide,
      parsePlaylistIdentities(
        '#EXTM3U\n#EXTINF:-1 tvg-name="NHK General",NHK総合\nhttps://example.test/by-name.m3u8',
      ),
    ),
  ).toBe('https://example.test/by-name.m3u8');
});

test('prefers tvg-id over a later name hit', () => {
  const playlist = parsePlaylistIdentities(
    '#EXTM3U\n#EXTINF:-1 tvg-name="NHK General",NHK総合\nhttps://example.test/name.m3u8\n#EXTINF:-1 tvg-id="gd011",Later\nhttp://example.test/id.m3u8',
  );
  expect(matchPlaylistStream(guide, playlist)).toBe(
    'http://example.test/id.m3u8',
  );
});

test('does not match a non-http stream and returns no match', () => {
  expect(
    matchPlaylistStream(
      guide,
      parsePlaylistIdentities(
        '#EXTM3U\n#EXTINF:-1 tvg-id="gd011",NHK総合\nrtmp://example.test/stream',
      ),
    ),
  ).toBeNull();
  expect(
    matchPlaylistStream(
      {id: 'xmltv:none', name: 'No channel', number: '999', serviceNumber: '999'},
      parsePlaylistIdentities(
        '#EXTM3U\n#EXTINF:-1 tvg-id="gd011",NHK総合\nhttps://example.test/stream.m3u8',
      ),
    ),
  ).toBeNull();
});

test('extracts EPG URL from M3U headers', () => {
  expect(
    parsePlaylistEpgUrl(
      '#EXTM3U url-tvg="https://example.test/guide.xml.gz"\n#EXTINF:-1,Channel',
    ),
  ).toBe('https://example.test/guide.xml.gz');
  expect(
    parsePlaylistEpgUrl(
      '#EXTM3U x-tvg-url="https://example.test/epg.xml"\n#EXTINF:-1,Channel',
    ),
  ).toBe('https://example.test/epg.xml');
  expect(parsePlaylistEpgUrl('#EXTM3U\n#EXTINF:-1,Channel')).toBeNull();
  expect(
    parsePlaylistEpgUrl(
      '#EXTM3U url-tvg="ftp://example.test/old.xml, https://example.test/guide.xml.gz, http://example.test/other.xml"\n#EXTINF:-1,Channel',
    ),
  ).toBe('https://example.test/guide.xml.gz');
  expect(
    parsePlaylistEpgUrl(
      '#EXTM3U url-tvg="ftp://example.test/old.xml" x-tvg-url="http://example.test/epg.xml"\n#EXTINF:-1,Channel',
    ),
  ).toBe('http://example.test/epg.xml');
});
