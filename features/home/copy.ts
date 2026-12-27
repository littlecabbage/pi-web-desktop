import type { Locale } from "@/lib/i18n/types";

interface HomeCopy {
  title: string;
  recentProjects: string;
  pinnedProjects: string;
  recentSessions: string;
  search: string;
  openProject: string;
  sessionCount: string;
  oneSession?: string;
  updated: string;
  sortLabel: string;
  pinFailed: string;
  back: string;
  newSession: string;
  loadError: string;
  folderError: string;
}

export const homeCopy: Record<Locale, HomeCopy> = {
  en: {
    title: "Home",
    recentProjects: "Recent projects",
    pinnedProjects: "Pinned projects",
    recentSessions: "Recent sessions",
    search: "Search all sessions",
    openProject: "Open project",
    sessionCount: "{count} sessions",
    updated: "Updated {time}",
    sortLabel: "Sorted by latest activity",
    pinFailed: "Unable to save the project pin",
    oneSession: "{count} session",
    back: "Back to workspace",
    newSession: "New session",
    loadError: "Unable to load recent sessions",
    folderError: "Unable to open the project folder",
  },
  "zh-CN": {
    title: "首页",
    recentProjects: "最近项目",
    pinnedProjects: "置顶项目",
    recentSessions: "最近会话",
    search: "搜索所有会话",
    openProject: "打开项目",
    sessionCount: "{count} 个会话",
    updated: "{time}更新",
    sortLabel: "按最近更新时间排序",
    pinFailed: "无法保存项目置顶状态",
    back: "返回工作区",
    newSession: "新会话",
    loadError: "无法加载最近的会话",
    folderError: "无法打开项目文件夹",
  },
  "zh-TW": {
    title: "首頁",
    recentProjects: "最近專案",
    pinnedProjects: "置頂專案",
    recentSessions: "最近對話",
    search: "搜尋所有對話",
    openProject: "開啟專案",
    sessionCount: "{count} 個對話",
    updated: "{time}更新",
    sortLabel: "依最近更新時間排序",
    pinFailed: "無法儲存專案置頂狀態",
    back: "返回工作區",
    newSession: "新對話",
    loadError: "無法載入最近的對話",
    folderError: "無法開啟專案資料夾",
  },
  ko: {
    title: "홈",
    recentProjects: "최근 프로젝트",
    pinnedProjects: "고정된 프로젝트",
    recentSessions: "최근 세션",
    search: "모든 세션 검색",
    openProject: "프로젝트 열기",
    sessionCount: "세션 {count}개",
    updated: "{time} 업데이트",
    sortLabel: "최근 업데이트순",
    pinFailed: "프로젝트 고정 상태를 저장할 수 없습니다",
    back: "작업 공간으로 돌아가기",
    newSession: "새 세션",
    loadError: "최근 세션을 불러올 수 없습니다",
    folderError: "프로젝트 폴더를 열 수 없습니다",
  },
  ru: {
    title: "Главная",
    recentProjects: "Недавние проекты",
    pinnedProjects: "Закреплённые проекты",
    recentSessions: "Недавние сеансы",
    search: "Поиск по всем сеансам",
    openProject: "Открыть проект",
    sessionCount: "Сеансы · {count}",
    updated: "Обновлено {time}",
    sortLabel: "По времени обновления",
    pinFailed: "Не удалось сохранить закрепление проекта",
    back: "Вернуться в рабочую область",
    newSession: "Новый сеанс",
    loadError: "Не удалось загрузить недавние сеансы",
    folderError: "Не удалось открыть папку проекта",
  },
  ar: {
    title: "الرئيسية",
    recentProjects: "المشاريع الأخيرة",
    pinnedProjects: "المشاريع المثبّتة",
    recentSessions: "الجلسات الأخيرة",
    search: "البحث في كل الجلسات",
    openProject: "فتح مشروع",
    sessionCount: "الجلسات · {count}",
    updated: "آخر تحديث {time}",
    sortLabel: "مرتّبة حسب آخر تحديث",
    pinFailed: "تعذّر حفظ تثبيت المشروع",
    back: "العودة إلى مساحة العمل",
    newSession: "جلسة جديدة",
    loadError: "تعذّر تحميل الجلسات الأخيرة",
    folderError: "تعذّر فتح مجلد المشروع",
  },
};
