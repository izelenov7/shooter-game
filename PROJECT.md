# PROJECT.md - браузерный шутер (референс: Cross Fire)

Долговременная память агента и рабочий документ проекта.
Читать перед каждым значимым действием. Обновлять при критичных изменениях. Не удалять и не перемещать.

Дата создания документа: 2026-12-31.

---

## 1. Продукт

- Шутер от первого лица в браузере. Референс - Cross Fire (mail.ru): городские карты, командный бой, узнаваемый набор оружия (AK, M4/M16, Deagle, MP5, AWM-подобные снайперки), быстрый TTK, аркадная отдача.
- Онлайна на первом этапе нет. Только локальный бой: игрок + боты.
- Продукт рассчитан на коммерческое использование (пользователь - самозанятый, рынок РФ). Отсюда жёсткое требование: все ассеты должны допускать коммерцию (CC0 или явное commercial OK).

## 2. Окружение и репозиторий

| Параметр | Значение |
|---|---|
| Корень проекта | `E:\Code\shooter_game` |
| git remote origin | `https://github.com/izelenov7/shooter-game.git` |
| Ветка | `master`, на 2026-12-31 коммитов в репозитории ещё нет |
| GitHub Pages | активирован пользователем |
| ОС / шелл | Windows 11; инструмент работает через `cmd.exe` (`cd /d ... && ...`); PowerShell 5.1 доступен как `powershell -NoProfile -Command` |
| Node / npm | v24.22.0 / 11.19.1, registry доступен (npm ping PONG) |
| Python | 3.15.2, установлены numpy 2.5.5 и pillow 13.0.0 |
| Blender | НЕ установлен |
| ffmpeg | НЕ установлен |
| pdftotext (poppler) | НЕ установлен (текст из PDF не извлекается штатно) |

Особенность GitHub Pages: если Source = GitHub Actions, GitHub создаёт окружение `github-pages` с `custom_branch_policies: true` и пустым списком разрешённых веток. Job `build` проходит, а `deploy` падает с аннотацией `Branch "master" is not allowed to deploy to github-pages`. Лечится только в UI: Settings -> Environments -> `github-pages` -> Deployment branches -> добавить `master` (или Default branch).

Особенность путей: в папке `assets\Downtown City MegaKit[Standard]` квадратные скобки ломают `Get-ChildItem` - использовать `-LiteralPath`.

### Установленные версии (2026-12-31, проверено сборкой)

| Пакет | Версия | Комментарий |
|---|---|---|
| three | 0.188.0 | |
| three-mesh-bvh | 0.10.1 | peer `three >= 0.159`. Опция BVH называется `targetLeafSize`, НЕ `maxLeafTris`. `MeshBVH` создан вручную, прототипы three не патчим |
| @types/three | 0.188.0 | самого three типы не ship'ятся, берём DefinitelyTyped |
| typescript | 5.9.3 | 7.1.2 - это новый Go-компилятор, экосистема плагинов ещё не догнала, сознательно остались на 5.x |
| vite | 8.4.6 | |
| vitest | 5.1.2 | |
| Node | v24.22.0 | npm registry доступен |

Важные API-факты, проверенные по исходникам:
- `THREE.Capsule` в ядре three НЕТ (есть только `examples/jsm/math/Capsule`), поэтому свой тип капсулы - `Line3 + radius`, ровно то, что принимает `ExtendedTriangle.closestPointToSegment`.
- `GLTFExporter.parse(obj, onDone, onError, { binary: true })` работает в Node, но ему нужен `FileReader` - в `tools/prepare_assets.mjs` есть асинхронный шим (экспортёр назначает `onloadend` ПОСЛЕ вызова `readAsArrayBuffer`, поэтому шим обязан резолвиться в микрозадаче).
- `MTLLoader.parse()` возвращает `MaterialCreator`, и `preload()` нужно вызывать у результата, а не у лоадера.
- Euler-порядок камеры - `YXZ`, `camera.rotation.set(pitch, yaw, 0)`. Вперёд при yaw=0 это `-Z`.

## 3. Стек (ПОДТВЕРЖДЁН пользователем 2026-12-31)

