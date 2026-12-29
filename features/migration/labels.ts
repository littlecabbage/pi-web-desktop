import type { Locale } from "@/lib/i18n/types";

interface Labels {
  heading: string;
  description: string;
  download: string;
  upload: string;
  confirm: string;
  exportError: string;
  importError: string;
  success: string;
  unchanged: string;
}

export const migrationLabels: Record<Locale, Labels> = {
  en: {
    heading: "Transfer browser data",
    description: "Export at the old address and import at the new one. Keep the file private: it contains plain-text drafts, machines, Home state and the title model, not login credentials.",
    download: "Export JSON", upload: "Import JSON",
    confirm: "Only import trusted files. Existing data will be kept. After reload the app will check imported machine addresses. Continue?",
    exportError: "Export failed. Check browser storage and data size.",
    importError: "Import incomplete. Check JSON format, size (4 MiB max) and storage space, then select the file again.",
    success: "Items imported: {count}. Reload the page to apply.", unchanged: "Nothing new to import.",
  },
  "zh-CN": {
    heading: "迁移浏览器数据",
    description: "在原地址导出，在新地址导入。文件含明文草稿、机器列表、首页状态和标题模型，不含登录凭据。请妥善保管。",
    download: "导出 JSON", upload: "导入 JSON",
    confirm: "仅导入可信文件。已有数据不会被覆盖。重新加载后，应用会检查导入的机器地址。继续吗？",
    exportError: "无法导出，请检查浏览器存储和数据大小。",
    importError: "导入未完成。请检查 JSON 格式、大小（最多 4 MiB）和存储空间，再重新选择文件。",
    success: "已导入 {count} 项，请重新加载页面。", unchanged: "没有可新增的数据。",
  },
  "zh-TW": {
    heading: "移轉瀏覽器資料",
    description: "在原網址匯出，在新網址匯入。檔案含純文字草稿、機器清單、首頁狀態和標題模型，不含登入憑證。請妥善保管。",
    download: "匯出 JSON", upload: "匯入 JSON",
    confirm: "請只匯入可信的檔案。現有資料不會被覆寫。重新載入後，應用程式會檢查匯入的機器位址。是否繼續？",
    exportError: "無法匯出，請檢查瀏覽器儲存空間與資料大小。",
    importError: "匯入未完成。請檢查 JSON 格式、大小（最多 4 MiB）和儲存空間，再重新選取檔案。",
    success: "已匯入 {count} 項，請重新載入頁面。", unchanged: "沒有可新增的資料。",
  },
  ko: {
    heading: "브라우저 데이터 이전",
    description: "기존 주소에서 내보내고 새 주소에서 가져오세요. 파일에는 평문 초안, 머신 목록, 홈 상태, 제목 모델이 포함됩니다. 로그인 정보는 포함되지 않습니다. 파일을 안전하게 보관하세요.",
    download: "JSON 내보내기", upload: "JSON 가져오기",
    confirm: "신뢰할 수 있는 파일만 가져오세요. 기존 데이터는 유지됩니다. 새로고침하면 앱이 가져온 머신 주소를 확인합니다. 계속할까요?",
    exportError: "내보내지 못했습니다. 브라우저 저장 공간과 데이터 크기를 확인하세요.",
    importError: "가져오기를 완료하지 못했습니다. JSON 형식, 크기(최대 4 MiB), 저장 공간을 확인하고 파일을 다시 선택하세요.",
    success: "{count}개 항목을 가져왔습니다. 페이지를 새로고침하세요.", unchanged: "새로 가져올 데이터가 없습니다.",
  },
  ru: {
    heading: "Перенос данных браузера",
    description: "Экспортируйте данные по старому адресу и импортируйте по новому. Храните файл в безопасности: он содержит незашифрованные черновики, список машин, состояние главной страницы и модель заголовков, но не данные для входа.",
    download: "Экспорт JSON", upload: "Импорт JSON",
    confirm: "Импортируйте только доверенные файлы. Имеющиеся данные сохранятся. После перезагрузки приложение проверит адреса добавленных машин. Продолжить?",
    exportError: "Ошибка экспорта. Проверьте хранилище браузера и размер данных.",
    importError: "Импорт не завершён. Проверьте формат JSON, размер (до 4 МиБ) и свободное место, затем выберите файл снова.",
    success: "Импортировано: {count}. Обновите страницу.", unchanged: "Нет новых данных для импорта.",
  },
  ar: {
    heading: "نقل بيانات المتصفح",
    description: "صدّر البيانات من العنوان القديم واستوردها في العنوان الجديد. احفظ الملف بأمان، فهو يحتوي على مسودات غير مشفّرة وقائمة الأجهزة وحالة الصفحة الرئيسية ونموذج العناوين، ولا يشمل بيانات تسجيل الدخول.",
    download: "تصدير JSON", upload: "استيراد JSON",
    confirm: "استورد ملفات موثوقة فقط. ستبقى البيانات الحالية كما هي. بعد إعادة التحميل سيتحقق التطبيق من عناوين الأجهزة المستوردة. هل تريد المتابعة؟",
    exportError: "تعذّر التصدير. تحقّق من مساحة تخزين المتصفح وحجم البيانات.",
    importError: "لم يكتمل الاستيراد. تحقّق من تنسيق JSON والحجم (بحد أقصى 4 MiB) والمساحة المتاحة، ثم اختر الملف مجددًا.",
    success: "عدد العناصر المستوردة: {count}. أعد تحميل الصفحة.", unchanged: "لا توجد بيانات جديدة لاستيرادها.",
  },
};
