// Drives the browser preview without a visible window, for checking a page the same way every time.
//
//   npm run preview -- open:/ "click:+1" "fill:Lyrics=new words" reload shot:page.png text
//
// open:<path>          open a page            click:<text>         click the element with this exact text
// fill:<label>=<text>  replace a field        wait:<ms>            pause
// insert:<label>@<n>=<text>  type at position n in a field
// type:<text>          type where the cursor is
// key:<name>           press Enter, Backspace, Home, End, ArrowLeft or ArrowRight
// tap:<id>@<x>,<y>     click inside the element with this testID, such as tap:bar-1@60,20 in the tab editor
// reload               reload the page        shot:<file>          save a phone-sized screenshot
// text                 print the page's text  expect:<text>        stop with an error if the text is missing
// eval:<file>          run a script in the page and print what it returns, for measuring
// before:<file>        run a script in every page before the app starts, such as one that makes something fail
//
// pdf:<file>           save the page that the app has just printed as a real PDF. This leaves the app,
//                      so open a page again afterwards.
// upload:<file>        choose a file; put it right after the click that asks for one
// download:<folder>    save the page's downloads in this folder
// empty                forget all browser data first, like a new phone. Only useful as the first step.
// mic:<file>           pretend that the microphone hears this WAV file, from its beginning and over and over
// theme:<dark|light>   pretend that the phone uses this theme
// font:<scale>         pretend that the phone's font size is set to 1.3, 1.5 or 2; put it before open:
// slow:<times>         pretend that the computer is this many times slower, such as 4 for a phone
// size:<w>x<h>         change the window, such as 915x412 for a phone on its side (starts as 412x915)
//
// In the text of fill:, \n starts a new line.
//
// Start the preview first with "npm run web". Browser data is kept between runs in a temporary
// profile, so a second run shows whether something was really saved. Runs at the same time need a
// profile each: set PREVIEW_PROFILE to a short name.
import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const base = process.env.PREVIEW_URL ?? 'http://localhost:8081';
const profile = join(tmpdir(), `chordflow-preview${process.env.PREVIEW_PROFILE ? `-${process.env.PREVIEW_PROFILE.replace(/\W/g, '')}` : ''}`);
const browser = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find(existsSync);
if (!browser) throw new Error('Neither Edge nor Chrome was found.');

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
async function until(what, attempt, timeout = 45_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await attempt().catch(() => undefined);
    if (value) return value;
    await pause(250);
  }
  throw new Error(`Timed out waiting for ${what}.`);
}

