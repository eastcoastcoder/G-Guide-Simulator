# Full-view channel step and Select-returns-to-EPG specs

Write two spec folders only. Do not change application source, tests, native code, or `AGENTS.md`. Do not implement the feature or the bug. Leave every task inside the new `tasks.md` files unchecked.

Full view is `playbackActive` in `src/GuideScreen.tsx`. The second Select on the current programme calls `liveChannels.enterStreamPlayback` or `liveChannels.enterPlayback` (`src/GuideScreen.tsx` `onProgramPress`, around the `selectedPreviewChannelId` match). `LivePreviewModule.enterStreamPlayback` calls `prepareStream`, which releases ExoPlayer and prepares the URL again, so another Select reloads the same channel. Back already leaves full view through `handleBack`: clear `playbackActive`, `hidePlaybackBanner`, `exitPlayback` (corner preview stays; playback is not stopped).

Channel keys already reach JS. `ReactAndroidHWInputDeviceHelper` maps `KEYCODE_CHANNEL_UP` to `channelUp` and `KEYCODE_CHANNEL_DOWN` to `channelDown`, dispatched on key up (`eventKeyAction` is Android `ACTION_UP`, which is 1). `GuideScreen` `onRemote` ignores `eventKeyAction === 0` and does not handle these events. Guide columns are `guide.channels` filtered by the active `channelType`, in XMLTV document order (`columns` in `src/GuideScreen.tsx`).

## Checklist

- [ ] Create `.specs/features/001-full-view-channel-step/spec.md` with the feature requirements below. Requirements, edge cases, out of scope, and acceptance criteria must be testable.

- [ ] Create `.specs/features/001-full-view-channel-step/plan.md` with the design and expected future files below. This file records the later implementation. It is not permission to edit those files in this session.

- [ ] Create `.specs/features/001-full-view-channel-step/tasks.md` with the future implementation tasks below, each still `- [ ]`. Do not add `contracts.md`. No public interface or payload shape changes.

- [ ] Create `.specs/bugs/005-full-view-select-returns/spec.md` with the bug requirements below. Use id `005`. Do not reuse or renumber `001` through `004` (two folders already use `003`).

- [ ] Create `.specs/bugs/005-full-view-select-returns/plan.md` with the root cause and expected future files below.

- [ ] Create `.specs/bugs/005-full-view-select-returns/tasks.md` with the future bug tasks below, each still `- [ ]`.

- [ ] Because `.specs/` files were added, run `npx agentlinter fix --auto`, then `npx agentlinter --local`. Fix any warnings or errors in the new spec files only, and rerun `npx agentlinter --local` until it reports none. Do not edit unrelated files to silence the linter.

## Feature spec content (`001-full-view-channel-step`)

While full-view playback is active, Channel Up and Channel Down change to another channel and stay in full view. The viewer does not press Back first.

Behavior:

- Handle `channelUp` and `channelDown` only when `playbackActiveRef.current` is true, on the same key-up path as the other remote actions (`eventKeyAction !== 0`).
- Step through the current channel-type columns only, left to right. Channel Up moves toward the next column. Channel Down moves toward the previous column.
- A column is playable when the active playback source can open it the same way `onProgramPress` already does: IPTV through `matchPlaylistStream`, Live Channels through the existing live match (`liveInputId` / `liveChannelId`, otherwise `matchLiveChannel`).
- Skip columns that are not playable. If no playable column remains in that direction, stay on the current channel and stay in full view.
- Do not wrap. Do not change `channelType`.
- Stay in full view. Do not call `exitPlayback` or `stop` between channels. Tune with `enterStreamPlayback` or `enterPlayback`, which already attach the full-screen stack.
- After a successful step, set the selected preview channel to the new channel, focus that channel’s programme that is on air now (or leave the focused programme unchanged if none is on air), scroll that column into view, and call `showPlaybackBanner` with `playbackBannerModel` for the new channel and that programme. Use the same logo match `onProgramPress` uses when it enters playback.
- Channel Up and Channel Down while full view is inactive do nothing. D-pad movement on the guide stays as it is.
- Back still exits full view exactly as it does now.

Edge cases:

- One playable channel in the group: both keys stay on it.
- First column and Channel Down, or last column and Channel Up: stay.
- A run of unplayable columns: jump to the nearest playable column in that direction.
- IPTV and Live Channels both follow this rule for whichever source is active.
- Each key up steps once. Do not also handle `longChannelUp` or `longChannelDown`.

Out of scope:

- D-pad Up and Down, number keys, and color keys during full view.
- Changing channel group, wrapping, or a channel-number overlay.
- Changing how the first Select previews a channel or how the second Select enters full view. The Select-while-already-in-full-view bug is the other spec.
- Native player changes, unless a later implementation proves JS cannot retune without leaving full view. Record that in the feature `plan.md` before editing native code.

Acceptance criteria:

