#!/usr/bin/env bash
set -euo pipefail

# Build an Android APK (Android 10 minSdk 29 up to Android 17+) from Vite dist -> public/web-aridop.apk
# Requirements: Node.js 22+, Java 21 (JDK), and Android SDK (ANDROID_HOME set).

if ! command -v java >/dev/null 2>&1; then
  echo "Error: Java (JDK 21) belum terpasang."
  exit 1
fi

SDK_ROOT="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [ -z "$SDK_ROOT" ]; then
  echo "Error: ANDROID_HOME / ANDROID_SDK_ROOT belum dikonfigurasi."
  exit 1
fi

if command -v sdkmanager >/dev/null 2>&1; then
  yes | sdkmanager --licenses >/dev/null 2>&1 || true
  sdkmanager "platform-tools" "platforms;android-29" "platforms;android-36" "build-tools;36.0.0" >/dev/null 2>&1 || true
fi

echo "1) Verifikasi TypeScript & membangun web app (Vite)..."
npm run lint
npm run build

echo "2) Menyiapkan proyek Android Capacitor (Android 10 - 17+)..."
if [ ! -d "android" ]; then
  npx cap add android
fi

node -e '
  const fs = require("fs");
  const path = require("path");
  const sdkRoot = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || "";
  if (sdkRoot) {
    fs.writeFileSync("android/local.properties", "sdk.dir=" + sdkRoot.replace(/\\/g, "/") + "\n");
  }
  const platformsDir = sdkRoot ? path.join(sdkRoot, "platforms") : "";
  let maxApi = 35;
  if (platformsDir && fs.existsSync(platformsDir)) {
    const nums = fs.readdirSync(platformsDir)
      .map((d) => /^android-(\d+)/.exec(d))
      .filter(Boolean)
      .map((m) => Number(m[1]))
      .filter((n) => n >= 35 && n <= 38);
    if (nums.length > 0) maxApi = Math.min(36, Math.max(...nums));
  }
  const varsPath = path.resolve("android/variables.gradle");
  let content = fs.readFileSync(varsPath, "utf8");
  content = content
    .replace(/minSdkVersion\s*=\s*\d+/g, "minSdkVersion = 29")
    .replace(/compileSdkVersion\s*=\s*\d+/g, "compileSdkVersion = " + maxApi)
    .replace(/targetSdkVersion\s*=\s*\d+/g, "targetSdkVersion = " + maxApi);
  fs.writeFileSync(varsPath, content);
  const propsPath = path.resolve("android/gradle.properties");
  let props = fs.existsSync(propsPath) ? fs.readFileSync(propsPath, "utf8") : "";
  if (!props.includes("android.suppressUnsupportedCompileSdk")) {
    props += "\nandroid.suppressUnsupportedCompileSdk=36,37\n";
    fs.writeFileSync(propsPath, props);
  }
  console.log("Android SDK:", { minSdkVersion: 29, compileSdkVersion: maxApi, targetSdkVersion: maxApi });
'

npx cap sync android
rm -f android/app/src/main/assets/public/*.apk

echo "3) Mengompilasi APK Android (debug)..."
chmod +x android/gradlew
./android/gradlew -p android assembleDebug --no-daemon

echo "4) Menyalin APK ke public/web-aridop.apk..."
mkdir -p public
cp android/app/build/outputs/apk/debug/app-debug.apk public/web-aridop.apk
test -s public/web-aridop.apk
echo "Selesai: public/web-aridop.apk"
