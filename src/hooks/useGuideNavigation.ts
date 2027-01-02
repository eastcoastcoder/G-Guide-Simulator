import {
  useCallback,
  useRef,
  useState,
  type MutableRefObject,
  type RefObject,
} from 'react';
import type { View } from 'react-native';

export interface GuideNavigationController {
  topControlsPreferred: boolean;
  settingsVisible: boolean;
  settingsVisibleRef: MutableRefObject<boolean>;
  topControlsPreferredRef: MutableRefObject<boolean>;
  settingsButtonRef: RefObject<View | null>;
  selectedDayRef: RefObject<View | null>;
  openSettings: () => void;
  closeSettings: () => void;
  preferTopControls: (preferred: boolean) => void;
  setSettingsVisible: (visible: boolean) => void;
  setTopControlsPreferred: (preferred: boolean) => void;
}

export default function useGuideNavigation(): GuideNavigationController {
  const [topControlsPreferred, setTopControlsPreferredState] =
    useState(false);
  const [settingsVisible, setSettingsVisibleState] = useState(false);
  const settingsVisibleRef = useRef(false);
  const topControlsPreferredRef = useRef(false);
  const settingsButtonRef = useRef<View>(null);
  const selectedDayRef = useRef<View>(null);

  const setSettingsVisible = useCallback((visible: boolean) => {
    settingsVisibleRef.current = visible;
    setSettingsVisibleState(visible);
  }, []);

  const setTopControlsPreferred = useCallback((preferred: boolean) => {
    topControlsPreferredRef.current = preferred;
    setTopControlsPreferredState(preferred);
  }, []);

  const openSettings = useCallback(() => {
    setSettingsVisible(true);
    setTopControlsPreferred(false);
  }, [setSettingsVisible, setTopControlsPreferred]);

  const closeSettings = useCallback(() => {
    setSettingsVisible(false);
  }, [setSettingsVisible]);

  return {
    topControlsPreferred,
    settingsVisible,
    settingsVisibleRef,
    topControlsPreferredRef,
    settingsButtonRef,
    selectedDayRef,
    openSettings,
    closeSettings,
    preferTopControls: setTopControlsPreferred,
    setSettingsVisible,
    setTopControlsPreferred,
  };
}
