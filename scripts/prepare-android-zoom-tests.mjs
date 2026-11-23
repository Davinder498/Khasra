#!/usr/bin/env node
/**
 * After Expo prebuild, add a REAL AndroidX UIAutomator instrumentation test
 * to the generated native project. Never edit or commit mobile/android/.
 * This script is intentionally idempotent across Windows and Linux.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'mobile', 'uitest', 'KhasraZoomTest.java');
const androidRoot = join(root, 'mobile', 'android');
const gradlePath = join(androidRoot, 'app', 'build.gradle');
const destination = join(androidRoot, 'app', 'src', 'androidTest', 'java',
    'com', 'khasra', 'mobile', 'uitest', 'KhasraZoomTest.java');

function injectOnce(contents, match, insertion, already, label) {
  if (already.test(contents)) return contents;
  const next = contents.replace(match, insertion);
  if (next === contents) throw new Error('Generated Gradle template changed: missing ' + label);
  return next;
}

if (!existsSync(gradlePath) || !existsSync(source)) {
  throw new Error('Missing generated Android project or UI test. Run Expo prebuild first.');
}

let gradle = readFileSync(gradlePath, 'utf8');
gradle = injectOnce(gradle,
    /^android\s*\{/m,
    'android {\n    // Test the same bundled-JS release application installed on the phone.\n    testBuildType "release"',
    /^\s*testBuildType\s+["']release["']/m,
    'android block');
gradle = injectOnce(gradle,
    /^\s*defaultConfig\s*\{/m,
    '    defaultConfig {\n        testInstrumentationRunner "androidx.test.runner.AndroidJUnitRunner"',
    /^\s*testInstrumentationRunner\s+["']androidx\.test\.runner\.AndroidJUnitRunner["']/m,
    'defaultConfig block');
gradle = injectOnce(gradle,
    /^dependencies\s*\{/m,
    "dependencies {\n    androidTestImplementation 'androidx.test:runner:1.6.2'\n"
      + "    androidTestImplementation 'androidx.test.ext:junit:1.2.1'\n"
      + "    androidTestImplementation 'androidx.test.uiautomator:uiautomator:2.3.0'",
    /androidTestImplementation\s+['"]androidx\.test\.uiautomator:uiautomator:/,
    'dependencies block');

mkdirSync(dirname(destination), { recursive: true });
copyFileSync(source, destination);
writeFileSync(gradlePath, gradle, 'utf8');
console.log('Added AndroidX real pinch test to generated native Android project.');
console.log('Test class: com.khasra.mobile.uitest.KhasraZoomTest');
console.log('Build: :app:assembleRelease :app:assembleAndroidTest');
