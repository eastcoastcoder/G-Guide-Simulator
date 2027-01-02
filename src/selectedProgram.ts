export interface AiringProgram {
  id: string;
  startMs: number;
  endMs: number;
}

export interface AiringColumn {
  channelId: string;
  programs: readonly AiringProgram[];
}

export function airingColumns(
  source: readonly {
    channel: { id: string };
    programs: readonly { program: AiringProgram }[];
  }[],
): AiringColumn[] {
  return source.map(column => ({
    channelId: column.channel.id,
    programs: column.programs.map(item => item.program),
  }));
}

/** Programme the corner preview is showing for the selected channel. */
export function previewProgramId(
  columns: readonly AiringColumn[],
  selectedChannelId: string | null,
  now: number,
): string | null {
  const selected =
    selectedChannelId === null
      ? null
      : columns.find(column => column.channelId === selectedChannelId) ?? null;
  const withAiring = columns.find(column =>
    column.programs.some(
      program => program.startMs <= now && program.endMs > now,
    ),
  );
  const column = selected ?? withAiring ?? columns[0] ?? null;
  if (column === null) {
    return null;
  }
  return (
    column.programs.find(
      program => program.startMs <= now && program.endMs > now,
    )?.id ?? null
  );
}
