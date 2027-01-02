import { useState } from 'react';

import {
  loadFocusCursorEnabled,
  saveFocusCursorEnabled,
} from '../sources';

export default function useFocusCursor() {
  const [focusCursorEnabled, setFocusCursorEnabled] = useState(true);
  const [focusCursorPosition, setFocusCursorPosition] = useState<{
    x: number;
    y: number;
  } | null>(null);

  async function toggleFocusCursor(): Promise<void> {
    const next = !focusCursorEnabled;
    setFocusCursorEnabled(next);
    await saveFocusCursorEnabled(next);
  }

  async function restoreFocusCursor(): Promise<void> {
    setFocusCursorEnabled(await loadFocusCursorEnabled());
  }

  return {
    focusCursorEnabled,
    setFocusCursorEnabled,
    focusCursorPosition,
    setFocusCursorPosition,
    toggleFocusCursor,
    restoreFocusCursor,
  };
}
