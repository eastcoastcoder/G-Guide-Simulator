# Keep the live preview in a stable position

## Bug

The live preview keeps shifting position and is currently too high, covering
other channel types. It should stay anchored in its intended guide area without
obscuring channel-type controls or content.

## Approach

Trace how the preview's React Native layout is measured and how its native
`TvView` frame is positioned. Identify why the frame moves or is offset too
high, then make the smallest change that keeps the preview aligned with its
container across guide layout and channel-type changes. Add focused coverage
using existing project patterns.

## Expected files

- `src/GuideScreen.tsx` for preview container layout and frame measurement.
- `android/app/src/main/java/com/mytvapp/LivePreviewModule.kt` if native frame
  positioning needs correction (update this list before editing source).
- Focused test file(s) for the behavior, if supported by existing patterns.
- This bug spec.

## Verification

- Verify the preview remains stable in its intended location as the guide and
  channel type change.
- Verify the preview does not cover channel-type controls or content.
- Run focused tests and relevant project checks.
