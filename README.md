# G-Guide Simulator

Android TV program guide for a 1080p display. It loads an XMLTV listing, lays stations across and hours down in Japan Standard Time, and plays the selected channel from an IPTV playlist.

![Terrestrial guide on Android TV, with a live corner preview and the Hakone Ekiden cell selected](docs/screenshots/terrestrial-guide.png)

English UI on the Google TV emulator. The corner window is the in-app IPTV player. The hand is the optional Wii-style focus cursor.

## What it does

- Dense grid aimed at about 11 channel columns and 8 visible hours. Broadcast days start at 04:00 JST.
- Channel groups: Terrestrial, BS, CS, SKY, and BS4K. Genre colors come from the built-in category map.
- Header with the G-GUIDE wordmark, the active guide title, day tabs, a selected-programme banner, and a corner live preview.
- Japanese interface by default, with an English switch. English mode can translate Japanese EPG text and shows that status in a short toast.
- Settings for the XMLTV address, an M3U or M3U8 playlist, the playback source, the live preview, and the focus cursor. Submenu opens settings. An empty guide also opens settings.
- IPTV in the in-app Media3 player is the default playback source. TVirl through Android Live Channels remains available as the other playback setting.
- Select on the current programme marks it, then opens full-screen playback. Channel Up and Channel Down step channels while that view is open. Select there shows or hides the airing-info panel. Back closes that panel first, then returns to the guide and keeps the corner preview.
- A failed IPTV stream shows a notice on the guide and on the player: renew the playlist, the link did not respond, or playback failed. Notices do not include playlist or stream addresses.
- The XMLTV address, playlist, language, playback source, and the last fetched guide are restored on the next launch.

## Remote

| Key     | Action                                     |
| ------- | ------------------------------------------ |
| Blue    | Previous broadcast day                     |
| Red     | Next broadcast day                         |
| Green   | Jump to the current guide                  |
| Yellow  | Next channel group                         |
| Submenu | Settings                                   |
| Back    | Close the open panel, then leave full view |

## Requirements

- Node.js 20 or newer
- Android SDK with an Android TV emulator or device. `minSdkVersion` is 24 and `targetSdkVersion` is 36.
- JDK 17 for Gradle. A newer default JDK fails the Android build with an unsupported class-file version.

## Run

Install dependencies, start Metro, then build the TV app:

```sh
npm install
npm start
```

In a second terminal:

```sh
npm run android
```

Point Gradle at JDK 17 before a manual Android build. On Homebrew that is:

```sh
export JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home
```

If more than one device is attached, bind Metro to the TV emulator:

```sh
adb -s emulator-5554 reverse tcp:8081 tcp:8081
```

## Checks

```sh
npm test -- --runInBand
npm run lint
npx tsc --noEmit
```

A focused XMLTV test:

```sh
npm test -- __tests__/xmltv.test.ts --runInBand
```

## Release APK

Pushes to `main` automatically build and publish a stable APK release. Pushes to `develop` build and publish a GitHub prerelease. Versions and release tags are generated automatically, with no manual Gradle or package-version edits. APKs are signed with the debug keystore already in the repository and built for ARM only: `arm64-v8a` and `armeabi-v7a`.

## Typography

Guide text uses the committed DotGothic16 face at `android/app/src/main/assets/fonts/dotgothic16.ttf`. The SIL Open Font License is at `android/app/src/main/assets/fonts/LICENSE-dotgothic16.txt`. The face is registered as `DotGothic16`, and `GuideText` sets that family so measurement and drawing use the same face. Rasterization turns off antialiasing and bitmap filtering for this face. Guide sizes stay the same. The native playback banner uses the same font file.
