# Keep the TV awake while the guide is idle

## Bug

When the guide is left open without any keypresses, the TV can enter its
screensaver. The guide should keep the TV awake while it is visible, including
before the first keypress.

## Approach

Investigate how the guide and Android TV host handle screen-awake/idle behavior.
Ensure the visible guide prevents the system screensaver from starting without
requiring user input, and that normal screensaver behavior can resume when the
guide is no longer active. Add focused coverage using the existing project
patterns.

## Expected files

- Android TV guide or host code that controls screen-awake behavior (identify
  during implementation and update this list before editing source).
- Focused test file(s) for the behavior, if supported by the existing patterns.
- This bug spec.

## Verification

- Verify that leaving the guide open without keypresses does not start the
  screensaver.
- Verify that leaving the guide no longer suppresses the screensaver.
- Run the focused tests and relevant project checks.
