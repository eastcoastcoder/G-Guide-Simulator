export type ChannelStepDirection = 'next' | 'previous';

export function stepChannel<T extends {id: string}>(
  columns: readonly T[],
  currentChannelId: string,
  direction: ChannelStepDirection,
  isPlayable: (column: T) => boolean,
): T | null {
  const start = columns.findIndex(column => column.id === currentChannelId);
  if (start < 0) {
    return null;
  }
  const delta = direction === 'next' ? 1 : -1;
  for (
    let index = start + delta;
    index >= 0 && index < columns.length;
    index += delta
  ) {
    const column = columns[index];
    if (isPlayable(column)) {
      return column;
    }
  }
  return null;
}