| Слой | Выбор | Обоснование |
|---|---|---|
| Язык | TypeScript (strict) | игра с большим числом сущностей, нужна перезапускаемая типизация |
| Сборка / dev-сервер | Vite | быстрый HMR, статический билд на GitHub Pages |
| Рендер | three.js (WebGL2) | полный контроль над камерой/материалами, GLTFLoader из коробки, лёгкая зависимость |
| Коллизии и hitscan | three-mesh-bvh | BVH по статической геометрии уровня: капсула игрока/бота + raycast для пуль. Без WASM, детерминированно |
| Физический движок | не используется на этапе 1 | rapier3d можно добавить позже для гранат и тряпичных объектов |
| Звук | нативный Web Audio API | пак звуков расслоен по дистанции (cl/mid/far) - нужен собственный слой выбора сэмпла и PannerNode |
| HUD / меню | обычный DOM + CSS поверх canvas | без React: меньше зависимостей, нет лишнего рендера на каждый кадр |
| Игровой цикл | фиксированный шаг симуляции + интерполяция рендера | стабильная физика и предсказуемый ИИ ботов |
| ИИ ботов | FSM + граф путевых точек | просто отлаживать на этапе 1; navmesh (three-pathfinding) - позже |
| Тесты | Vitest на чистой логике (урон, отдача, FSM) | рендер проверяется вручную |
| Линтер / форматтер | согласуется отдельно | вариант A: ESLint + Prettier, вариант B: Biome (один инструмент, быстрее) |
| Деплой | GitHub Actions: `npm ci -> build -> upload-pages-artifact -> deploy-pages` | `base: '/shooter-game/'` в vite.config.ts |

## 4. Инвентарь ассетов (проверено фактически 2026-12-31)

Всего в `assets/`: 3063 файла, 1.48 ГБ. Файлов больше 95 МБ нет, но в git такой объём класть нельзя.

