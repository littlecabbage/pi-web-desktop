# Pi WB Desktop

[English](../README.md) | [中文文档](./README.zh-CN.md) | [日本語](./README.ja.md)

Локальный интерфейс для [pi coding agent](https://github.com/earendil-works/pi) на рабочем столе и в браузере. Использует те же настройки и файлы сессий, что и pi.

[littlecabbage/pi-wb-desktop](https://github.com/littlecabbage/pi-wb-desktop) — независимый проект с открытым исходным кодом на основе [agegr/pi-web](https://github.com/agegr/pi-web), со своими версиями и релизами.

![Главная страница Pi WB Desktop с недавними проектами и сессиями](./screenshot2.png)

## Возможности

- **Рабочее пространство сессий**: просмотр, продолжение, переименование, экспорт и удаление диалогов, сгруппированных по проектам, с отображением состояния выполнения, использования контекста, стоимости и сведений о сжатии.
- **Два способа создать ветку**: **New session** создаёт независимый файл сессии из более раннего сообщения, а **Edit from here** создаёт ветку внутри текущей сессии.
- **Ссылка на другую сессию**: введите `#` в поле ввода, выберите диалог, и его запись (ограниченной длины) попадёт в ваше сообщение как исторический контекст.
- **Инструменты для файлов проекта**: просмотр и загрузка файлов, проверка Git Diff, предпросмотр исходного кода, Markdown, изображений, аудио, PDF и DOCX с автоматическим обновлением.
- **Git worktree**: переключение рабочих деревьев в боковой панели с сохранением общей группы сессий одного репозитория.
- **Настройка через Web**: управление входом в Provider и API Key, моделями, тестами моделей, пакетами плагинов и навыками без выхода из Pi WB Desktop.
- **Интерфейс на английском, китайском, корейском и русском**: при первом запуске Pi WB Desktop учитывает язык браузера. Изменить его можно в Settings → General → Language.

## Быстрый старт

### Настольное приложение

**Версия 0.26.0 ещё не выпущена.** Сначала проверьте [GitHub Releases](https://github.com/littlecabbage/pi-wb-desktop/releases). Ссылки и команды ниже работают только после публикации соответствующих файлов. Слияние в `main` запускает только проверки и сборку. Тег `v*` создаёт черновик, релиз публикуется вручную.

| | Скачать | Требования |
| --- | --- | --- |
| **Mac · Tauri** | [Apple silicon](https://github.com/littlecabbage/pi-wb-desktop/releases/latest/download/Pi-WB-Desktop-macos-arm64.zip) · [Intel](https://github.com/littlecabbage/pi-wb-desktop/releases/latest/download/Pi-WB-Desktop-macos-x64.zip) | macOS 13.5 или новее |
| **Mac · меню (переходный вариант)** | [Apple silicon](https://github.com/littlecabbage/pi-wb-desktop/releases/latest/download/Pi-WB-Menu-macos-arm64.zip) · [Intel](https://github.com/littlecabbage/pi-wb-desktop/releases/latest/download/Pi-WB-Menu-macos-x64.zip) | macOS 13.5 или новее |
| **Windows · трей** | [x64](https://github.com/littlecabbage/pi-wb-desktop/releases/latest/download/Pi-WB-Desktop-windows-x64.zip) · [Arm64](https://github.com/littlecabbage/pi-wb-desktop/releases/latest/download/Pi-WB-Desktop-windows-arm64.zip) | Windows 10 или 11 |

- **[Mac](./macos-app.md)**: перенесите `Pi WB Desktop.app` в «Программы» для работы в отдельном окне Tauri. Для запуска в браузере есть отдельное приложение `Pi WB Menu.app` в строке меню.
- **[Windows](./windows-app.md)**: распакуйте весь архив в доступную для записи папку и запустите `Pi WB Desktop.exe`. Приложение в трее открывает браузер.

### Установка CLI из GitHub Releases

Установите опубликованный архив с помощью Node.js 22.19.0 или новее. Публикация в реестре npm необязательна и выполняется вручную.

```bash
npm install -g https://github.com/littlecabbage/pi-wb-desktop/releases/latest/download/pi-wb-desktop.tgz
pi-wb
```

Чтобы попробовать эту же версию без глобальной установки, используйте `npx`.

```bash
npx https://github.com/littlecabbage/pi-wb-desktop/releases/latest/download/pi-wb-desktop.tgz
```

Если браузер не открылся, перейдите на [http://127.0.0.1:30141](http://127.0.0.1:30141).

#### Управление глобальной установкой

```bash
pi-wb version          # вывести установленную версию
pi-wb status           # список запущенных серверов
pi-wb stop [--port N]  # остановить запущенный сервер
pi-wb open [--port N]  # открыть запущенный сервер в браузере
```

Для обновления выполните `pi-wb stop` и повторите установку. Для удаления: `npm uninstall -g @littlecabbage/pi-wb-desktop`. Перед переходом завершите задачи и закройте старое приложение или выполните `pi-web stop`. Данные pi общие, не редактируйте одну сессию одновременно с двух серверов. Для отката закройте новую версию и запустите сохранённую старую.

Для переноса браузерных данных между разными адресами остановите старый сервер. В старом приложении экспорта нет. Откройте новую версию по старому адресу (тот же протокол, хост и порт) в прежнем профиле браузера и экспортируйте данные в Settings → General → Transfer browser data. Затем импортируйте файл на той же странице настроек по новому адресу.

## Настройка

Параметры CLI имеют приоритет над `PI_WB_*`. Если переменная не задана, используется соответствующая `PI_WEB_*`.

| Параметр или переменная окружения | Назначение | Значение по умолчанию |
| --- | --- | --- |
| `--help`, `-h` | Показать параметры запуска и выйти | — |
| `--port <port>`, `-p <port>` или `PORT` | Порт сервера | `30141` |
| `--hostname <host>`, `-H <host>` или `PI_WB_HOSTNAME` | Имя хоста для привязки | `127.0.0.1` |
| `--no-open` или `PI_WB_NO_OPEN=1` | Не открывать браузер автоматически | Браузер открывается |
| `PI_WB_APP_NAME` | Имя установленного PWA | `Pi WB Desktop` |
| `PI_WB_SKIP_VERSION_CHECK=1` | Отключить проверку обновлений Pi WB Desktop | Не задано |
| `PI_WB_ALLOWED_HOSTS` | Другие имена хостов, на которые отвечает Pi WB Desktop, например имя обратного прокси, через запятую | Не задано |
| `PI_WB_FRAME_ANCESTORS` | Источники, которым разрешено встраивать Pi WB Desktop в iframe, через запятую | Только тот же источник |
| `PI_WB_WORKTREE_BASE_SUFFIX` | Окончание имени папки, в которой Pi WB Desktop создаёт worktree | `-worktrees` |
| `PI_WB_PASSWORD` | Пароль для входа; API-клиенты используют Basic Auth с именем `pi` | Без пароля |
| `PI_WB_IDLE_TIMEOUT_MS` | Через сколько миллисекунд простоя сессия закрывается; `0` — не закрывать | `600000` (10 мин) |
| `PI_WB_SHUTDOWN_DEADLINE_MS` | Сколько миллисекунд расширения получают на обработку `session_shutdown` | `5000` (5 с) |
| `PI_CODEMODE_MAX_WORKERS` | Сколько скриптов codemode может выполняться одновременно во всех сессиях; каждому доступно до 256 МБ | `8` |

Пример:

```bash
pi-wb -p 8080 --no-open
PI_WB_APP_NAME='Work Pi' pi-wb
```

### Удалённый доступ

Любой, кто имеет доступ, может запускать команды на вашем компьютере. Отдельное окно Mac работает только локально. Для удалённого доступа через CLI используйте длинный случайный пароль и доверенную сеть:

```bash
PI_WB_PASSWORD='длинный-случайный-пароль' pi-wb --hostname 0.0.0.0
```

Пароль не шифрует соединение. Для доступа через интернет используйте HTTPS через обратный прокси или VPN и добавьте имя хоста прокси в `PI_WB_ALLOWED_HOSTS`.

По обычному HTTP браузер открывает не больше шести соединений, поэтому при множестве открытых чатов, терминалов или предпросмотров запросы ждут; см. [Serving Pi WB Desktop over HTTP/2](./http2.md).

### Docker

[Локальная сборка с Docker Compose](./docker.md). Образы GHCR публикуются вручную и не для каждого релиза.

### HTTP-прокси

Запросы к моделям идут через прокси из `HTTP_PROXY`, `HTTPS_PROXY` и `NO_PROXY`.

В macOS и Linux:

```bash
HTTP_PROXY=http://127.0.0.1:7890 \
HTTPS_PROXY=http://127.0.0.1:7890 \
NO_PROXY=localhost,127.0.0.1 \
pi-wb
```

В Windows PowerShell:

```powershell
$env:HTTP_PROXY = "http://127.0.0.1:7890"
$env:HTTPS_PROXY = "http://127.0.0.1:7890"
$env:NO_PROXY = "localhost,127.0.0.1"
pi-wb
```

## Примечания

- **Общее с pi**: Pi WB Desktop использует `~/.pi/agent` от pi (или `PI_CODING_AGENT_DIR`), поэтому сессии, модели, настройки и входы в обоих одинаковы. Чтобы делить сессии, запускайте Pi WB Desktop там же, где pi: на той же машине, в том же контейнере или WSL.
- **Доступ к файлам**: файловый браузер показывает только папки проектов, известные Pi WB Desktop, а не весь диск.
- **Git worktree**: см. [Worktrees in Pi WB Desktop](./worktrees.md).
- **Веб-карточки расширений**: расширение pi может показывать свои вызовы инструментов и команды карточками в чате или в боковой вкладке, а в pi CLI остаётся прежний TUI. Установите два примера и откройте новую сессию — она подскажет, что попробовать:

  ```bash
  pi install npm:@agegr/pi-ask-user
  pi install npm:@agegr/pi-tic-tac-toe
  ```

  `/ask-user-demo` — агент задаёт вам вопросы с вариантами ответа в карточке; `/tic-tac-toe` — доска, на которой вы играете против агента. Как написать свою: [Integration Hooks](./integrations.md#web-cards-for-extension-tools-and-commands).
- **Плагины pi**: плагины, написанные для pi CLI, работают без изменений. Как их установить, где они отображаются и чем отличаются от терминала: [Using pi Plugins in Pi WB Desktop](./extensions.md).
- **Точки интеграции**: приложения, встраивающие Pi WB Desktop, могут заменить контекстное меню строки сессии, а серверные расширения pi — не дать сессии завершиться по простою; см. [Integration Hooks](./integrations.md).

## Разработка

```bash
git clone --branch main https://github.com/littlecabbage/pi-wb-desktop.git
cd pi-wb-desktop
npm ci
npm run dev
```

Сервер разработки доступен по адресу [http://127.0.0.1:30141](http://127.0.0.1:30141). Основные проверки запускаются командами:

```bash
npm test
node_modules/.bin/tsc --noEmit
npm run lint
```

Не запускайте `next build` или `npm run build` во время обычной разработки. Эти команды записывают данные в `.next/` и могут помешать работе сервера разработки; выполняйте сборку только при подготовке релиза.

Прежде чем браться за новую функцию, прочитайте [Contributing](../CONTRIBUTING.md): там описано, какие изменения входят в рамки проекта, и что проверить перед pull request.

Руководства для участников: [Internationalization](./i18n.md) и [Release process](./release.md).

## Структура репозитория

```text
app/             UI Next.js и маршруты API
components/      Компоненты интерфейса React
hooks/           Состояние клиента и обработчики взаимодействий
lib/             Логика сессий, агента, моделей, файлов, Git и безопасности
public/          Статические ресурсы и файлы PWA
bin/             Точка входа npm CLI и разбор параметров запуска
desktop/         Отдельное окно macOS (Tauri)
packaging/       Строка меню macOS и трей Windows
docs/            Тематические руководства для пользователей и участников
site/            Статический сайт (публикация вручную)
```

Заметки для разработки и тематические заметки в `docs/agents/` приведены в [AGENTS.md](../AGENTS.md).

## Лицензия

[MIT](../LICENSE)
