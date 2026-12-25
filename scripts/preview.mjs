// Drives the browser preview without a visible window, for checking a page the same way every time.
//
//   npm run preview -- open:/ "click:+1" "fill:Lyrics=new words" reload shot:page.png text
//
// open:<path>          open a page            click:<text>         click the element with this exact text
// fill:<label>=<text>  replace a field        wait:<ms>            pause
// insert:<label>@<n>=<text>  type at position n in a field
// reload               reload the page        shot:<file>          save a phone-sized screenshot
// text                 print the page's text  expect:<text>        stop with an error if the text is missing
//
// Start the preview first with "npm run web". Browser data is kept between runs in a temporary
// profile, so a second run shows whether something was really saved.
import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const base = process.env.PREVIEW_URL ?? 'http://localhost:8081';
const profile = join(tmpdir(), 'chordflow-preview');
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

mkdirSync(profile, { recursive: true });
const portFile = join(profile, 'DevToolsActivePort');
rmSync(portFile, { force: true });
const child = spawn(
  browser,
  ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'],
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
  const loaded = () => until('the page', () => evaluate(`document.querySelector('#root')?.innerText.trim().length > 0`));

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 915, deviceScaleFactor: 1.5, mobile: false });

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
      click(await centre(`[...document.querySelectorAll('#root *')].filter((e) => e.textContent.trim() === ${JSON.stringify(text)}).at(-1)`)),
    fill: async (argument) => {
      const split = argument.indexOf('=');
      const field = `document.querySelector('[aria-label=' + ${JSON.stringify(JSON.stringify(argument.slice(0, split)))} + ']')`;
      await click(await centre(field));
      await evaluate(`${field}.select()`);
      await send('Input.insertText', { text: argument.slice(split + 1) });
      await pause(300);
    },
    insert: async (argument) => {
      const [, label, position, text] = argument.match(/^(.*?)@(\d+)=([\s\S]*)$/);
      const field = `document.querySelector('[aria-label=' + ${JSON.stringify(JSON.stringify(label))} + ']')`;
      await click(await centre(field));
      await evaluate(`${field}.setSelectionRange(${position}, ${position})`);
      await pause(100);
      // One letter at a time, the way a person types.
      for (const letter of text) await send('Input.insertText', { text: letter });
      await pause(300);
    },
    wait: (ms) => pause(Number(ms)),
    shot: async (file) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(file, Buffer.from(data, 'base64'));
      console.log(`saved ${file}`);
    },
    text: async () => console.log(await evaluate(`document.querySelector('#root').innerText`)),
    expect: async (text) => {
      await until(`"${text}" on the page`, () => evaluate(`document.querySelector('#root').innerText.includes(${JSON.stringify(text)})`), 10_000);
      console.log(`found "${text}"`);
    },
  };

  for (const step of process.argv.slice(2)) {
    const [, name, argument] = step.match(/^([a-z]+)(?::([\s\S]*))?$/) ?? [];
    if (!actions[name]) throw new Error(`Unknown step "${step}".`);
    await actions[name](argument);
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