| Пак | Состав | Формат / вес | Лицензия | Роль | Вердикт |
|---|---|---|---|---|---|
| `URBAN\URBAN` | Building Parts, Buildings Prebuild (flat_Lshape*, flat_square*, Hangar1), Bus stops, Cones & Barriers (Bollards/Concrete/Cones/Type2/Type3), Fences, Litter (Dumpsters/TrashCan/Trash), Pipes, Roads (Road type 1-4, Road sides, мосты/рампы/развязки), Traffic lights, Vents, Walls & Fences, textures (39 файлов) | 483 GLB + 483 FBX, GLB: 41 МБ, средний 86 КБ, текстуры вшиты в GLB | файла лицензии НЕТ; автор не определён (FBX собран Blender 4.3, нейминг и стиль - как у Quaternius) | основа карты этапа 1 | использовать, но лицензию подтвердить (см. раздел 9) |
| `all_fences` | 8 типов заборов: brick_fence, drystone_wall, low_wooden_fence, metal_fence, plackard_wall, plaster_wall, white_picket_fence (+fancy), ворота | GLB/FBX/OBJ, 192 файла; textures дублирует URBAN | файла лицензии НЕТ | периметр карты, укрытия | дубликат `URBAN\Fences`; брать из URBAN |
| `Downtown City MegaKit[Standard]` | Quaternius. `Exports\FBX (Unity)`, `Exports\FBX (Unreal Engine)`, `Exports\glTF (Godot)` (153 gltf + 153 bin), Textures (29 png + 3 HDR интерьерных «фейковых окон» по 5-6 МБ), 3 Preview jpg | glTF раздельный (gltf+bin), 306 FBX | CC0 1.0 (`License_Standard.txt`, Quaternius) | запасной/дополнительный набор городских зданий, модульные детали (Brick_Column, CornerColumn, Trim...) | подтверждённый CC0, можно свободно |
| `Ultimate Gun Pack - July 2019` | Quaternius. 55 моделей: AssaultRifle_1..5, AssaultRifle2_1..4, Bullpup_1..3, Pistol_1..6, Revolver_1..5, Shotgun_1..4/SawedOff/ShortStock, SniperRifle_1..6, SubmachineGun_1..5 + аксессуары (Scope_1..3, Silencer_*, Bayonet, Bipod, Flashlight, Grip, Stock, Tripod) | FBX средний 34 КБ (1.9 МБ на все 55), OBJ + MTL. MTL содержит ТОЛЬКО цвета (Kd/Ks/Ns), текстур нет | CC0 1.0 (`License.txt`, Quaternius) | основной источник оружия: viewmodel и модель в мире/у ботов | лучший выбор по весу; OBJ+MTL грузится three.js напрямую, конвертация не обязательна |
| `Classic Weapons Pack v1.7` | Stein Games. 15 стволов: 1911, 45-70, AK47, AKM, Bizon, Bullpup, Deagle, M14, M700, Mac10, MP5, MP7, Tec9, Vector + Bullet | `SKM_*.fbx` (Unreal-нейминг) + PBR-текстуры 2K-4K: albedo до 8 МБ, N/R/M/AO/RMAO; на один AK47 около 35 МБ | CC0 1.0 (`license.txt`, Stein Games) | «взрослые» детальные модели оружия, имена совпадают с Cross Fire (AK47, MP5, Deagle, M700) | CC0, но для браузера тяжёлый: нужен даунскейл текстур до 1024/512 и конвертация в GLB. Отложенный вариант |
| `RetroWeaponsPack` | FP_Arms (полный набор FBX-анимаций для 4 классов: Pistol_01, Rifle_01, Shotgun_01, SMG_01; Cycles: Breathing/Walk/Run/Walk_Aiming/Walk_Crouching; OneTime: Fire/Fire_Aiming/Reload/Interact; Poses: BasePose/AimPose; Transitions: Draw/Hide/AimStart/AimEnd), Guns (4 ствола + Projectiles), FX (MuzzleFlash.png, LowRes_Noise.png, Smoke_Mesh.fbx, Wallhit_Debris.fbx) | 129 файлов, 765 МБ; FBX-анимации рук по 10-62 МБ каждый (внутри, судя по всему, вшитые медиа); текстуры маленькие (FPS_Arms_Albedo.png 11 КБ) | только `Readme.pdf`, текст не извлекается (нет pdftotext), автор не определён | теоретически - идеальный источник FP-рук с анимациями | НЕ использовать на этапе 1: 765 МБ FBX не сконвертировать без Blender + лицензия неизвестна |
| `Low Poly Characters` | Floreswa. 9 персонажей: male01_1..3, male02_1..3, male03_1..3 + glasses01/02 + sofa | FBX, по 157-167 КБ. Проверено бинарно: Skin=1, Cluster=27, LimbNode есть (риг есть), AnimationStack/AnimationLayer/AnimationCurve = 0 (анимаций НЕТ) | коммерция разрешена, но запрещены изменение, распространение и сублицензирование (`license.txt`) | гражданские персонажи | для ботов шутера не подходит: нет анимаций, нет солдат, запрещена модификация |
| `psx-first-person-arms-free-game-assets` | `arms_rig.glb`: 1 mesh, 52 кости, 1 скин, 18 анимаций: finger_gun_broken/fire/fix/idle, grab.L/R, guard_draw/idle, jab.L/R, knife_draw/hit_01/hit_02/idle, push.L/R, relax, rest. Текстуры: arms_01.png, arms_gloves_01.png, arms_uv.png. Плюс `Old Versions\PSX_First_Person_Arms_Free (2024)` | GLB готовый, лёгкий | файла лицензии НЕТ (пак называется «free», источник - itch.io, автор не определён) | FP-руки | кандидат, но нет анимаций удержания винтовки/перезарядки (ближний бой и «пальцевой пистолет»). Лицензию подтвердить |
| `audio\audio\ogg` | 806 ogg, 15.5 МБ, 22 набора: 1911, 300, 357, 45, 556, 762, 9mm, ak102, ak47, fal, g36c, Glock, HK416, m14, m16, M9, makarov, Mp5, MPX, UMP, ump45, USP. Слои: fire_cl/mid/far, tail_cl/mid/far, mech, fire_dry, fire_sup_* (глушитель), ExteriorReflectionLayer01..03, InteriorReverb | ogg, 15.5 МБ суммарно | файла лицензии НЕТ; нейминг (ExteriorReflectionLayer, InteriorReverb, fire_cl/mid/far + tail) характерен для выгрузки звуков из коммерческой игры | звуки выстрелов | по звуку выстрела - лучший доступный материал. Риск по правам высокий, для релиза подтвердить или заменить |
| `BlockoutAssets` | `BasicBlockoutMeshes.fbx` | 1 файл | неизвестна | greybox-блоки | для прототипа геометрии |

