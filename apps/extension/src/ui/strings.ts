import { defineStrings } from "@english-tool/ui";

/**
 * Strings of the in-page lookup UI (trigger icon, lookup popup, toasts). Labels shared with
 * the web app (field names, registers, Save/Close, pronunciation) come from `sharedStrings`.
 */
export const popupStrings = defineStrings({
  vi: {
    "trigger": "Tra từ (Alt+Shift+L)",
    "drag": "Kéo để di chuyển",
    "closeKey": "{label} (Esc)",
    "tooLong": "Đoạn chọn quá dài (tối đa {max} ký tự)",
    "loading": "Đang tra",
    "fallbackBadge": "Bản dịch cơ bản",
    "addKey": "Thêm Gemini key để có nghĩa đầy đủ",
    "save.addSentence": "Thêm câu này",
    "save.retry": "Lưu lại",
    "save.saved": "Đã lưu ✓",
    "save.added": "Đã thêm câu ✓",
    "save.already": "Đã có trong bộ thẻ",
    "save.failed": "Lưu thất bại",
    "mode.compact": "Thu gọn",
    "mode.full": "Xem đủ",
    "productive": "Muốn dùng được từ này",
    "productive.hint": "Thêm chiều Việt → Anh khi ôn",
    "error.offline": "Không tra được (mất mạng hoặc dịch vụ bận). Bạn vẫn có thể lưu — nghĩa sẽ được bổ sung sau.",
    "error.quota": "Gemini đã hết lượt miễn phí. Bạn vẫn có thể lưu — nghĩa sẽ được bổ sung sau.",
    "error.no-key": "Chưa có Gemini key.",
    "error.invalid-key": "Gemini key không hợp lệ.",
    "error.bad-response": "Kết quả tra cứu không đọc được. Thử lại sau.",
    "error.invalid-request": "Yêu cầu không hợp lệ.",
    "error.invalid-file": "File không hợp lệ.",
    "error.internal": "Có lỗi xảy ra. Thử lại sau.",
  },
  en: {
    "trigger": "Look up (Alt+Shift+L)",
    "drag": "Drag to move",
    "closeKey": "{label} (Esc)",
    "tooLong": "The selection is too long (at most {max} characters)",
    "loading": "Looking up",
    "fallbackBadge": "Basic translation",
    "addKey": "Add a Gemini key for full meanings",
    "save.addSentence": "Add this sentence",
    "save.retry": "Save again",
    "save.saved": "Saved ✓",
    "save.added": "Sentence added ✓",
    "save.already": "Already in your cards",
    "save.failed": "Could not save",
    "mode.compact": "Show less",
    "mode.full": "Show all",
    "productive": "I want to use this word",
    "productive.hint": "Also review it Vietnamese → English",
    "error.offline": "Could not look this up (offline or the service is busy). You can still save it; the meaning will be filled in later.",
    "error.quota": "Gemini's free quota is used up. You can still save it; the meaning will be filled in later.",
    "error.no-key": "No Gemini key yet.",
    "error.invalid-key": "The Gemini key is not valid.",
    "error.bad-response": "The lookup result could not be read. Try again later.",
    "error.invalid-request": "Invalid request.",
    "error.invalid-file": "Invalid file.",
    "error.internal": "Something went wrong. Try again later.",
  },
});

export type PopupKey = keyof typeof popupStrings.vi;
