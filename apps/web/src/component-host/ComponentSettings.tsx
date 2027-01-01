import { ConfigSwitch } from "@pi-web-desktop/ui/SettingsUi";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { useComponentSettings } from "./ComponentHost";

const labels = {
  en: { title: "Components", failed: "Unavailable", saveError: "Could not save changes" },
  "zh-CN": { title: "组件", failed: "不可用", saveError: "无法保存更改" },
  "zh-TW": { title: "元件", failed: "無法使用", saveError: "無法儲存變更" },
  ko: { title: "구성 요소", failed: "사용할 수 없음", saveError: "변경 사항을 저장할 수 없습니다" },
  ru: { title: "Компоненты", failed: "Недоступно", saveError: "Не удалось сохранить изменения" },
  ar: { title: "المكوّنات", failed: "غير متاح", saveError: "تعذّر حفظ التغييرات" },
};

export function ComponentSettings() {
  const { slots, setEnabled } = useComponentSettings();
  const text = labels[useI18n().locale];
  if (!slots.length) return null;
  return (
    <section className="settings-general-section">
      <h3 className="settings-general-heading">{text.title}</h3>
      <div className="settings-chat-options">
        {slots.map(({ id, state, saving, saveError }) => {
          const unavailable = state === "unavailable";
          const error = saveError ? text.saveError : unavailable || state === "failed" ? text.failed : null;
          const description = "component-error-" + id;
          return (
            <div key={id} className="settings-chat-option settings-chat-switch-option">
              <span>
                <bdi>{id}</bdi>
                {error && <span className="settings-general-error" id={description} role="status"> · {error}</span>}
              </span>
              <ConfigSwitch
                checked={state !== "disabled" && !unavailable}
                loading={saving}
                disabled={unavailable}
                label={id}
                describedBy={error ? description : undefined}
                onChange={enabled => void setEnabled(id, enabled)}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
