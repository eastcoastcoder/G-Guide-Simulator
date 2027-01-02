import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type RefObject,
} from 'react';
import { UIManager, type View } from 'react-native';

import {
  loadFocusCursorEnabled,
  saveFocusCursorEnabled,
} from '../sources';

export interface FocusCursorController {
  enabled: boolean;
  position: { x: number; y: number } | null;
  dirtyRef: MutableRefObject<boolean>;
  updatePosition: (target: number, screenRef: RefObject<View | null>) => void;
  toggle: () => Promise<void>;
  restore: () => Promise<boolean>;
  setEnabled: (enabled: boolean) => void;
  setPosition: (position: { x: number; y: number } | null) => void;
}

export default function useGuideFocusCursor(): FocusCursorController {
  const [focusCursorEnabled, setFocusCursorEnabled] = useState(true);
  const [focusCursorPosition, setFocusCursorPosition] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const dirtyRef = useRef(false);

  const toggle = useCallback(async (): Promise<void> => {
    const next = !focusCursorEnabled;
    dirtyRef.current = true;
    setFocusCursorEnabled(next);
    await saveFocusCursorEnabled(next);
  }, [focusCursorEnabled]);

  const restore = useCallback(async (): Promise<boolean> => {
    if (dirtyRef.current) {
      return false;
    }
    const enabled = await loadFocusCursorEnabled();
    setFocusCursorEnabled(enabled);
    return true;
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadFocusCursorEnabled()
      .then(enabled => {
        if (!cancelled && !dirtyRef.current) {
          setFocusCursorEnabled(enabled);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const updatePosition = useCallback(
    (target: number, screenRef: RefObject<View | null>) => {
      UIManager.measureInWindow(
        target,
        (x, y, width, height) => {
          screenRef.current?.measureInWindow((screenX, screenY) => {
            setFocusCursorPosition({
              x: x + width / 2 - screenX,
              y: y + height / 2 - screenY,
            });
          });
        },
      );
    },
    [],
  );

  return {
    enabled: focusCursorEnabled,
    position: focusCursorPosition,
    dirtyRef,
    updatePosition,
    toggle,
    restore,
    setEnabled: setFocusCursorEnabled,
    setPosition: setFocusCursorPosition,
  };
}