Дополнительно проверено:
- `.HDR` в проекте только три, все из Downtown City MegaKit и это интерьерные текстуры «фейковых окон», не skybox. Неба в ассетах нет.
- UI/HUD-ассетов (иконки, прицелы, шрифты) в `assets/` нет вообще.

## 5. Пробелы в ассетах (что придётся добыть)

1. Анимированные персонажи-солдаты для ботов (idle / walk / run / death). РЕШЕНО 2026-12-31: берём Quaternius Ultimate Animated Character Pack (CC0, 52 модели, нужны Soldier_Male/Soldier_Female или BlueSoldier_*). Загрузка ручная пользователем, скриптовая отдача Google Drive сейчас закрыта квотой. Целевая папка: `assets\Quaternius_UltimateAnimatedCharacters\`.
2. FP-руки с анимациями удержания и перезарядки винтовки/пистолета. `psx-...` не покрывает, `RetroWeaponsPack` неконвертируем. На этапе 1 обходимся viewmodel оружия без рук.
3. Небо (skybox / HDRI). На этапе 1 - процедурное небо (градиент/Sky из three.js), загрузок не требует.
4. Звуки: шаги, перезарядка (частично есть `*_mech_*`, `*_fire_dry_*`), попадания по телу и броне, хитмаркер, смерть, UI-клики. На этапе 1 используем `mech`/`dry` из `audio` для перезарядки, остальное - позже.
5. HUD-иконки (оружие, здоровье, патроны). Правило пользователя: иконки брать из профессионального набора, не рисовать SVG вручную. На этапе 1 HUD текстовый + прицел из простых линий.

Проверенные каналы добычи (факт на 2026-12-31):
- Google Drive Quaternius: список файлов публичной папки читается скриптом через `https://drive.google.com/embeddedfolderview?id=<FOLDER>#list` (работает, `tools\gdrive_list.py`), но скачивание файла через `uc?export=download&id=` сейчас отдаёт HTML `Google Drive - Quota exceeded`. То есть пак «Ultimate Animated Character Pack» (CC0, 52 модели, есть Soldier_Male/Soldier_Female/BlueSoldier/Ninja, формат glTF) виден, но автоматом не качается. Нужна либо ручная загрузка пользователем в браузере, либо повторная попытка позже.
- Kenney (CC0): каталог доступен, нужные паки - `/assets/animated-characters-protagonists` (10 ассетов) и `/assets/animated-characters-retro`. Страница отдаёт `data-download-url="https://kenney.nl/download-link"` с `data-download-id` (hex от `assets/<slug>`), но прямой GET/POST на этот эндпоинт даёт 404 - нужен корректный вызов из браузера или доработка скрипта.
- Grab3D (по памяти: CC0 GLB без логина) - проверен, паков с персонажами нет: city-builder, farming-sim, life-sim, racing, rpg-dungeon, shop-tycoon.
- itch.io - требует ручного шага в браузере (email в форме покупки).
- poly.pizza / OpenGameArt - не проверялись, кандидаты на следующую попытку.

## 6. Пайплайн ассетов и структура репозитория

Принцип: в git и в публикацию попадает ТОЛЬКО отобранный и обработанный набор, а не исходные 1.48 ГБ.

- `assets/` - исходники, в git НЕ попадают (`.gitignore`), остаются на диске как библиотека.
- `tools/` - служебные скрипты обработки и разведки (в git попадают). Уже есть:
  - `tools/glb_inspect.py` - состав GLB/gltf: меши, материалы, скины, суставы, имена анимаций.
  - `tools/probe_meta.py` - метаданные glTF (generator/extras/images) и строки заголовка FBX (Blender version, Author) для определения авторства.
  - `tools/gdrive_list.py` - листинг публичной папки Google Drive.
  - `tools/gdrive_get.py` - скачивание файла с Google Drive по id (сейчас упирается в quota).
  - `tools/find_links.py`, `tools/scrape_links.py`, `tools/pdf_text.py` - разведка страниц и PDF.
