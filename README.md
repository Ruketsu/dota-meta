# Dota Meta

Статистика Dota 2 по текущему патчу и турнирам тир 1–2. Приложение для Windows и Android на Tauri 2, React и TypeScript.

- **Мета:** винрейт и пикрейт Immortal по позициям, пики и баны про-сцены, связки и контрпики.
- **Герои:** предметы с таймингами, прокачка, таланты.
- **Патч:** список изменений на русском.
- **Турниры:** расписание, группы и сетки, мета, разбор карт, команды и игроки.
- **Отмечено:** интересные матчи с заметками. Хранятся только на устройстве.

## Как устроено

GitHub Actions четыре раза в сутки запускает сборщик из `collector/` и кладёт результат в ветку [`data`](../../tree/data). Приложение скачивает оттуда свежий файл и работает с ним без интернета.

Список турниров — в [`collector/leagues.json`](collector/leagues.json).

## Запуск у себя

Нужны Node.js 24+, Rust и бесплатный токен [STRATZ](https://stratz.com/api). Скопируйте `.env.example` в `.env` и впишите токен.

```sh
npm install
npm run collect     # собрать данные в data/
npm run verify      # сверить их
cd app
npm install
npx tauri dev       # запустить приложение
npx tauri build     # собрать установщик для Windows
npx tauri android build --apk --split-per-abi --target aarch64   # собрать APK
```

Для APK нужны ещё JDK 21, Android SDK и NDK (переменные `JAVA_HOME`, `ANDROID_HOME`, `NDK_HOME`). APK подписывается отладочным ключом того компьютера, где собран. Сборки для публикации делает `build-release.sh`: он убирает из программ пути этого компьютера.

## Источники

Работает на [STRATZ](https://stratz.com), [OpenDota](https://www.opendota.com) и открытых данных Valve: изменения патчей, расписание и сетки турниров. Проект не связан с Valve. Dota 2 и изображения героев и предметов принадлежат Valve Corporation.
