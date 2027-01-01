import type { Locale } from "@pi-web-desktop/i18n/types";

export const personalizationLabels = {
  "en": {
    tab: "Personalization",
    follow: "Use current session model",
    loadError: "Could not load the model list.",
  },
  "zh-CN": {
    tab: "个性化功能",
    follow: "跟随当前会话",
    loadError: "无法加载模型列表。",
  },
  "zh-TW": {
    tab: "個人化功能",
    follow: "沿用目前工作階段的模型",
    loadError: "無法載入模型清單。",
  },
  "ko": {
    tab: "개인 설정",
    follow: "현재 세션 모델 사용",
    loadError: "모델 목록을 불러오지 못했습니다.",
  },
  "ru": {
    tab: "Персонализация",
    follow: "Модель текущего сеанса",
    loadError: "Не удалось загрузить список моделей.",
  },
  "ar": {
    tab: "التخصيص",
    follow: "استخدام نموذج الجلسة الحالية",
    loadError: "تعذّر تحميل قائمة النماذج.",
  },
} satisfies Record<Locale, Record<string, string>>;
