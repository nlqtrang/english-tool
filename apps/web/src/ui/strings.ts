import { defineStrings } from "@english-tool/ui";

/** App-shell strings of the web app (navigation, layout, sign-in status, appearance settings, card source label). */
export const shellStrings = defineStrings({
  vi: {
    "brand": "English Tool",
    "skipToContent": "Bỏ qua tới nội dung",
    "nav.label": "Điều hướng",
    "nav.review": "Ôn tập",
    "nav.cards": "Thẻ",
    "nav.add": "Thêm",
    "nav.sets": "Bộ thẻ",
    "nav.settings": "Cài đặt",

    "appearance.title": "Ngôn ngữ và giao diện",
    "appearance.language": "Ngôn ngữ",
    "appearance.theme": "Giao diện",
    "language.vi": "Tiếng Việt",
    "language.en": "English",
    "theme.light": "Sáng",
    "theme.dark": "Tối",
    "theme.system": "Theo hệ thống",
    "saved": "Đã lưu",
    "source.manual": "Thêm thủ công",

    "auth.signingIn": "Đang đăng nhập…",
    "auth.checking": "Đang kiểm tra…",
    "auth.signInFailed": "Đăng nhập không thành công. Thử lại trong Cài đặt.",
  },
  en: {
    "brand": "English Tool",
    "skipToContent": "Skip to content",
    "nav.label": "Navigation",
    "nav.review": "Review",
    "nav.cards": "Cards",
    "nav.add": "Add",
    "nav.sets": "Sets",
    "nav.settings": "Settings",

    "appearance.title": "Language and theme",
    "appearance.language": "Language",
    "appearance.theme": "Theme",
    "language.vi": "Tiếng Việt",
    "language.en": "English",
    "theme.light": "Light",
    "theme.dark": "Dark",
    "theme.system": "System",
    "saved": "Saved",
    "source.manual": "Added manually",

    "auth.signingIn": "Signing in…",
    "auth.checking": "Checking…",
    "auth.signInFailed": "Sign-in did not succeed. Try again in Settings.",
  },
});

export type ShellKey = keyof typeof shellStrings.vi;
