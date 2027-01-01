import type { Locale } from "@pi-web-desktop/i18n/types";

export const titleModelLabels = {
  "en": {
    model: "Session title model",
    help: "How session titles are generated",
    scope: "Only used for “Generate title”. Your chat model stays the same.",
    info: "When you click “Generate title”, Pi Web Desktop sends a chat excerpt to the selected model and renames the session using the short title it returns.",
    unavailable: "This model is unavailable. Choose another model.",
  },
  "zh-CN": {
    model: "会话标题模型",
    help: "如何生成会话标题",
    scope: "仅用于「生成标题」，不改变对话模型。",
    info: "点击「生成标题」后，系统会把对话摘录发给所选模型，再用它生成的标题重命名会话。",
    unavailable: "此模型不可用，请重新选择。",
  },
  "zh-TW": {
    model: "工作階段標題模型",
    help: "如何產生工作階段標題",
    scope: "僅用於「產生標題」，不會變更對話模型。",
    info: "點選「產生標題」後，系統會將對話摘錄傳給所選模型，再用它產生的標題重新命名工作階段。",
    unavailable: "此模型無法使用，請重新選擇。",
  },
  "ko": {
    model: "세션 제목 생성 모델",
    help: "세션 제목 생성 방식",
    scope: "‘제목 자동 생성’에만 사용되며 채팅 모델은 바뀌지 않습니다.",
    info: "‘제목 자동 생성’을 누르면 대화의 일부를 선택한 모델에 보내고, 모델이 생성한 짧은 제목으로 세션 이름을 변경합니다.",
    unavailable: "사용할 수 없는 모델입니다. 다른 모델을 선택하세요.",
  },
  "ru": {
    model: "Модель для заголовков",
    help: "Как создаются заголовки сеансов",
    scope: "Только для команды «Сгенерировать заголовок». Модель чата не меняется.",
    info: "Когда вы нажимаете «Сгенерировать заголовок», Pi Web Desktop отправляет фрагмент переписки выбранной модели и использует полученный заголовок как новое имя сеанса.",
    unavailable: "Эта модель недоступна. Выберите другую.",
  },
  "ar": {
    model: "نموذج إنشاء عنوان الجلسة",
    help: "كيفية إنشاء عناوين الجلسات",
    scope: "يُستخدم فقط عند اختيار «إنشاء عنوان». يظل نموذج المحادثة كما هو.",
    info: "عند النقر على «إنشاء عنوان»، يرسل النظام مقتطفًا من المحادثة إلى النموذج المحدد، ثم يعيد تسمية الجلسة بالعنوان الذي ينشئه النموذج.",
    unavailable: "هذا النموذج غير متاح. اختر نموذجًا آخر.",
  },
} satisfies Record<Locale, Record<string, string>>;
