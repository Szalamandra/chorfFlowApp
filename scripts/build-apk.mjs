// Builds a signed release APK.
//
//   npm run apk                 for a phone (arm64)
//   npm run apk -- --emulator   for the Android emulator (x86_64)
//
// The build runs in a copy of the project, because Android builds on Windows fail on
// folder names with accented letters and on very long paths.
//
// Settings (environment variables, all optional):
//   CHORDFLOW_BUILD_DIR   where the copy goes, default D:\cfbuild
//   CHORDFLOW_JAVA_HOME   Java 17, default <build dir>\jdk17
//   CHORDFLOW_SIGNING     signing folder, default <home>\chordflow-signing
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const buildDir = process.env.CHORDFLOW_BUILD_DIR ?? 'D:\\cfbuild';
const javaHome = process.env.CHORDFLOW_JAVA_HOME ?? join(buildDir, 'jdk17');
const signingDir = process.env.CHORDFLOW_SIGNING ?? join(homedir(), 'chordflow-signing');
const copy = join(buildDir, 'app');
const architecture = process.argv.includes('--emulator') ? 'x86_64' : 'arm64-v8a';

const fail = (message) => {
  console.error(`\nBuild stopped: ${message}`);
  process.exit(1);
};

const env = {
  ...process.env,
  CI: '1',
  EXPO_NO_TELEMETRY: '1',
  NODE_ENV: 'production',
  JAVA_HOME: javaHome,
  GRADLE_USER_HOME: join(buildDir, 'gradle'),
  // Use Windows' certificate list. Antivirus programs that scan web traffic (Avast does)
  // sign it with their own certificate, which Windows trusts and Java's own list doesn't.
  JAVA_TOOL_OPTIONS: '-Djavax.net.ssl.trustStoreType=Windows-ROOT',
};

function run(command, args, options = {}) {
  // .cmd and .bat files need a shell on Windows. Every argument here is fixed by this script.
  const result = spawnSync(command, args, { cwd: copy, env, stdio: 'inherit', shell: true, ...options });
  if (result.status !== 0) fail(`"${command} ${args[0] ?? ''}" ended with code ${result.status}.`);
}

function readSigning() {
  const file = join(signingDir, 'signing.json');
  if (!existsSync(file)) fail(`no signing settings at ${file}. See "Signing key" in README.md.`);
  const signing = JSON.parse(readFileSync(file, 'utf8'));
  const store = join(signingDir, signing.storeFile);
  if (!existsSync(store)) fail(`the signing key ${store} is missing. Restore it from your backup.`);
  return { ...signing, store };
}

if (/[^\x20-\x7e]/.test(copy)) fail(`the build folder ${copy} must use plain English letters.`);
if (!existsSync(join(javaHome, 'bin', 'java.exe'))) fail(`Java 17 was not found at ${javaHome}.`);
const signing = readSigning();

console.log(`Copying the project to ${copy}`);
mkdirSync(copy, { recursive: true });
const copied = spawnSync(
  'robocopy',
  [project, copy, '/MIR', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/XD', '.git', 'node_modules', join(project, 'android'), join(copy, 'android'), '.expo', '.claude', 'docs', 'coverage', 'dist', '/XF', '*.apk', '.installed-lock'],
  { stdio: 'inherit' },
);
// robocopy reports success with codes 0 to 7.
if (copied.status === null || copied.status > 7) fail(`copying ended with code ${copied.status}.`);

const lock = readFileSync(join(project, 'package-lock.json'), 'utf8');
const marker = join(copy, '.installed-lock');
if (!existsSync(marker) || readFileSync(marker, 'utf8') !== lock) {
  console.log('Installing packages');
  // Changes only the packages that differ. A clean install would also delete what is already compiled
  // for the others, and compiling everything again takes half an hour.
  const options = ['--no-fund', '--no-audit', '--prefer-offline', '--fetch-retries=5'];
  run('npm', ['install', ...options]);
  // npm rewrites the lock file when it installed something else than the lock file says.
  const installed = readFileSync(join(copy, 'package-lock.json'), 'utf8');
  if (!isDeepStrictEqual(JSON.parse(installed), JSON.parse(lock))) {
    console.log('The installed packages differ from the lock file, so all of them are installed again');
    copyFileSync(join(project, 'package-lock.json'), join(copy, 'package-lock.json'));
    run('npm', ['ci', ...options]);
  }
  writeFileSync(marker, lock);
}

run('npx', ['expo', 'prebuild', '--platform', 'android', '--no-install']);

// Some native file names are longer than Windows' 260-character limit. This makes CMake shorten them.
const gradleFile = join(copy, 'android', 'app', 'build.gradle');
const shortNames = 'android.defaultConfig.externalNativeBuild.cmake.arguments "-DCMAKE_OBJECT_PATH_MAX=240"';
const gradle = readFileSync(gradleFile, 'utf8');
if (!gradle.includes(shortNames)) writeFileSync(gradleFile, `${gradle}\n${shortNames}\n`);

// The sound package has such names too, and builds them by itself.
const rootFile = join(copy, 'android', 'build.gradle');
const shortSound = `subprojects {
  if (name == 'react-native-audio-api') {
    plugins.withId('com.android.library') {
      androidComponents.finalizeDsl { it.defaultConfig.externalNativeBuild.cmake.arguments.add('-DCMAKE_OBJECT_PATH_MAX=240') }
    }
  }
}`;
const root = readFileSync(rootFile, 'utf8');
if (!root.includes(shortSound)) writeFileSync(rootFile, `${root}\n${shortSound}\n`);

console.log(`Building the release APK for ${architecture}`);
run(
  '.\\gradlew.bat',
  [':app:assembleRelease', `-PreactNativeArchitectures=${architecture}`, '--max-workers=2', '--build-cache', '--console=plain'],
  {
    cwd: join(copy, 'android'),
    env: {
      ...env,
      // Passed through the environment, so the passwords stay out of the command line and the logs.
      'ORG_GRADLE_PROJECT_android.injected.signing.store.file': signing.store,
      'ORG_GRADLE_PROJECT_android.injected.signing.store.password': signing.storePassword,
      'ORG_GRADLE_PROJECT_android.injected.signing.key.alias': signing.keyAlias,
      'ORG_GRADLE_PROJECT_android.injected.signing.key.password': signing.keyPassword,
    },
  },
);

const { version } = JSON.parse(readFileSync(join(project, 'app.json'), 'utf8')).expo;
const output = join(project, 'dist', `chordflow-${version}-${architecture}.apk`);
mkdirSync(dirname(output), { recursive: true });
copyFileSync(join(copy, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'), output);

// Check the signature, because a debug-signed APK could never be updated with the real key.
const sdk = process.env.ANDROID_HOME ?? join(homedir(), 'AppData', 'Local', 'Android', 'Sdk');
const byVersion = (a, b) => a.localeCompare(b, undefined, { numeric: true });
const buildTools = readdirSync(join(sdk, 'build-tools')).sort(byVersion).at(-1);
if (!buildTools) fail(`no Android build-tools were found in ${sdk}.`);
const apksigner = join(sdk, 'build-tools', buildTools, 'lib', 'apksigner.jar');
const report = execFileSync(join(javaHome, 'bin', 'java.exe'), ['-jar', apksigner, 'verify', '--print-certs', output], {
  encoding: 'utf8',
});
if (!report.includes('CN=ChordFlow')) fail(`the APK is not signed with the ChordFlow key:\n${report}`);
console.log(`\nSigned APK ready: ${output}`);
