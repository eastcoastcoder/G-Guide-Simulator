import {formatClockHM, playbackBannerModel} from '../src/playbackBanner';
import type {GuideChannel, GuideProgram} from '../src/xmltv';

function channel(overrides: Partial<GuideChannel> = {}): GuideChannel {
  return {
    id: 'xmltv:gd071',
    name: 'Test Channel',
    type: 'GR',
    number: '1',
    programs: [],
    ...overrides,
  };
}

function program(startMs: number, endMs: number, title = 'Test Programme'): GuideProgram {
  return {
    id: 'program',
    channelId: 'xmltv:gd071',
    title,
    description: '',
    genre: '',
    startMs,
    endMs,
  };
}

test('formats terrestrial service and remote numbers', () => {
  const model = playbackBannerModel(channel(), null, Date.now(), 'Japanese');
  expect(model).toMatchObject({
    serviceLabel: '地上D',
    serviceNumber: '071',
    remoteNumber: '7',
    showRemote: true,
  });
});

test('formats BS service and remote numbers', () => {
  const model = playbackBannerModel(
    channel({id: 'xmltv:bs244', name: 'BS 244', type: 'BS'}),
    null,
    Date.now(),
    'Japanese',
  );
  expect(model).toMatchObject({
    serviceLabel: 'BS',
    serviceNumber: '244',
    remoteNumber: '2',
    showRemote: true,
  });
});

test('formats service and remote numbers for a BS channel', () => {
  const model = playbackBannerModel(
    channel({id: 'xmltv:bs002', name: 'BS 2', type: 'BS'}),
    null,
    Date.now(),
    'Japanese',
  );
  expect(model).toMatchObject({
    serviceLabel: 'BS',
    serviceNumber: '002',
    remoteNumber: '2',
    showRemote: true,
  });
});

test('formats elapsed and remaining durations', () => {
  const now = Date.UTC(2026, 0, 1, 12, 0, 0);
  const current = program(now - 18 * 60_000, now + 58 * 60_000);
  const next = program(now + 58 * 60_000, now + 148 * 60_000, 'Next Programme');
  const model = playbackBannerModel(
    channel({programs: [current, next]}),
    current,
    now,
    'Japanese',
  );
  expect(model.elapsed).toBe('0:18');
  expect(model.remaining).toBe('0:58');
  expect(model.title).toBe('Test Programme');
  expect(model.nextTitle).toBe('Next Programme');

  const start = now;
  const atStart = playbackBannerModel(
    channel(),
    program(start, start + 90 * 60_000),
    start,
    'Japanese',
  );
  expect(atStart.elapsed).toBe('0:00');
  expect(atStart.remaining).toBe('1:30');
});

test('formats a JST clock', () => {
  expect(formatClockHM(Date.UTC(2026, 0, 1, 15, 39, 0))).toBe('0:39');
});

test('uses channel title and blank times without a programme', () => {
  const model = playbackBannerModel(
    channel({name: '  NHK総合  '}),
    null,
    Date.now(),
    'Japanese',
  );
  expect(model.title).toBe('NHK総合');
  expect(model.nextTitle).toBe('');
  expect(model.elapsed).toBe('');
  expect(model.remaining).toBe('');
});

test('uses English picture and audio labels', () => {
  const model = playbackBannerModel(channel(), null, Date.now(), 'English');
  expect(model.pictureLabel).toBe('Picture');
  expect(model.pictureValue).toBe('Full');
  expect(model.audioLabel).toBe('Audio');
  expect(model.audioValue).toBe('Stereo');
});
