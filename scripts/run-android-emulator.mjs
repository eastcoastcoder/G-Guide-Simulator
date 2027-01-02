import {execFileSync, spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const emulatorSerial = /^emulator-\d+$/;
const preferredAvd = 'Google_TV_36';
const bootTimeoutMs = 6 * 60 * 1000;
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, '..');

export function selectLocalEmulator(adbDevicesOutput) {
  const emulators = [];
  const others = [];
  for (const line of adbDevicesOutput.split(/\r?\n/)) {
    const [serial, state] = line.trim().split(/\s+/);
    if (!serial || state !== 'device') {
      continue;
    }
    if (emulatorSerial.test(serial)) {
      emulators.push(serial);
    } else {
      others.push(serial);
    }
  }
  emulators.sort(
    (left, right) =>
      Number(left.slice('emulator-'.length)) -
      Number(right.slice('emulator-'.length)),
  );
  return {emulator: emulators[0] ?? null, emulators, others};
}

function optionValue(args, name) {
  const inline = args.find(arg => arg.startsWith(`--${name}=`));
  if (inline) {
    return inline.slice(name.length + 3);
  }
  const index = args.indexOf(`--${name}`);
  const value = index === -1 ? undefined : args[index + 1];
  if (!value || value.startsWith('-')) {
    return undefined;
  }
  return value;
}

function assembleTaskName(task) {
  return task.replace(/^install/, 'assemble');
}

// Gradle installDebug installs on every adb device. Assemble, then let the CLI
// install with `adb -s <emulator>`.
export function gradleArgsForEmulator(argv) {
  const args = [...argv];
  const inlineTasks = args.findIndex(arg => arg.startsWith('--tasks='));
  if (inlineTasks !== -1) {
    const tasks = args[inlineTasks].slice('--tasks='.length);
    args[inlineTasks] = `--tasks=${tasks.split(',').map(assembleTaskName).join(',')}`;
    return args;
  }
  const tasksFlag = args.indexOf('--tasks');
  if (tasksFlag !== -1) {
    const tasks = args[tasksFlag + 1];
    if (tasks && !tasks.startsWith('-')) {
      args[tasksFlag + 1] = tasks.split(',').map(assembleTaskName).join(',');
    }
    return args;
  }
  const mode = optionValue(args, 'mode') ?? 'debug';
  const task = `assemble${mode ? mode[0].toUpperCase() + mode.slice(1) : ''}`;
  return ['--tasks', task, ...args];
}

function sdkRoot() {
  return (
    process.env.ANDROID_SDK_ROOT ||
    process.env.ANDROID_HOME ||
    '/opt/homebrew/share/android-commandlinetools'
  );
}

function adbBinary() {
  return path.join(sdkRoot(), 'platform-tools', 'adb');
}