- `tools/tmp/` - временные файлы, в git не попадают.
- `public/assets/models/`, `public/assets/audio/`, `public/assets/textures/` - обработанный набор для рантайма: GLB/GLTF, отобранные ogg, текстуры в нужном размере. Вот это коммитится.
- Обработка: конвертация FBX/OBJ -> GLB, даунскейл текстур, упаковка уровня (объединение статики в один меш для BVH), нарезка звуков. Конвертер FBX -> GLB пока НЕ выбран: Blender не установлен. Варианты: portable Blender + batch-скрипт; node-скрипт на three (FBXLoader + GLTFExporter); не конвертировать вовсе (на этапе 1 хватает GLB из URBAN и OBJ из Ultimate Gun Pack).

### Фактическая структура кода (создана на этапе 1)

```
index.html            canvas + HUD + overlay, без фреймворка
vite.config.ts        base '/shooter-game/', build.assetsDir 'static' (чтобы dist/assets
                      оставался библиотекой ассетов, а бандлы жили в dist/static)
src/
  main.ts             бутстрап, в DEV вешает игру на window.game для отладки
  styles.css          HUD и overlay
  assets/manifest.json  генерируется tools/prepare_assets.mjs, коммитится
  core/angles.ts      lookDirection / rightVector / angleTo / angleDelta / approachAngle / pitchTo
  core/clock.ts       FixedTimestepClock, шаг 1/60, clamp больших dt
  core/input.ts       клавиатура + мышь + Pointer Lock, дельты мыши копятся и сливаются раз в кадр
  world/types.ts      Placement / LevelDef / категории ground|solid|prop|decor / isBlocking
  world/footprint.ts  XZ-габариты модели с учётом поворота, пересечения, Liang-Barsky
  world/nav.ts        buildNavGraph (сетка -> фильтр по укрытиям -> рёбра с 2D LOS) + BFS findPath
  world/validate.ts   статическая проверка раскладки: неизвестные модели, выход за границы,
                      пересечения solid, спавны внутри геометрии
  world/manifest.ts   parseManifest / modelBounds
  world/level.ts      загрузка GLB, нормализация по bbox, InstancedMesh на (модель, материал),
                      слияние blocking-геометрии в один BufferGeometry -> BVH
  world/collider.ts   WorldCollider: raycast, raycastFloor, isLineBlocked, resolveCapsule
  world/levels/crossroad.ts  карта этапа 1
  combat/combatant.ts интерфейс всего, во что можно попасть
  combat/hitscan.ts   resolveShot: ближайшая капсула vs мир vs пол, урон с фоллофом и зоной
  player/player.ts    капсульный контроллер: WASD/бег/присед/прыжок, гравитация, коллизии
  weapons/damage.ts   фоллоф урона, множители зон, zoneForHeight
  weapons/raycast.ts  луч против вертикальной капсулы (с поправкой на вход по хорде)
  weapons/definitions.ts  RIFLE (AK-47, 7.62) и SMG (MP5, 5.56)
  weapons/weapon.ts   конечный автомат: очередь, магазин, 3 фазы перезарядки, отдача с возвратом
  bots/bot.ts         FSM patrol/engage/dead, зрение (дистанция + FOV + LOS), реакция,
                      стрейф, анти-застревание, респаун на самом дальнем спавне
  bots/bot_view.ts    тело бота-заглушки: капсула + голова + маркер лица + модель оружия,
                      падение при смерти
  render/renderer.ts  WebGLRenderer, процедурное небо-градиент, солнце с тенями, viewScene
  render/textures.ts  процедурные canvas-текстуры (вспышка, пыль) - внешних картинок нет
  render/viewmodel.ts оружие от первого лица: нормализация по bbox, масштаб под реальную
                      длину ствола, bob, отдача, вспышка
  render/effects.ts   пулы частиц попадания и трассеров
  audio/sound.ts      Web Audio: декод один раз, выбор слоя close/mid/far по дистанции,
                      ручной pan и аттенюация, разброс высоты тона, без повтора сэмпла подряд
  ui/hud.ts           DOM-HUD, трогает DOM только при изменении значения
  game/game.ts        сборка всего, фиксированный шаг + рендер, два прохода (мир, затем viewmodel)
```

