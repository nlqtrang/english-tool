import { defineStrings } from "./i18n";

/**
 * Strings used by both the web app and the extension. App-only strings live next to the
 * feature that owns them (a `strings.ts` beside the page or component).
 */
export const sharedStrings = defineStrings({
  vi: {
    "rating.again": "Quên",
    "rating.hard": "Khó",
    "rating.good": "Nhớ",
    "rating.easy": "Dễ",

    "register.common": "Thông dụng",
    "register.formal": "Trang trọng",
    "register.academic": "Học thuật",
    "register.unclassified": "Chưa phân loại",

    "field.headword": "Từ",
    "field.partOfSpeech": "Từ loại",
    "field.ipa": "Phát âm",
    "field.register": "Văn phong",
    "field.meaningVi": "Nghĩa tiếng Việt",
    "field.contextMeaningVi": "Nghĩa trong câu",
    "field.definitionEn": "Định nghĩa tiếng Anh",
    "field.contextSentence": "Câu ngữ cảnh",
    "field.prepositions": "Giới từ đi kèm",
    "field.wordFamily": "Họ từ",
    "field.singleVerbs": "Động từ đơn tương đương",
    "field.senses": "Đồng nghĩa",
    "field.examples": "Ví dụ",

    "speak": "Nghe phát âm",

    "sync.signedOut": "Chưa đăng nhập",
    "sync.syncing": "Đang đồng bộ…",
    "sync.ok": "Đã đồng bộ · {time}",
    "sync.lastSynced": "Đồng bộ lần cuối: {time}",
    "sync.never": "Chưa đồng bộ lần nào.",
    "sync.reauth": "Cần đăng nhập lại",
    "sync.error": "Lỗi đồng bộ",
    "sync.offline": "Lỗi đồng bộ: không có kết nối mạng. Sẽ thử lại khi có mạng.",
    "sync.driveError": "Lỗi đồng bộ: Google Drive đang gặp sự cố. Thử lại sau.",
    "sync.badFile": "Lỗi đồng bộ: file trên Drive không đọc được",
    "sync.tooNewExtension": "Dữ liệu trên Drive được lưu bởi phiên bản mới hơn. Hãy cập nhật extension để tiếp tục đồng bộ.",
    "sync.tooNewWeb": "Dữ liệu trên Drive được lưu bởi phiên bản mới hơn. Hãy tải lại trang.",
    "backup.tooNewExtension": "File sao lưu được tạo bởi phiên bản mới hơn. Hãy cập nhật extension rồi thử lại.",
    "backup.tooNewWeb": "File sao lưu được tạo bởi phiên bản mới hơn. Hãy tải lại trang rồi thử lại.",
    "common.download": "Tải về",
    "common.privacy": "Quyền riêng tư",

    "action.save": "Lưu",
    "action.cancel": "Huỷ",
    "action.delete": "Xoá",
    "action.close": "Đóng",
    "action.retry": "Thử lại",

    "state.loading": "Đang tải…",
    "error.generic": "Đã có lỗi xảy ra. Thử lại sau.",
    "error.saveFailed": "Không lưu được. Thử lại sau.",
    "error.offline": "Không có kết nối mạng.",
  },
  en: {
    "rating.again": "Again",
    "rating.hard": "Hard",
    "rating.good": "Good",
    "rating.easy": "Easy",

    "register.common": "Common",
    "register.formal": "Formal",
    "register.academic": "Academic",
    "register.unclassified": "Unclassified",

    "field.headword": "Word",
    "field.partOfSpeech": "Part of speech",
    "field.ipa": "Pronunciation",
    "field.register": "Register",
    "field.meaningVi": "Vietnamese meaning",
    "field.contextMeaningVi": "Meaning in context",
    "field.definitionEn": "English definition",
    "field.contextSentence": "Context sentence",
    "field.prepositions": "Dependent prepositions",
    "field.wordFamily": "Word family",
    "field.singleVerbs": "Single-verb equivalents",
    "field.senses": "Synonyms",
    "field.examples": "Examples",

    "speak": "Play pronunciation",

    "sync.signedOut": "Not signed in",
    "sync.syncing": "Syncing…",
    "sync.ok": "Synced · {time}",
    "sync.lastSynced": "Last synced: {time}",
    "sync.never": "Never synced.",
    "sync.reauth": "Sign in again",
    "sync.error": "Sync error",
    "sync.offline": "Sync error: no network connection. Will retry when online.",
    "sync.driveError": "Sync error: Google Drive is having problems. Try again later.",
    "sync.badFile": "Sync error: the file on Drive could not be read",
    "sync.tooNewExtension": "Your Drive data was saved by a newer version. Update the extension to keep syncing.",
    "sync.tooNewWeb": "Your Drive data was saved by a newer version. Reload the page.",
    "backup.tooNewExtension": "This backup was made by a newer version. Update the extension and try again.",
    "backup.tooNewWeb": "This backup was made by a newer version. Reload the page and try again.",
    "common.download": "Download",
    "common.privacy": "Privacy",

    "action.save": "Save",
    "action.cancel": "Cancel",
    "action.delete": "Delete",
    "action.close": "Close",
    "action.retry": "Try again",

    "state.loading": "Loading…",
    "error.generic": "Something went wrong. Try again later.",
    "error.saveFailed": "Could not save. Try again later.",
    "error.offline": "No network connection.",
  },
});

export type SharedKey = keyof typeof sharedStrings.vi;
