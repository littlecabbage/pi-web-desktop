// The page is static English; this script picks the language, points the main
// button at the zip for this computer, and shows the latest release's version.

const REPO = "littlecabbage/pi-web-desktop";
const LANG_KEY = "pi-web-site-lang";

const STRINGS = {
  en: {
    "download.macos": "Download for Mac",
    "download.windows": "Download for Windows",
    "mac.arm": "Apple silicon",
    "release.new": "What's new in {tag}",
    "lang.other": "中文",
    copied: "Copied",
  },
  zh: {
    "meta.title": "Pi Web Desktop：pi 编程智能体的本地桌面界面",
    "meta.desc": "在 Mac 独立窗口或浏览器中使用 pi 编程智能体。了解 Pi Web Desktop 的 Mac 版、Windows 托盘版和 CLI。",
    "shot.alt": "Pi Web Desktop 展示一个 pi 会话，包含工具调用、会话列表和项目文件",
    "lang.other": "English",
    "nav.releases": "正式版本",
    "nav.install": "安装",
    "release.new": "{tag} 更新内容",
    "hero.title": "pi 编程智能体的桌面界面",
    "hero.lede": "在 Mac 独立窗口或浏览器里继续终端会话、查看差异、切换模型。Pi Web Desktop 与 pi 共用本地配置和会话。",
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
    "f.settings.d": "登录 Provider、选择模型、安装插件和技能，都在浏览器里完成。",
    "f.extensions.t": "沿用你的 pi 扩展",
    "f.extensions.d": "为 pi CLI 写的扩展，在这里同样可用。",
    "f.devices.t": "手机上也能用",
    "f.devices.d": "CLI 服务只监听本机，通过 Tailscale Serve 和访问规则允许你的手机连接。",
    "install.title": "安装",
    "install.notice": 'Pi Web Desktop 0.26.0 尚未发布。正式发布后请到 <a href="https://github.com/littlecabbage/pi-web-desktop/releases">GitHub Releases</a> 核对并下载。',
    "mac.req": "Tauri 独立窗口 · macOS 13.5 或更高版本",
    "mac.arm": "Apple 芯片",
    "mac.which": "不确定是哪种？苹果菜单 → 关于本机：显示<b>芯片</b>的是 Apple 芯片，显示<b>处理器</b>的是 Intel。",
    "mac.s1": "解压后，将 <b>Pi Web Desktop.app</b> 拖到“应用程序”。",
    "mac.s2": "打开应用，无需另装菜单栏启动器。",
    "mac.menu": "想用浏览器？可改选过渡菜单栏版 <b>Pi WB Menu.app</b>。",
    "guide.mac": "Mac 版说明",
    "win.req": "托盘启动器 · Windows 10 或 11",
    "win.which": "不确定是哪种？设置 → 系统 → 系统信息：<b>系统类型</b>会写明 x64 或 ARM。",
    "win.s1": "把 zip 解压到一个长期保留的文件夹，不要放在 Program Files 下。",
    "win.s2": "运行 <b>Pi Web Desktop.exe</b> 打开浏览器。",
    "win.s3": "通过托盘图标重新打开页面或退出服务。",
    "win.bash": "pi 通过 Bash 执行命令：安装 <a href=\"https://git-scm.com/download/win\">Git for Windows</a>，或在 设置 → 常规 中改用 PowerShell。",
    "guide.win": "Windows 版说明",
    "npm.title": "CLI 和服务器",
    "npm.req": "Node.js 22.19 或更高",
    "npm.global": "或安装 <code>pi-wb</code> 命令：<code>npm install -g https://github.com/littlecabbage/pi-web-desktop/releases/latest/download/pi-wb-desktop.tgz</code>",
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
const zipLinks = [...document.querySelectorAll("[data-zip]")];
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
    // Chromium browsers say whether the CPU is Arm. Safari and Firefox do not,
    // so a Mac gets Apple silicon, which every Mac since 2020 has.
    const { architecture } = await uaData.getHighEntropyValues(["architecture"]);
    if (architecture === "arm") arch = "arm64";
    if (architecture === "x86") arch = "x64";
  } catch {
    // No userAgentData: fall back below.
  }
  arch ??= os === "macos" || /ARM64|aarch64/i.test(ua) ? "arm64" : "x64";
  return { os, arch };
}

function archLabel(os, arch) {
  if (os === "macos") return arch === "arm64" ? t("mac.arm") : "Intel";
  return arch === "arm64" ? "Arm64" : "x64";
}

function renderDownload() {
  const button = $("#primary-download");
  const firstLaunch = $("#first-launch");
  if (!platform || !releaseTag) return;
  const { os, arch } = platform;
  const other = arch === "arm64" ? "x64" : "arm64";
  button.textContent = t(`download.${os}`);
  const selected = $(`[data-zip="${os}-${arch}"]`);
  button.href = selected.href;
  const archSlot = $("#download-arch");
  archSlot.textContent = archLabel(os, arch);
  archSlot.hidden = false;
  const otherLink = document.createElement("a");
  otherLink.href = $(`[data-zip="${os}-${other}"]`).href;
  otherLink.textContent = archLabel(os, other);
  const otherSlot = $("#download-other");
  otherSlot.replaceChildren(otherLink);
  otherSlot.hidden = false;
  $("#download-meta").hidden = false;
  // Point out this computer's card and zip in the install section too.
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
    if (latest.draft || latest.prerelease || !latest.tag_name?.startsWith("v") || !Array.isArray(latest.assets)) return;
    const assets = new Set(latest.assets.map((asset) => asset.name));
    if (!assets.has("pi-wb-desktop.tgz") || !zipLinks.every((link) => assets.has(link.href.split("/").pop()))) return;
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
