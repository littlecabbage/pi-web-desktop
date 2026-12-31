import type { Locale } from "@/lib/i18n/types";

interface HomeCopy {
  title: string;
  prompt: string;
  recentProjects: string;
  pinnedProjects: string;
  search: string;
  openProject: string;
  allProjects: string;
  pinFailed: string;
  back: string;
  newSession: string;
  loadError: string;
  folderError: string;
}

export const homeCopy: Record<Locale, HomeCopy> = {
  en: {
    title: "Home",
    prompt: "What would you like to build today?",
    recentProjects: "Recent projects",
    pinnedProjects: "Pinned projects",
    search: "Search all sessions",
    openProject: "Open project",
    allProjects: "All projects",
    pinFailed: "Unable to save the project pin",
    back: "Back to workspace",
    newSession: "New session",
    loadError: "Unable to load recent sessions",
    folderError: "Unable to open the project folder",
  },
  "zh-CN": {
    title: "首页",
    prompt: "今天想构建什么？",
    recentProjects: "最近项目",
    pinnedProjects: "置顶项目",
    search: "搜索所有会话",
    openProject: "打开项目",
    allProjects: "全部项目",
    pinFailed: "无法保存项目置顶状态",
    back: "继续上次会话",
    newSession: "新会话",
    loadError: "无法加载最近的会话",
    folderError: "无法打开项目文件夹",
  },
  "zh-TW": {
    title: "首頁",
    prompt: "今天想建構什麼？",
    recentProjects: "最近專案",
    pinnedProjects: "置頂專案",
    search: "搜尋所有對話",
    openProject: "開啟專案",
    allProjects: "全部專案",
    pinFailed: "無法儲存專案置頂狀態",
    back: "返回工作區",
    newSession: "新對話",
    loadError: "無法載入最近的對話",
    folderError: "無法開啟專案資料夾",
  },
  ko: {
    title: "홈",
    prompt: "오늘은 무엇을 만들어 볼까요?",
    recentProjects: "최근 프로젝트",
    pinnedProjects: "고정된 프로젝트",
    search: "모든 세션 검색",
    openProject: "프로젝트 열기",
    allProjects: "전체 프로젝트",
    pinFailed: "프로젝트 고정 상태를 저장할 수 없습니다",
    back: "작업 공간으로 돌아가기",
    newSession: "새 세션",
    loadError: "최근 세션을 불러올 수 없습니다",
    folderError: "프로젝트 폴더를 열 수 없습니다",
  },
  ru: {
    title: "Главная",
    prompt: "Что создадим сегодня?",
    recentProjects: "Недавние проекты",
    pinnedProjects: "Закреплённые проекты",
    search: "Поиск по всем сеансам",
    openProject: "Открыть проект",
    allProjects: "Все проекты",
    pinFailed: "Не удалось сохранить закрепление проекта",
    back: "Вернуться в рабочую область",
    newSession: "Новый сеанс",
    loadError: "Не удалось загрузить недавние сеансы",
    folderError: "Не удалось открыть папку проекта",
  },
  ar: {
    title: "الرئيسية",
    prompt: "ماذا تريد أن تبني اليوم؟",
    recentProjects: "المشاريع الأخيرة",
    pinnedProjects: "المشاريع المثبّتة",
    search: "البحث في كل الجلسات",
    openProject: "فتح مشروع",
    allProjects: "كل المشاريع",
    pinFailed: "تعذّر حفظ تثبيت المشروع",
    back: "العودة إلى مساحة العمل",
    newSession: "جلسة جديدة",
    loadError: "تعذّر تحميل الجلسات الأخيرة",
    folderError: "تعذّر فتح مجلد المشروع",
  },
};
