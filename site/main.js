// The page is static English. Only promote installers after verifying the
// complete stable release; otherwise keep the installation guide available.

const REPO = "littlecabbage/pi-web-desktop";
const LANG_KEY = "pi-web-site-lang";

const STRINGS = {
  en: {
    "download.macos": "Download for Mac",
    "download.windows": "Download for Windows",
    "mac.arm": "Apple silicon · DMG",
    "release.new": "What's new in {tag}",
    "lang.other": "中文",
    copied: "Copied",
  },
  zh: {
    "meta.title": "Pi Web Desktop：pi 编程智能体的本地桌面界面",
    "meta.desc": "在 Apple 芯片 Mac 或 Windows 电脑的独立窗口中使用 pi 编程智能体，也可以通过 CLI 在浏览器中打开 Pi Web Desktop。",
    "shot.alt": "Pi Web Desktop 首页展示最近的项目和会话",
    "lang.other": "English",
    "nav.releases": "版本发布",
    "nav.install": "安装",
    "release.new": "{tag} 更新内容",
    "hero.title": "pi 编程智能体的桌面界面",
    "hero.lede": "在 Mac、Windows 的独立窗口或浏览器里继续终端会话、查看差异、切换模型。Pi Web Desktop 与 pi 共用本地配置和会话。",
    "hero.get": "选择安装方式",
    "hero.guide": "阅读指南",
    "hero.firstLaunch": "第一次打开时：",
    "download.macos": "下载 Mac 版",
    "download.windows": "下载 Windows 版",
    "f.sessions.t": "按项目整理的会话",
    "f.sessions.d": "查找、继续、分支和导出对话，并查看运行状态、上下文占用和花费。",
    "f.files.t": "文件与 Diff",
    "f.files.d": "浏览项目文件、查看 Git Diff，预览 Markdown、图片、PDF 等。",
    "f.worktrees.t": "Git worktree",
    "f.worktrees.d": "在侧边栏切换 checkout，同一仓库的会话归在一起。",
    "f.settings.t": "模型与插件",
    "f.settings.d": "无需离开工作区，即可登录模型提供商、选择模型、安装插件和技能。",
    "f.extensions.t": "沿用你的 pi 扩展",
    "f.extensions.d": "为 pi CLI 写的扩展，在这里同样可用。",
    "f.devices.t": "手机上也能用",
    "f.devices.d": "让 CLI 服务只监听本机，通过 Tailscale Serve 和访问规则允许你的手机连接。",
    "install.title": "安装",
    "install.notice": '请到 GitHub 查看<a href="https://github.com/littlecabbage/pi-web-desktop/releases/latest">最新正式版</a>的 macOS 磁盘映像、Windows 安装包和免安装包，以及 CLI 包。试用近期改动可选择 <a href="https://github.com/littlecabbage/pi-web-desktop/releases/tag/nightly">nightly 预览版</a>。',
    "mac.req": "Tauri 独立窗口 · 仅限 Apple 芯片 · macOS 13.5 或更高版本",
    "mac.arm": "Apple 芯片 · DMG",
    "mac.which": "在<b>苹果菜单 → 关于本机</b>中查看芯片。",
    "mac.s1": "打开 DMG，将 <b>Pi Web Desktop.app</b> 拖到“应用程序”。",
    "mac.s2": "应用使用临时签名，未经 Apple 公证。核对来源后，从“应用程序”中打开。",
    "guide.mac": "Mac 版说明",
    "win.portable": "免安装 ZIP · 请完整解压，需已安装 WebView2。",
    "win.req": "Tauri 独立窗口 · Windows 10 或 11",
    "win.which": "不确定是哪种？设置 → 系统 → 系统信息：<b>系统类型</b>会写明 x64 或 ARM。",
    "win.s1": "安装器未签名，可能触发 SmartScreen 提示。请核对来源，再运行对应架构的 Setup.exe。",
    "win.s2": "从“开始”菜单启动 Pi Web Desktop。安装后的应用（<b>Pi Web Desktop.exe</b>）会打开独立窗口。",
    "win.bash": "pi 通过 Bash 执行命令：安装 <a href=\"https://git-scm.com/download/win\">Git for Windows</a>，或在 设置 → 常规 中改用 PowerShell。",
    "guide.win": "Windows 版说明",
    "npm.title": "CLI 和服务器",
    "npm.req": "浏览器界面 · Node.js 22.19 或更高版本",
    "npm.global": "或安装 <code>pi-web-desktop</code> 命令：<code>npm install -g https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/pi-web-desktop.tgz</code>",
    "npm.local": "CLI 包 <code>@littlecabbage/pi-web-desktop</code> 默认监听 <code>127.0.0.1:30141</code>，可用 <code>PI_WEB_DESKTOP_PORT</code> 修改端口。网页没有内置登录验证，请限制在本机访问。",
    "npm.docker": 'npm 和 GHCR 由维护者按需手动发布，也可用 <a href="https://github.com/littlecabbage/pi-web-desktop/blob/main/docs/docker.md">Docker Compose 本地构建</a>。',
    "guide.readme": "中文 README",
    copy: "复制",
    copied: "已复制",
    "footer.pi": '源自 <a href="https://github.com/agegr/pi-web">Pi Web</a>、基于 <a href="https://github.com/earendil-works/pi">pi</a> 的独立项目。',
    "footer.releases": "版本发布",
    "footer.license": "MIT 许可证",
  },
};