### Факты об ассетах, установленные измерениями

- `road_straight` (URBAN `road_1_straight`) при `rotY = 0` идёт ВДОЛЬ Z: бордюры - две полосы по `x = -8..-6` и `6..8`. Проверено `tools/curb_axis.py` по вершинам. Поэтому улица, идущая вдоль X, ставится с `rotY = PI/2`.
- `road_side_full` - полоса 3 x 16 м вдоль Z при `rotY = 0`.
- Все модели URBAN имеют произвольный офсет из исходной Blender-сцены (например `flat_square_brick` центрирован в `(32.5, 8.5, -62.5)`), поэтому `level.ts` нормализует каждую модель: центр bbox по XZ в ноль, `minY` на уровень пола. Координаты в раскладке карты после этого означают ровно то, что написано.
- Плитки дороги и тротуара толщиной 0.32 м топятся на `-0.32`, чтобы их верх совпал с полом `y = 0`; пол карты - аналитический (`collider.floorY`), в BVH не входит.
- Оружие из Ultimate Gun Pack примерно в 3 раза крупнее реального: `weapon_rifle` имеет длину 3.105 единицы. `viewmodel` сам приводит модель к реальной длине ствола (0.95 м для AK), ручные масштабы не нужны.
- Коллайдер карты `crossroad` - 11 352 треугольника (проверяется тестом-бюджетом).

## 7. План этапов

Каждый этап согласуется с пользователем до начала. Перед следующим этапом - ручное тестирование предыдущего.

- Этап 0 (готов): выбор стека, инвентаризация ассетов, PROJECT.md. Код игры не пишется.
- Этап 1 (РЕАЛИЗОВАН 2026-12-31, ждёт ручного тестирования пользователем): каркас Vite + TS + three; карта `crossroad` из GLB URBAN со статическим коллайдером на BVH; игрок от первого лица (WASD, бег, присед, прыжок, Pointer Lock); 2 бота на FSM patrol/engage/dead; hitscan с уроном, фоллофом по дистанции, зонами head/body и смертью; HUD (здоровье, магазин/патроны, счёт, прицел, хитмаркер, полоса перезарядки, vignette урона); звук выстрела со слоями close/mid/far + хвосты + гильзы; viewmodel AK с bob, отдачей и вспышкой; трассеры и пыль от попаданий; `.gitignore` на `assets/`; CI/CD GitHub Actions на Pages.
  - Проверено автоматически: `tsc --noEmit` чисто, 59/59 тестов Vitest, production-сборка 734 КБ (190 КБ gzip), preview-сервер отдаёт index/бандл/GLB/OGG/текстуры по base-пути `/shooter-game/` (коды 200).
  - НЕ проверено (нужен браузер): сам рендер, ощущение от управления, вид карты, баланс ботов.
- Этап 2 (дальше, не начинать без согласия): анимации ботов и FP-рук, перезарядка, отдача, несколько стволов, навигация ботов по карте, эффект попаданий, мини-карта, меню.
- Этап 3+: раунды/респауны, гранаты, боты-команды, производительность (инстансинг, LOD), затем онлайн.

## 8. Соглашения

- Команды - в форме, работающей в `cmd.exe` инструмента (цепочки через `&&`), либо `powershell -NoProfile -Command`. Пути со скобками и пробелами - через `-LiteralPath`.
- Литеральный контент из ТЗ пользователя воспроизводить дословно, включая не-ASCII глифы.
- После зелёных проверок коммитить и пушить в origin можно не спрашивая (правило пользователя от 2026-12-21). Граница согласования - переход к следующему этапу.
- Не предлагать перенос или удаление PROJECT.md.
- Каждый новый ассет перед использованием проверять на право коммерческого использования.

## 9. Открытые вопросы

