import {previewProgramId, type AiringColumn} from '../src/selectedProgram';

const now = 1_000;
const columns: AiringColumn[] = [
  {
    channelId: 'first',
    programs: [{id: 'first-now', startMs: 0, endMs: 2_000}],
  },
  {
    channelId: 'second',
    programs: [
      {id: 'second-past', startMs: 0, endMs: 500},
      {id: 'second-now', startMs: 500, endMs: 2_000},
      {id: 'second-later', startMs: 2_000, endMs: 3_000},
    ],
  },
];

test('the preview programme starts on the first channel that is on air', () => {
  expect(previewProgramId(columns, null, now)).toBe('first-now');
});

test('the preview programme is the on-air show of the selected channel', () => {
  expect(previewProgramId(columns, 'second', now)).toBe('second-now');
});

test('a future programme on the selected channel is not the red indicator', () => {
  expect(previewProgramId(columns, 'second', now)).toBe('second-now');
});