// The profile belongs to this tool alone, so emptying it never touches the user's own browser.
if (process.argv.includes('empty')) rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
mkdirSync(profile, { recursive: true });
const portFile = join(profile, 'DevToolsActivePort');
rmSync(portFile, { force: true });
const heard = process.argv.find((step) => step.startsWith('mic:'))?.slice(4);
const microphone = heard ? ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${resolve(heard)}`] : [];
const child = spawn(
  browser,
  ['--headless=new', ...microphone, '--mute-audio', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'],
  { stdio: 'ignore' },
);

let failed = false;
try {
  const port = await until('the browser', async () => readFileSync(portFile, 'utf8').split('\n')[0]);
  const pages = await until('a tab', async () => (await fetch(`http://127.0.0.1:${port}/json`)).json());
  const socket = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
  await new Promise((done, stop) => ((socket.onopen = done), (socket.onerror = stop)));

  let nextId = 0;
  const waiting = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const { done, stop } = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.error) stop(new Error(message.error.message));
      else done(message.result);
    } else if (message.method === 'Runtime.exceptionThrown') {
      failed = true;
      const { text, exception } = message.params.exceptionDetails;
      console.log(`PAGE ERROR  ${exception?.description ?? text}`);
    } else if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      console.log(`console.error  ${message.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 400)}`);
    }
  };
  const send = (method, params = {}) =>
    new Promise((done, stop) => {
      waiting.set(++nextId, { done, stop });
      socket.send(JSON.stringify({ id: nextId, method, params }));
    });
  const evaluate = async (expression) =>
    (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  // Sheets are drawn outside #root, so the whole page is searched.
  const loaded = () => until('the page', () => evaluate(`document.querySelector('#root')?.innerText.trim().length > 0`));

  await send('Page.enable');
  await send('Runtime.enable');
  // Without this, a click that asks for a file would open a real window.
  await send('Page.setInterceptFileChooserDialog', { enabled: true });
  const resize = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1.5, mobile: false });
  await resize(412, 915);

  const centre = (find) =>
    until('the element', () =>
      evaluate(`(() => {
        const el = ${find};
        if (!el) return null;
        el.scrollIntoView({ block: 'center' });
        const r = el.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      })()`), 10_000);
  const click = async ({ x, y }) => {
    for (const type of ['mousePressed', 'mouseReleased'])
      await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    await pause(300);
  };

  // Real key presses, because a page isn't told when a script moves the cursor.
  const press = async (key, windowsVirtualKeyCode, text) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode, text });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode });
  };

  const actions = {
    open: async (path) => {
      await send('Page.navigate', { url: base + path });
      await pause(300);
      await loaded();
    },
    reload: async () => {
      await send('Page.reload');
      await pause(500);
      await loaded();
    },
    click: async (text) =>
      click(await centre(`[...document.querySelectorAll('body *')].filter((e) => (e.textContent.trim() === ${JSON.stringify(text)} || e.getAttribute('aria-label') === ${JSON.stringify(text)}) && e.getClientRects().length > 0 && !e.closest('[aria-hidden=true], script, style')).at(-1)`)),
    fill: async (argument) => {
      const split = argument.indexOf('=');
      const field = `document.querySelector('[aria-label=' + ${JSON.stringify(JSON.stringify(argument.slice(0, split)))} + ']')`;
      await click(await centre(field));
      await evaluate(`${field}.select()`);
      await send('Input.insertText', { text: argument.slice(split + 1).replaceAll('\\n', '\n') });
      await pause(300);
    },
    insert: async (argument) => {
      const [, label, position, text] = argument.match(/^(.*?)@(\d+)=([\s\S]*)$/);
      const field = `document.querySelector('[aria-label=' + ${JSON.stringify(JSON.stringify(label))} + ']')`;
      await click(await centre(field));
      await press('Home', 36);
      for (let i = 0; i < Number(position); i++) await press('ArrowRight', 39);
      // One letter at a time, the way a person types.
      for (const letter of text) await press(letter, 0, letter);
      await pause(300);
    },
    type: async (text) => {
      const start = performance.now();
      for (const letter of text) await press(letter, 0, letter);
      console.log(`typed ${text.length} letters, ${Math.round((performance.now() - start) / text.length)} ms each`);
      await pause(200);
    },
    key: async (name) => {
      const codes = { Enter: 13, Backspace: 8, Home: 36, End: 35, ArrowLeft: 37, ArrowRight: 39 };
      if (!codes[name]) throw new Error(`Unknown key "${name}".`);
      await press(name, codes[name], name === 'Enter' ? '\r' : undefined);
      await pause(200);
    },
    eval: async (file) => {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression: readFileSync(file, 'utf8'), returnByValue: true, awaitPromise: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      console.log(JSON.stringify(result.value));
    },
    empty: async () => {},
    mic: async () => {},
    upload: async (file) => {
      const field = await until('the file field', async () => (await send('Runtime.evaluate', { expression: `document.querySelector('input[type=file]')` })).result.objectId, 10_000);
      await send('DOM.setFileInputFiles', { files: [resolve(file)], objectId: field });
      await pause(300);
    },
    download: (folder) => send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: resolve(folder) }),
    theme: (value) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] }),
    before: (file) => send('Page.addScriptToEvaluateOnNewDocument', { source: readFileSync(file, 'utf8') }),
    slow: (times) => send('Emulation.setCPUThrottlingRate', { rate: Number(times) }),
    font: (value) => {
      const script = readFileSync(new URL('preview-font.js', import.meta.url), 'utf8').replaceAll('SCALE', String(Number(value)));
      return send('Page.addScriptToEvaluateOnNewDocument', { source: script });
    },
    size: async (value) => {
      await resize(...value.split('x').map(Number));
      await pause(300);
    },
    tap: async (value) => {
      const [, id, x, y] = value.match(/^(.+)@(\d+),(\d+)$/) ?? [];
      const corner = await until(`"${id}"`, () =>
        evaluate(`(() => { const r = document.querySelector('[data-testid=${JSON.stringify(id)}]')?.getBoundingClientRect(); return r && { x: r.x, y: r.y }; })()`), 10_000);
      await click({ x: corner.x + Number(x), y: corner.y + Number(y) });
    },
    wait: (ms) => pause(Number(ms)),
    shot: async (file) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(file, Buffer.from(data, 'base64'));
      console.log(`saved ${file}`);
    },
    pdf: async (file) => {
      const html = await until('a printed page', () => evaluate(`document.querySelector('iframe#print')?.srcdoc`), 20_000);
      await send('Page.navigate', { url: 'about:blank' });
      const { frameTree } = await send('Page.getFrameTree');
      await send('Page.setDocumentContent', { frameId: frameTree.frame.id, html });
      const started = performance.now();
      const { data } = await send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true });
      const bytes = Buffer.from(data, 'base64');
      writeFileSync(file, bytes);
      console.log(`saved ${file}, ${Math.round(bytes.length / 1024)} KB in ${Math.round(performance.now() - started)} ms`);
    },
    text: async () => console.log(await evaluate(`document.body.innerText`)),
    expect: async (text) => {
      await until(`"${text}" on the page`, () => evaluate(`document.body.innerText.includes(${JSON.stringify(text)})`), 10_000);
      console.log(`found "${text}"`);
    },
  };

  for (const step of process.argv.slice(2)) {
    const [, name, argument] = step.match(/^([a-z]+)(?::([\s\S]*))?$/) ?? [];
    if (!actions[name]) throw new Error(`Unknown step "${step}".`);
    await actions[name](argument).catch((error) => {
      throw new Error(`${step}: ${error.message}`);
    });
  }
  await send('Browser.close').catch(() => {});
} catch (error) {
  failed = true;
  console.log(`FAILED  ${error.message}`);
} finally {
  await pause(300);
  child.kill();
}
process.exit(failed ? 1 : 0);
