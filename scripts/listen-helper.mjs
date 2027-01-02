// Finds chords and words for the browser preview, which can't do that itself: npm run listen
//
// It compiles the Java code of modules/listen, the same that runs on the phone, and answers only the preview on this
// computer. Stop it with Ctrl+C. It needs ffmpeg, and these files in the build folder (see scripts/build-apk.mjs):
//   jdk17                      Java 17
//   listen/onnxruntime.jar     com.microsoft.onnxruntime:onnxruntime 1.28.0, from Maven Central
//   listen/chordflow-words.onnx   the extra file for the words
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const buildDir = process.env.CHORDFLOW_BUILD_DIR ?? 'D:\\cfbuild';
const bin = join(process.env.CHORDFLOW_JAVA_HOME ?? join(buildDir, 'jdk17'), 'bin');
const engine = join(buildDir, 'listen', 'onnxruntime.jar');
const words = join(buildDir, 'listen', 'chordflow-words.onnx');
const classes = join(buildDir, 'listen', 'helper');
const module = join(project, 'modules', 'listen');
const java = join(module, 'android', 'src', 'main', 'java', 'expo', 'modules', 'listen');

for (const file of [engine, words]) {
  if (existsSync(file)) continue;
  console.error(`${file} is missing. See the top of scripts/listen-helper.mjs.`);
  process.exit(1);
}
mkdirSync(classes, { recursive: true });
const sources = [...readdirSync(java).filter((name) => name.endsWith('.java')).map((name) => join(java, name)), join(module, 'preview', 'Helper.java')];
const compiled = spawnSync(join(bin, 'javac'), ['-encoding', 'UTF-8', '-d', classes, '-cp', engine, ...sources], { stdio: 'inherit' });
if (compiled.status !== 0) process.exit(1);
const helper = spawn(join(bin, 'java'), ['-Xmx900m', '-cp', `${classes};${engine}`, 'expo.modules.listen.Helper', '8099', join(module, 'android', 'src', 'main', 'assets', 'listen'), words, 'http://localhost:8081'], { stdio: 'inherit' });
helper.on('exit', (code) => process.exit(code ?? 0));