const $ = (selector) => document.querySelector(selector);
const textNodes = [...document.querySelectorAll("[data-i18n], [data-i18n-html]")];
const shotImage = $(".shot img");
const installers = [...document.querySelectorAll("[data-installer]")];
const portable = [...document.querySelectorAll("[data-portable]")];
const descriptionMeta = $('meta[name="description"]');
const guideLinks = [...document.querySelectorAll("[data-href-zh]")];

// The English text is what the page was written with.
for (const node of textNodes) {
  node.dataset.en = node.hasAttribute("data-i18n-html") ? node.innerHTML : node.textContent;
}
for (const link of guideLinks) link.dataset.hrefEn = link.getAttribute("href");
const english = {
  "meta.title": document.title,
  "meta.desc": descriptionMeta.content,
  "shot.alt": shotImage.alt,
};

let lang = "en";
let platform = null; // { os: "macos" | "windows", arch: "arm64" | "x64" }
let releaseTag = null;

function t(key) {
  return STRINGS[lang][key] ?? STRINGS.en[key] ?? english[key] ?? key;
}

function preferredLanguage() {
  try {
    const stored = localStorage.getItem(LANG_KEY);
    if (stored === "en" || stored === "zh") return stored;
  } catch {
    // Storage can be unavailable (private windows, blocked cookies).
  }
  return (navigator.languages || [navigator.language]).some((tag) => /^zh\b/i.test(tag || "")) ? "zh" : "en";
}

function applyLanguage(next) {
  lang = next;
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  for (const node of textNodes) {
    const key = node.dataset.i18n ?? node.dataset.i18nHtml;
    const value = lang === "en" ? node.dataset.en : STRINGS.zh[key] ?? node.dataset.en;
    if (node.hasAttribute("data-i18n-html")) node.innerHTML = value;
    else node.textContent = value;
  }
  for (const link of guideLinks) link.href = lang === "zh" ? link.dataset.hrefZh : link.dataset.hrefEn;
  document.title = t("meta.title");
  descriptionMeta.content = t("meta.desc");
  shotImage.alt = t("shot.alt");
  const toggle = $("#lang-toggle");
  toggle.textContent = t("lang.other");
  toggle.hidden = false;
  renderDownload();
  renderRelease();
}

