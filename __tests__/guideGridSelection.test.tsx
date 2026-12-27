import React from 'react';
import ReactTestRenderer from 'react-test-renderer';

import GuideGrid, {type GuideGridColumn} from '../src/components/GuideGrid';
import type {GuideChannel, GuideProgram} from '../src/xmltv';

const now = 1_700_000_000_000;

function program(id: string, channelId: string): GuideProgram {
  return {
    id,
    channelId,
    title: id,
    description: '',
    genre: 'ニュース',
    startMs: now - 60_000,
    endMs: now + 60_000,
  };
}

function channel(id: string, name: string): GuideChannel {
  return {
    id,
    name,
    type: 'GR',
    number: '1',
    programs: [program(`${id}-now`, id)],
  };
}

function column(index: number, id: string, name: string): GuideGridColumn {
  const guideChannel = channel(id, name);
  return {
    channel: guideChannel,
    columnIndex: index,
    programs: guideChannel.programs.map(item => ({
      program: item,
      top: 40,
      height: 80,
    })),
  };
}

const columns = [column(0, 'gd011', 'First'), column(1, 'gd021', 'Second')];

function grid(highlightedId: string, selectedProgramId: string) {
  return (
    <GuideGrid
      columns={columns}
      columnCount={columns.length}
      columnWidth={140}
      trackWidth={400}
      programViewport={400}
      gridContentHeight={800}
      hourHeight={72}
      marks={[]}
      language="English"
      now={now}
      highlightedId={highlightedId}
      selectedProgramId={selectedProgramId}
      preferredToken={null}
      bodyRef={{current: null}}
      timeLeftRef={{current: null}}
      timeRightRef={{current: null}}
      horizontalRef={{current: null}}
      onScrollX={() => undefined}
      onScrollY={() => undefined}
      onProgramFocus={() => undefined}
      onProgramPress={() => undefined}
    />
  );
}

function indicatorProgramId(renderer: ReactTestRenderer.ReactTestRenderer) {
  const indicators = renderer.root.findAll(
    node =>
      node.props.testID === 'selected-program-indicator' &&
      typeof node.parent?.props.accessibilityLabel === 'string',
  );
  expect(indicators).toHaveLength(1);
  return indicators[0].parent?.props.accessibilityLabel as string;
}

test('the red indicator stays on the selected programme while highlight moves', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(grid('gd011-now', 'gd011-now'));
  });
  await ReactTestRenderer.act(() => {
    renderer.update(grid('gd021-now', 'gd011-now'));
  });
  expect(indicatorProgramId(renderer!)).toContain('gd011-now');
});

test('the red indicator moves when the selected programme changes', async () => {
  let renderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(grid('gd021-now', 'gd011-now'));
  });
  await ReactTestRenderer.act(() => {
    renderer.update(grid('gd021-now', 'gd021-now'));
  });
  expect(indicatorProgramId(renderer!)).toContain('gd021-now');
});