- From full view, Channel Up plays the next playable channel in the current group and the full-screen player remains visible.
- Channel Down plays the previous playable channel the same way.
- Unplayable channels are skipped. The ends of the group do not wrap and do not leave full view.
- The playback banner shows the new channel and its current programme.
- Leaving full view with Back returns to the EPG with the corner preview on the channel that was last playing.
- Channel Up and Channel Down on the EPG, before full view, do not change the channel.

## Feature plan content

Design: add the step decision as a pure function, then call it from `GuideScreen` `onRemote` only while playback is active. Suggested home: `src/channelStep.ts`, exporting a function that takes the current columns, the current channel id, the direction, and a playable predicate, and returns the next channel or null when the step should not move. `GuideScreen` keeps the playback-source predicate and the existing enter-playback and banner calls.

Expected files for a later implementation session, not this one:

- `src/channelStep.ts` (new pure step helper)
- `src/GuideScreen.tsx` (`onRemote` channel keys, shared tune path with `onProgramPress`)
- `__tests__/channelStep.test.ts` (order, skip, clamp, no wrap)
- The feature spec folder, deleted only after that later implementation meets the acceptance criteria

Verification for that later session: `npm test -- __tests__/channelStep.test.ts --runInBand`, then `npx tsc --noEmit`. Device check is manual: enter full view, press Channel Up and Channel Down, confirm the picture and banner change and Back returns to the EPG.

## Feature tasks content (all unchecked)

- [ ] Add the pure channel-step helper and its Jest coverage for next, previous, skip unplayable, and clamp at both ends.
- [ ] Handle `channelUp` and `channelDown` in `GuideScreen` only while full view is active, retune in place, move the guide selection and banner, and leave Back unchanged.
- [ ] Run the helper tests and `npx tsc --noEmit`.

## Bug spec content (`005-full-view-select-returns`)

After full view is open, Select reloads the current channel. It should leave full view and return to the EPG, the same as Back.

Root cause to record: `onProgramPress` treats a Select on the already selected current programme as “enter playback” every time. That calls `enterStreamPlayback` or `enterPlayback` again. For IPTV, `prepareStream` releases the player and loads the same URL. The guide cell stays focused under the full-screen stack, so Select still reaches that press. `onRemote` does not treat Select as Back. `handleBack` is the behavior to reuse: `playbackActive` false, `hidePlaybackBanner`, `exitPlayback`. Corner preview remains. Do not call `stop`.

Behavior:

- While full view is active, Select exits full view the same way Back does and does not tune again.
- If both the programme `onPress` and `useTVEventHandler` `select` run for one press, exit once and do not enter playback again.
- Select before full view stays as it is: a non-current programme opens the info modal; the first Select on the current programme selects the preview; the second Select enters full view.
- Back from full view stays as it is.
- After exit, the EPG is visible and the corner preview is still the channel that was playing.

Out of scope:

- Channel Up and Channel Down (the feature spec).
- Changing `exitPlayback` so it stops the stream.
- Color keys, D-pad, and number keys during full view.

Acceptance criteria:

- Open full view on a channel, press Select once, and the app returns to the EPG.
- That Select does not call `enterPlayback` or `enterStreamPlayback` again.
- `exitPlayback` and `hidePlaybackBanner` run once, and `playbackActive` is false.
- The same Select sequence before full view still previews, then enters full view, on the second press.
- Back from full view still returns to the EPG.

## Bug plan content

Guard the existing press path and the remote Select path while `playbackActiveRef.current` is true. Both must call the same exit as `handleBack` and must not call `enterStreamPlayback`, `enterPlayback`, `playStream`, or `tune`. A second exit in the same press is a no-op once playback is already inactive.

Expected files for a later implementation session, not this one:

- `src/GuideScreen.tsx` (`onProgramPress` and `onRemote` Select while `playbackActive`)
- `__tests__/App.test.tsx` (extend the current-programme playback test, or add a focused test beside it)
- This bug spec folder, deleted only after that later implementation meets the acceptance criteria

Verification for that later session: `npm test -- __tests__/App.test.tsx --runInBand`. Assert that after playback has been entered, pressing the same current programme calls `exitPlayback` and `hidePlaybackBanner` and does not call `enterPlayback` or `enterStreamPlayback` again.

## Bug tasks content (all unchecked)

- [ ] While full view is active, make Select take the Back exit path from both the programme press and the remote Select event, with no second tune.
- [ ] Add a Jest assertion that Select after entering playback exits once and does not retune.
- [ ] Run `npm test -- __tests__/App.test.tsx --runInBand`.

## Files to touch

- `.specs/features/001-full-view-channel-step/spec.md`
- `.specs/features/001-full-view-channel-step/plan.md`
- `.specs/features/001-full-view-channel-step/tasks.md`
- `.specs/bugs/005-full-view-select-returns/spec.md`
- `.specs/bugs/005-full-view-select-returns/plan.md`
- `.specs/bugs/005-full-view-select-returns/tasks.md`

## Verify

- The six spec files exist and every `tasks.md` box is still unchecked.
- No files under `src/`, `android/`, or `__tests__/` changed.
- `npx agentlinter --local` reports no warnings or errors.