function emulatorBinary() {
  return path.join(sdkRoot(), 'emulator', 'emulator');
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function adbDevicesOutput() {
  return execFileSync(adbBinary(), ['devices'], {encoding: 'utf8'});
}

function bootCompleted(serial) {
  try {
    const value = execFileSync(
      adbBinary(),
      ['-s', serial, 'shell', 'getprop', 'sys.boot_completed'],
      {encoding: 'utf8'},
    ).trim();
    return value === '1';
  } catch {
    return false;
  }
}

function packageManagerReady(serial) {
  try {
    execFileSync(adbBinary(), ['-s', serial, 'shell', 'pm', 'path', 'android'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return true;
  } catch {
    return false;
  }
}

function listAvds() {
  const output = execFileSync(emulatorBinary(), ['-list-avds'], {encoding: 'utf8'});
  return output
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);
}

function chooseAvd() {
  const avds = listAvds();
  if (avds.includes(preferredAvd)) {
    return preferredAvd;
  }
  if (avds.length === 1) {
    return avds[0];
  }
  return null;
}

function launchAvd(name) {
  console.log(`Starting Android emulator ${name}.`);
  const child = spawn(
    emulatorBinary(),
    ['-avd', name, '-no-snapshot', '-no-boot-anim'],
    {
      detached: true,
      stdio: 'ignore',
      env: {
        ...process.env,
        ANDROID_SDK_ROOT: sdkRoot(),
        ANDROID_HOME: process.env.ANDROID_HOME || sdkRoot(),
      },
    },
  );
  child.unref();
}

export function waitForOnlineEmulator() {
  const deadline = Date.now() + bootTimeoutMs;
  while (Date.now() < deadline) {
    let selected;
    try {
      selected = selectLocalEmulator(adbDevicesOutput());
    } catch {
      selected = {emulator: null};
    }
    if (
      selected.emulator &&
      bootCompleted(selected.emulator) &&
      packageManagerReady(selected.emulator)
    ) {
      return selected.emulator;
    }
    sleep(2000);
  }
  return null;
}

function ensureEmulator() {
  let selected;
  try {
    selected = selectLocalEmulator(adbDevicesOutput());
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error(`Could not list adb devices. ${detail}`);
    process.exit(1);
  }
  if (
    selected.emulator &&
    bootCompleted(selected.emulator) &&
    packageManagerReady(selected.emulator)
  ) {
    return selected;
  }
  const avd = chooseAvd();
  if (!avd) {
    console.error(
      'No local Android emulator is connected, and no AVD is available to start.',
    );
    process.exit(1);
  }
  launchAvd(avd);
  const emulator = waitForOnlineEmulator();
  if (!emulator) {
    console.error(`Emulator ${avd} did not finish booting.`);
    process.exit(1);
  }
  return selectLocalEmulator(adbDevicesOutput());
}

function variantFromArgs(argv) {
  return optionValue(argv, 'mode') ?? 'debug';
}

function newestApk(variant) {
  const directory = path.join(
    projectRoot,
    'android/app/build/outputs/apk',
    variant,
  );
  if (!fs.existsSync(directory)) {
    return null;
  }
  const apks = fs
    .readdirSync(directory)
    .filter(name => name.endsWith('.apk'))
    .map(name => path.join(directory, name));
  if (apks.length === 0) {
    return null;
  }
  apks.sort(
    (left, right) => fs.statSync(right).mtimeMs - fs.statSync(left).mtimeMs,
  );
  return apks[0];
}

function applicationId() {
  const gradle = fs.readFileSync(
    path.join(projectRoot, 'android/app/build.gradle'),
    'utf8',
  );
  const match = gradle.match(/applicationId\s+"([^"]+)"/);
  return match?.[1] ?? null;
}

export function installOnEmulator(serial, apkPath) {
  const adb = adbBinary();
  execFileSync(adb, ['-s', serial, 'install', '-r', '-d', apkPath], {
    stdio: 'inherit',
  });
  try {
    execFileSync(adb, ['-s', serial, 'reverse', 'tcp:8081', 'tcp:8081'], {
      stdio: 'inherit',
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error(`adb reverse failed: ${detail}`);
  }
  const appId = applicationId();
  if (!appId) {
    return;
  }
  execFileSync(
    adb,
    [
      '-s',
      serial,
      'shell',
      'am',
      'start',
      '-n',
      `${appId}/.MainActivity`,
      '-a',
      'android.intent.action.MAIN',
      '-c',
      'android.intent.category.LAUNCHER',
    ],
    {stdio: 'inherit'},
  );
}

function recoverOfflineInstall(argv) {
  const variant = variantFromArgs(argv);
  const apkPath = newestApk(variant);
  if (!apkPath) {
    console.error(
      'The emulator went offline and there is no APK to install after it boots.',
    );
    return false;
  }
  console.error(
    'The emulator went offline. Starting it again and installing the built APK there.',
  );
  const avd = chooseAvd();
  if (!avd) {
    console.error('No AVD is available to restart.');
    return false;
  }
  launchAvd(avd);
  const serial = waitForOnlineEmulator();
  if (!serial) {
    console.error(`Emulator ${avd} did not finish booting.`);
    return false;
  }
  installOnEmulator(serial, apkPath);
  console.log(`Installed ${path.basename(apkPath)} on ${serial}.`);
  return true;
}

function main() {
  const argv = process.argv.slice(2);
  const {emulator, others} = ensureEmulator();
  const skipped = others.length > 0 ? ` Skipping ${others.join(', ')}.` : '';
  console.log(`Using local emulator ${emulator}.${skipped}`);

  const reactNative = path.resolve(scriptDir, '../node_modules/.bin/react-native');
  const child = spawn(
    reactNative,
    ['run-android', '--device', emulator, ...gradleArgsForEmulator(argv)],
    {
      stdio: 'inherit',
      env: {...process.env, ANDROID_SERIAL: emulator},
    },
  );
  child.on('exit', (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }
    if (code === 0) {
      process.exit(0);
    }
    let stillOnline = false;
    try {
      stillOnline = selectLocalEmulator(adbDevicesOutput()).emulator === emulator;
    } catch {
      stillOnline = false;
    }
    if (!stillOnline && recoverOfflineInstall(argv)) {
      process.exit(0);
    }
    process.exit(code ?? 1);
  });
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main();
}