1. Источник «серых» паков (`URBAN`, `all_fences`, `audio`, `psx-first-person-arms`, `RetroWeaponsPack`) пользователь уточнит позже. Решение от 2026-12-31: на этапе 1 используем `URBAN` (карта) и `audio` (звуки выстрелов) как есть, статус «неподтверждённые» держим в разделе 4 и поднимаем вопрос снова перед коммерческим релизом.
2. Ожидается ручная загрузка пользователем пака Quaternius Ultimate Animated Character Pack (CC0) в `assets\Quaternius_UltimateAnimatedCharacters\`. До появления моделей боты работают на капсулах-заглушках.
3. Линтер/форматтер: по умолчанию ESLint + Prettier, если пользователь не попросит Biome.

## 10. Журнал решений

- 2026-12-31: проведена фактическая инвентаризация `assets/` (3063 файла, 1.48 ГБ). Подтверждённые CC0-паки: Downtown City MegaKit, Ultimate Gun Pack, Classic Weapons Pack. Подтверждённая коммерция без права модификации: Low Poly Characters. Без лицензионного файла: URBAN, all_fences, audio, psx-first-person-arms, RetroWeaponsPack.
- 2026-12-31: установлено, что в ассетах нет ни одной скелетной анимации персонажа и нет неба - это блокирующие пробелы для этапа 1.
- 2026-12-31: `RetroWeaponsPack` исключён из пайплайна (765 МБ FBX, Blender отсутствует, лицензия неизвестна).
- 2026-12-31: `Low Poly Characters` исключён как источник ботов (риг есть, анимаций нет, модификация запрещена лицензией).
- 2026-12-31: автоматическая загрузка с Google Drive не работает (Quota exceeded) - списки папок читаются, файлы не отдаются.
- 2026-12-31: пользователь утвердил стек (TypeScript + Vite + three.js + three-mesh-bvh, Web Audio, DOM/CSS HUD, фиксированный шаг, Vitest, деплой GitHub Actions на Pages).
- 2026-12-31: пользователь утвердил источник персонажей - Quaternius Ultimate Animated Character Pack (CC0), загрузка вручную пользователем; до её завершения боты на капсулах-заглушках.
- 2026-12-31: пользователь утвердил использование `URBAN` и `audio` на этапе 1 несмотря на неподтверждённую лицензию; источник будет уточнён позже.
- 2026-12-31: пользователь утвердил объём этапа 1 полностью («как описан»), включая деплой на GitHub Pages.
- 2026-12-31: конвертация OBJ -> GLB работает прямо в Node через three (OBJLoader + MTLLoader + GLTFExporter + шим FileReader), Blender для этого не нужен. Значит пайплайн ассетов не зависит от внешних инструментов.
- 2026-12-31: `RetroWeaponsPack/FX/Textures/MuzzleFlash.png` НЕ используется - пак исключён из-за неизвестной лицензии. Вспышка и пыль генерируются процедурно на canvas.
- 2026-12-31: раскладка карты проверяется объективно без браузера - `validateLevel` + тесты (`src/world/crossroad.test.ts`). Валидатор сразу нашёл два реальных пересечения (забор с контейнером, боллард с контейнером), они устранены.
- 2026-12-31: ориентация дорожной плитки определена измерением по вершинам (`tools/curb_axis.py`), а не на глаз: `road_straight` идёт вдоль Z. Раскладка улицы исправлена.
- 2026-12-31: боты на этапе 1 ходят по аналитическому полу (карта плоская, поднимаемой геометрии нет) - это осознанное упрощение, прыжки и высоты появятся вместе с анимированными моделями.
- 2026-12-31: первый прогон GitHub Actions (run 52969286188). Job `build` зелёный целиком: Install, Typecheck, Unit tests, Build, Configure Pages, Upload artifact. Job `deploy` упал с аннотацией `Branch "master" is not allowed to deploy to github-pages due to environment protection rules` - подтвердилось известное ограничение: при Source = GitHub Actions окружение создаётся с пустым списком разрешённых веток. Лечится только в UI пользователем (см. раздел 11), кода не требует.
- 2026-12-31: статус GitHub Actions проверяется без `gh` скриптом `tools/gh_actions.py <owner> <repo> [runs]` - он печатает run, все job'ы, шаги и аннотации провалов через REST API.
- 2026-12-31: ИНЦИДЕНТ этапа 1. Игра не стартовала в браузере: `assetUrl()` склеивал `BASE_URL` с путём манифеста, а пути манифеста относительны `public/assets/`, поэтому запрос шёл на `/shooter-game/models/...` вместо `/shooter-game/assets/models/...`. Dev/preview-сервер отвечает на 404 index.html (SPA-фолбэк), GLTFLoader парсил HTML как JSON - `Unexpected token '<', "<!doctype "... is not valid JSON`. Починено в коммите 24a9cc2, добавлен регрессионный тест `src/world/manifest.test.ts` (сверяет каждый путь манифеста с диском и сегмент `assets/` в URL).
- 2026-12-31: УРОК из инцидента. Моя smoke-проверка preview-сервера была ложно-зелёной, потому что URL я набирал руками, а не брал из кода. Отныне проверять раздачу ассетов только URL'ом, который строит приложение (см. тест `manifest.test.ts`), либо сверять content-type: битый путь отдаёт `200 text/html`, правильный - `model/gltf-binary` / `audio/ogg` / `image/jpeg`.
- 2026-12-31: в devDependencies добавлен `@types/node`, в tsconfig `types: ["vite/client", "node"]` - тесты используют node:fs/node:path.
- 2026-12-31: ЗАМЕРЦАНИЕ ЗЕМЛИ (z-fighting) из первого ручного теста. Причина - раскладка дорог: плитки 16x16 лежали и по X, и по Z, и junction в центре, из-за чего центральный квадрат 16x16 м и углы тротуаров были покрыты несколькими совпадающими по высоте плитками. Карта перестыкована на 80x80 м: junction + рукава по 16 м без перекрытий; тротуарные полосы и колонны стыкуются впритык, а четыре угловых квадрата, где они неизбежно пересекаются, разведены по высоте на 1 см (копланарность и есть мерцание, 1 см не виден). Добавлен регрессионный тест «has no coplanar ground tiles». Забор и ворота двора SW с карты сняты как источник риска раскладки.
- 2026-12-31: ОРУЖИЕ НА УРОВНЕ ГОЛОВЫ из первого ручного теста. Причина - viewmodel центрировал модель по bounding box, а у АК магазин тянет центр бокса вниз, поэтому ось ствола оказывалась почти на линии прицела. Теперь `computeBoreAxis()` считает центроид вершин передней четверти модели (ствол и мушка) и ставит на целевой офсет ОСЬ СТВОЛА, а не центр бокса; офсет цели - 24 см ниже глаза и 20 см правее. Покрыто юнит-тестом на синтетической винтовке.

## 11. Как запускать и что проверять

Команды (из корня `E:\Code\shooter_game`):

| Команда | Что делает |
|---|---|
| `npm run dev` | dev-сервер Vite, открывать `http://localhost:5173/shooter-game/` |
| `npm run build` | typecheck + production-сборка в `dist/` |
| `npm run preview` | раздача собранного `dist/` (проверка перед деплоем) |
| `npm test` | 59 unit-тестов (урон, ray-capsule, оружие, навграф, раскладка карты, hitscan) |
| `npm run typecheck` | только `tsc --noEmit` |
| `npm run assets:prepare` | пересобрать `public/assets/` и `src/assets/manifest.json` из `assets/` |

Что смотреть в первую очередь при ручном тесте этапа 1:
1. Карта узнаваема как город: улицы с бордюрами идут крестом, разметка/бордюры параллельны направлению улицы (это место, где была исправлена ориентация плитки).
2. Игрок не проваливается и не проходит сквозь здания, заборы, контейнеры и бетонные блоки; прыжок не перелетает через стену 2.08 м.
3. Боты ходят, замечают игрока, стреляют и умирают; труп падает и через 4 с исчезает на респаун.
4. Звук выстрела отличается у своего и чужого выстрела и меняется с дистанцией (слои close/mid/far).
5. HUD: здоровье, `30 / 90`, счёт, хитмаркер при попадании, полоса перезарядки по `R`.
6. В консоли браузера не должно быть ошибок; строка `[level] {...}` показывает число плейсментов, треугольников, узлов навграфа и время загрузки.

Перед деплоем: в Settings -> Environments -> `github-pages` -> Deployment branches добавить `master` (иначе job `deploy` падает с `Branch "master" is not allowed to deploy to github-pages`, см. раздел 2).
