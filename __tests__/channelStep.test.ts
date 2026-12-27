import {stepChannel} from '../src/channelStep';

const columns = [
  {id: 'a'},
  {id: 'gap'},
  {id: 'b'},
  {id: 'skip'},
  {id: 'c'},
];

function playable(column: {id: string}): boolean {
  return column.id !== 'gap' && column.id !== 'skip';
}

test('steps to the next playable column', () => {
  expect(stepChannel(columns, 'a', 'next', playable)).toEqual({id: 'b'});
});

test('steps to the previous playable column', () => {
  expect(stepChannel(columns, 'c', 'previous', playable)).toEqual({id: 'b'});
});

test('skips a run of unplayable columns', () => {
  expect(stepChannel(columns, 'b', 'next', playable)).toEqual({id: 'c'});
  expect(stepChannel(columns, 'b', 'previous', playable)).toEqual({id: 'a'});
});

test('stays at the ends without wrapping', () => {
  expect(stepChannel(columns, 'a', 'previous', playable)).toBeNull();
  expect(stepChannel(columns, 'c', 'next', playable)).toBeNull();
});

test('stays when the current column is the only playable one', () => {
  const only = [{id: 'only'}, {id: 'no'}];
  const isOnly = (column: {id: string}) => column.id === 'only';
  expect(stepChannel(only, 'only', 'next', isOnly)).toBeNull();
  expect(stepChannel(only, 'only', 'previous', isOnly)).toBeNull();
});

test('returns null when the current channel is not in the columns', () => {
  expect(stepChannel(columns, 'missing', 'next', playable)).toBeNull();
});
