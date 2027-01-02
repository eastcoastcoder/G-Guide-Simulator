import { useState } from 'react';

export default function useGuideNavigation() {
  const [topControlsPreferred, setTopControlsPreferred] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);
  return {
    topControlsPreferred,
    setTopControlsPreferred,
    settingsVisible,
    setSettingsVisible,
  };
}
