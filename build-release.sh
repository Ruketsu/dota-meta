#!/usr/bin/env bash
# Сборка установщика и APK для публикации. Пути этого компьютера в программы не попадают.
# Перед запуском задайте JAVA_HOME, ANDROID_HOME и NDK_HOME. На Windows запускать в Git Bash.
set -euo pipefail
cd "$(dirname "$0")/app"
home=$(cygpath -w "${CARGO_HOME:-$HOME/.cargo}" 2>/dev/null || echo "${CARGO_HOME:-$HOME/.cargo}")
root=$(cygpath -w "$PWD/.." 2>/dev/null || echo "$PWD/..")
export RUSTFLAGS="--remap-path-prefix=$home=cargo --remap-path-prefix=$root=src"
v=$(node -p "require('./package.json').version")
npx tauri build
npx tauri android build --apk --split-per-abi --target aarch64 ${EXTRA_TARGETS:-}
mkdir -p ../release
cp "src-tauri/target/release/bundle/nsis/Dota Meta_${v}_x64-setup.exe" "../release/dota-meta-$v-windows-x64-setup.exe"
cp src-tauri/gen/android/app/build/outputs/apk/arm64/release/app-arm64-release.apk "../release/dota-meta-$v-android-arm64.apk"
if grep -lai "$(whoami)" src-tauri/target/release/dota-meta.exe src-tauri/target/aarch64-linux-android/release/libdota_meta_lib.so; then echo 'В сборке осталось имя пользователя'; exit 1; fi
echo ЧИСТО
