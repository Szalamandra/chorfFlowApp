// Drives the app on the Android emulator, for checking what the browser preview can't show.
//
//   node scripts/phone.mjs install:dist/chordflow-1.0.0-x86_64.apk start "tap:New song" shot:page.png
//
// install:<apk>        install or update the app, keeping its songs
// start                open the app and print how long it took     stop         force-close it
// tap:<text>           tap what has exactly this text or label     has:<text>   tap what contains it
// long:<text>          press long            xy:<x>,<y>            tap this point
// type:<text>          type plain letters where the cursor is      key:<n>      press an Android key, such as 4 for Back
// swipe:<x1>,<y1>,<x2>,<y2>,<ms>             wait:<ms>             pause
// expect:<text>        stop with an error if it doesn't appear     gone:<text>  stop with an error if it is there
// texts                print what is on the screen                 shot:<file>  save a screenshot
// app                  print which app is in front                 log          print the app's errors since the last start
// font:<scale>         set the phone's font size, such as 1.3      sh:<command> run a command on the phone
//
// It only talks to the emulator. For another one, set PHONE to the name that "adb devices" shows.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const APP = 'com.szalamandra.chordflow';
const SCREEN = '/sdcard/ui.xml';
const sdk = process.env.ANDROID_HOME ?? join(homedir(), 'AppData', 'Local', 'Android', 'Sdk');
const adb = (args, timeout = 60_000) => execFileSync(join(sdk, 'platform-tools', 'adb.exe'), ['-s', process.env.PHONE ?? 'emulator-5554', ...args], { maxBuffer: 1 << 28, timeout });
const sh = (command) => adb(['shell', command]).toString();
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

const ENTITIES = { quot: '"', apos: "'", lt: '<', gt: '>', amp: '&' };
const plain = (text) => text.replace(/&(?:#(\d+)|(\w+));/g, (_, code, name) => (code ? String.fromCodePoint(code) : ENTITIES[name]));

/** Everything on the screen, or null when Android can't describe it, which happens while something moves. */
function look() {
  // The old description has to go first. Otherwise a failed attempt would show the screen from before.
  const xml = sh(`rm -f ${SCREEN}; uiautomator dump ${SCREEN} >/dev/null 2>&1; cat ${SCREEN} 2>/dev/null || true`);
  if (!xml.includes('<node')) return null;
  return [...xml.matchAll(/<node ([^>]*?)\/?>/g)]
    .map(([, attributes]) => {
      const all = Object.fromEntries([...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, plain(value)]));
      const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = all.bounds?.match(/-?\d+/g)?.map(Number) ?? [];
      return { names: [all.text, all['content-desc'], all.hint].filter(Boolean), visible: x2 > x1 && y2 > y1, x: (x1 + x2) >> 1, y: (y1 + y2) >> 1 };
    })
    .filter(({ visible }) => visible);
}

async function screen() {
  for (let attempt = 0; attempt < 10; attempt++) {
    const nodes = look();
    if (nodes) return nodes;
    await pause(500);
  }
  throw new Error('Android could not describe the screen. Take a screenshot with shot:.');
}

async function find(text, matches, timeout = 15_000) {
  const end = Date.now() + timeout;
  do {
    const hit = (await screen()).findLast(({ names }) => names.some((name) => matches(name, text)));
    if (hit) return hit;
    await pause(400);
  } while (Date.now() < end);
  throw new Error(`"${text}" is not on the screen.`);
}
const exact = (name, text) => name === text;
const part = (name, text) => name.includes(text);
const tap = async ({ x, y }) => {
  sh(`input tap ${x} ${y}`);
  await pause(500);
};

const steps = {
  install: (file) => console.log(adb(['install', '-r', file], 300_000).toString().trim()),
  start: async () => {
    sh('logcat -c');
    console.log(sh(`am start -W -n ${APP}/.MainActivity`).match(/TotalTime: \d+/)?.[0] ?? 'already open');
    await pause(1500);
  },
  stop: () => sh(`am force-stop ${APP}`),
  tap: async (text) => tap(await find(text, exact)),
  has: async (text) => tap(await find(text, part)),
  long: async (text) => {
    const { x, y } = await find(text, part);
    sh(`input swipe ${x} ${y} ${x} ${y} 900`);
    await pause(500);
  },
  xy: async (point) => {
    const [x, y] = point.split(',').map(Number);
    await tap({ x, y });
  },
  type: async (text) => {
    sh(`input text '${text.replace(/ /g, '%s').replace(/'/g, "'\\''")}'`);
    await pause(300);
  },
  key: async (key) => {
    sh(`input keyevent ${Number(key)}`);
    await pause(300);
  },
  swipe: async (points) => {
    sh(`input swipe ${points.split(',').map(Number).join(' ')}`);
    await pause(500);
  },
  wait: (ms) => pause(Number(ms)),
  expect: async (text) => {
    await find(text, part);
    console.log(`found "${text}"`);
  },
  gone: async (text) => {
    if ((await screen()).some(({ names }) => names.some((name) => part(name, text)))) throw new Error(`"${text}" is still on the screen.`);
    console.log(`not there: "${text}"`);
  },
  texts: async () => console.log((await screen()).flatMap(({ names }) => names[0] ?? []).join(' | ')),
  shot: (file) => {
    writeFileSync(file, adb(['exec-out', 'screencap', '-p']));
    console.log(`saved ${file}`);
  },
  app: () => console.log(sh('dumpsys activity activities').match(/(?:ResumedActivity|topResumedActivity)[=:].*/)?.[0] ?? 'unknown'),
  log: () => console.log(sh("logcat -d -v brief '*:E' ReactNativeJS:V | grep -iE 'chordflow|ReactNative|AndroidRuntime' || true").trim() || 'no errors'),
  font: (scale) => sh(`settings put system font_scale ${Number(scale)}`),
  sh: (command) => console.log(sh(command).trim()),
};

for (const step of process.argv.slice(2)) {
  const [, name = '', argument = ''] = /^([a-z]+)(?::([\s\S]*))?$/.exec(step) ?? [];
  try {
    if (!Object.hasOwn(steps, name)) throw new Error('There is no such step.');
    await steps[name](argument);
  } catch (error) {
    console.error(`FAILED  ${step}: ${error.message.slice(0, 400)}`);
    process.exit(1);
  }
}