async function detectPlatform() {
  const ua = navigator.userAgent;
  const uaData = navigator.userAgentData;
  // Phones and tablets get the install list. iPadOS reports itself as a Mac.
  if (uaData?.mobile || /iPhone|iPad|iPod|Android/i.test(ua)) return null;
  if (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return null;
  const os = /Mac/.test(ua) ? "macos" : /Windows/.test(ua) ? "windows" : null;
  if (!os) return null;
  let arch = null;
  try {
    const hints = await uaData?.getHighEntropyValues?.(["architecture"]);
    if (hints?.architecture === "arm") arch = "arm64";
    if (hints?.architecture === "x86") arch = "x64";
  } catch {
    // Client hints may be unavailable.
  }
  if (!arch && /ARM64|aarch64/i.test(ua)) arch = "arm64";
  // Safari can report an Intel Mac even on Apple silicon. If we cannot
  // confirm a match, let the user check the chip on the install card.
  if (os === "macos" && arch !== "arm64") return null;
  return { os, arch: arch ?? "x64" };
}

function archLabel(os, arch) {
  if (os === "macos") return t("mac.arm");
  return arch === "arm64" ? "Arm64" : "x64";
}

function renderDownload() {
  const button = $("#primary-download");
  const firstLaunch = $("#first-launch");
  if (!platform || !releaseTag) return;
  const { os, arch } = platform;
  const selected = $(`[data-installer="${os}-${arch}"]`);
  if (!selected) return;
  button.textContent = t(`download.${os}`);
  button.href = selected.href;
  const archSlot = $("#download-arch");
  archSlot.textContent = archLabel(os, arch);
  archSlot.hidden = false;
  if (os === "windows") {
    const other = arch === "arm64" ? "x64" : "arm64";
    const otherLink = document.createElement("a");
    otherLink.href = $(`[data-installer="windows-${other}"]`).href;
    otherLink.textContent = archLabel(os, other);
    const otherSlot = $("#download-other");
    otherSlot.replaceChildren(otherLink);
    otherSlot.hidden = false;
  }
  $("#download-meta").hidden = false;
  // Point out this computer's card and installer in the install section too.
  platformCard().classList.add("current");
  selected.classList.add("match");
  if (!firstLaunch.hidden) showFirstLaunch();
}

function platformCard() {
  return platform.os === "macos" ? $("#install-mac") : $("#install-windows");
}

function showFirstLaunch() {
  $("#first-launch-steps").innerHTML = platformCard().querySelector(".steps").innerHTML;
  $("#first-launch").hidden = false;
}

function renderRelease() {
  if (!releaseTag) return;
  $("#release-notice").hidden = true;
  for (const group of document.querySelectorAll("[data-release-only]")) group.hidden = false;
  $("#release-text").textContent = t("release.new").replace("{tag}", releaseTag);
  $("#release-pill").hidden = false;
}

async function showLatestVersion() {
  try {
    const response = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!response.ok) return;
    const latest = await response.json();
    // Leave the install guide in place until the full public release exists.
    if (latest.draft || latest.prerelease || !/^v\d+\.\d+\.\d+$/.test(latest.tag_name)) return;
    if (!Array.isArray(latest.assets)) return;
    // Older releases contain just the tarball and installers. New ones add both ZIPs.
    const withPortable = latest.assets.length === installers.length + 1 + portable.length;
    const downloads = withPortable ? [...installers, ...portable] : installers;
    if (latest.assets.length !== downloads.length + 1) return;
    // A failed upload can leave a zero-byte placeholder with the right name.
    const assets = new Set(latest.assets.filter(({ state, size }) => state === "uploaded" && size > 0).map(({ name }) => name));
    if (!assets.has("pi-web-desktop.tgz") || !downloads.every((link) => assets.has(link.href.split("/").pop()))) return;
    $("#portable-downloads").hidden = !withPortable;
    releaseTag = latest.tag_name;
    renderRelease();
    renderDownload();
  } catch {
    // Offline or rate-limited: the page works without the version.
  }
}

$("#lang-toggle").addEventListener("click", () => {
  const next = lang === "en" ? "zh" : "en";
  try {
    localStorage.setItem(LANG_KEY, next);
  } catch {
    // Not remembered; the switch still applies to this visit.
  }
  applyLanguage(next);
});

$("#primary-download").addEventListener("click", () => {
  if (platform && releaseTag) showFirstLaunch();
});

for (const button of document.querySelectorAll("[data-copy]")) {
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.copy);
    } catch {
      return;
    }
    button.textContent = t("copied");
    setTimeout(() => {
      button.textContent = lang === "en" ? button.dataset.en : t("copy");
    }, 1500);
  });
}

// The header gets a line under it once the page scrolls.
const header = $(".top");
const syncHeader = () => header.classList.toggle("scrolled", scrollY > 8);
addEventListener("scroll", syncHeader, { passive: true });
syncHeader();

// The pixel scene at the top (site/scene/, built to scene.mjs): the Pi Web Desktop
// icon, which turns toward the pointer. It draws over its still; reduced
// motion, Save-Data and browsers without WebGL 2 keep the still.
async function mountScene() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || navigator.connection?.saveData) return;
  if (!document.createElement("canvas").getContext("webgl2")) return;
  const box = $("#scene");
  try {
    const { mount } = await import("./scene.mjs");
    mount(box);
    // Show it once it has drawn its first frames.
    setTimeout(() => box.querySelector("canvas")?.classList.add("ready"), 300);
  } catch {
    // The still stays.
  }
}

if (document.readyState === "complete") mountScene();
else addEventListener("load", mountScene, { once: true });

applyLanguage(preferredLanguage());
detectPlatform().then((found) => {
  platform = found;
  renderDownload();
});
showLatestVersion();
