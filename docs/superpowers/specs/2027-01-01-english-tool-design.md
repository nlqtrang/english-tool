# English Tool — Thiết kế (bản 1 & định hướng bản 2)

Ngày: 2027-01-01 · Repo: https://github.com/nlqtrang/english-tool

## 1. Mục đích

Một extension trình duyệt + một trang web ôn tập giúp học **từ vựng tiếng Anh từ chính những gì người dùng đọc, nghe, viết hằng ngày** trên web và PDF. Thay vì học danh sách có sẵn, người dùng bôi đen từ/cụm/câu gặp trong ngữ cảnh thật → xem nghĩa Việt, định nghĩa Anh, từ đồng nghĩa có **phân mức độ** (dùng được trong văn nói hay chỉ dùng trong writing/học thuật) → lưu thành flashcard → ôn bằng lặp lại ngắt quãng, kể cả trên điện thoại.

Người dùng chính: chủ repo. Chia sẻ cho **vài người quen**, hoàn toàn **miễn phí** cho cả người làm và người dùng.

## 2. Mục tiêu / Không phải mục tiêu / Phản mục tiêu

**Mục tiêu (bản 1)**
- Bôi đen từ, cụm, câu trên trang web **và PDF** → tra & lưu, có **phím tắt**.
- Mỗi mục có: nghĩa tiếng Việt, định nghĩa tiếng Anh, phiên âm + phát âm, từ loại, câu gốc + nguồn, nghĩa trong ngữ cảnh, đồng nghĩa nhóm theo nghĩa (mỗi đồng nghĩa có nghĩa Việt + định nghĩa Anh + nhãn mức độ), ví dụ thêm.
- Trang web ôn (chạy trên cả máy tính và điện thoại), đồng bộ qua **Google Drive của chính từng người dùng**.
- Mọi thao tác với thẻ đều có phím tắt.

**Không phải mục tiêu bản 1** (để bản 2): phụ đề YouTube (Listening), gạch chân từ đã học khi viết (Writing), đưa lên store.

**Phản mục tiêu** (làm thì coi như thất bại dù chạy được)
- Người dùng phải trả tiền, hoặc chủ tool phải trả tiền. (Một Cloudflare Worker gói free để giữ đăng nhập cho web là **được chấp nhận** — xem 5.6.)
- Dữ liệu người khác nằm trên Drive hay server của chủ tool.
- Lưu từ bị chậm/nhiều bước (phím tắt lưu không được hỏi thêm gì).
- Người dùng phải cài đặt phức tạp (ngoài đăng nhập Google và — tùy chọn — dán key Gemini).
- Mất dữ liệu.

## 3. Ràng buộc

- **Miễn phí toàn bộ.** Web host trên **GitHub Pages**. Extension phân phối bằng **zip trên GitHub Releases** + README hướng dẫn "Load unpacked" (không lên Chrome Web Store).
- Trình duyệt mục tiêu bản 1: **Chrome** (Edge nếu không tốn thêm công; Firefox để sau).
- Không có server riêng: extension và web gọi thẳng Google Drive API và Gemini API từ trình duyệt.
- Dữ liệu mỗi người nằm trong **Drive appDataFolder** của chính họ (quyền `drive.appdata`, thuộc nhóm không nhạy cảm). Extension và web dùng **chung một Google Cloud project** (appDataFolder gắn theo project).
- Extension có **ID cố định** (đặt `key` trong manifest) để OAuth chạy được với bản cài từ zip.
- OAuth consent screen: chế độ Testing (≤100 test user) là đủ để bắt đầu; nếu Testing làm phiên đăng nhập hết hạn sau 7 ngày thì chuyển sang Production (scope không nhạy cảm).

## 4. Các hướng đã cân nhắc

| Hướng | Đánh đổi | Kết quả |
|---|---|---|
| A. JS thuần, không build | Đơn giản nhưng rối khi nhiều màn hình, không có kiểu dữ liệu, khó đa trình duyệt | Loại |
| B. Chỉ extension (TS + WXT + Preact) | Cân bằng, nhưng không ôn được trên điện thoại | Loại |
| **C. Extension để bắt từ + web ôn riêng (GitHub Pages), cùng đồng bộ Drive** | Phải làm 2 sản phẩm và có Drive sync ngay bản 1; đổi lại ôn được trên điện thoại | **Chủ repo chọn** |

Nguồn dữ liệu tra từ:

| Hướng | Kết quả |
|---|---|
| **Gemini API (mỗi người tự dùng key free)** — một lần gọi trả về nghĩa Việt, định nghĩa Anh, đồng nghĩa, mức độ, câu đồng nghĩa | **Nguồn chính** (chủ repo đồng ý) |
| Google Translate endpoint không chính thức + từ điển free (vd. dictionaryapi.dev) | **Dự phòng** khi chưa có key hoặc hết quota |
| Google Cloud Translation chính thức | Loại — cần gắn thẻ thanh toán |
| Chrome built-in AI (Gemini Nano) | Loại — nhiều máy không chạy được |

Kho thẻ: **một kho chung + nhãn tự động + "bộ" do người dùng tạo** (chủ repo chọn cách 3). Đã loại: chỉ kho chung (không gom theo mục đích được), bộ kiểu Anki (làm chậm phím tắt lưu, một thẻ chỉ thuộc một bộ).

## 5. Những gì đã quyết

### 5.1 Tra từ (extension)
- **Cách kích hoạt tra từ là một tùy chọn trong Cài đặt:** (a) bôi đen là hiện nghĩa ngay, hoặc (b) bôi đen rồi phải nhấn phím tắt tra (khi đó chỉ hiện icon nhỏ cạnh vùng chọn; bấm icon cũng tra). Mode hiển thị (5.3) cũng nằm trong Cài đặt.
- **Phím tắt lưu** luôn lưu ngay (thông báo "Đã lưu ✓"), không chờ tra; nếu chưa có dữ liệu thì thẻ được tạo trước và tự điền nghĩa/đồng nghĩa ở nền (cùng cơ chế với khi hết quota/offline).
- Popup nằm trong Shadow DOM. Bôi đen trên PDF → extension mở PDF trong **trình xem PDF riêng (PDF.js)** thay cho trình xem mặc định của Chrome, rồi bôi đen như bình thường.
- Đơn vị lưu: **từ** (lưu theo từ gốc/lemma + dạng đã gặp, vd. `establish` / `establishes`), **cụm**, hoặc **câu**. Với cụm/câu, phần đồng nghĩa là **các cách nói khác** cùng ý, cũng có nhãn mức độ.
- **Nhãn mức độ** cho từ gốc và mọi đồng nghĩa: 🗣 Thông dụng (dùng được khi nói) · 📝 Trang trọng / ít gặp · 🎓 Học thuật (bài báo, Writing).
- **Nghĩa trong ngữ cảnh**: Gemini dựa vào câu gốc để chọn nghĩa đúng; đồng nghĩa nhóm theo từng nghĩa.
- **Nhận diện thẻ = từ gốc + nghĩa** (với cụm/câu: văn bản đã chuẩn hóa + nghĩa). Gặp lại:
  - **Cùng nghĩa, câu khác** → thêm câu (kèm nguồn, ngày) vào danh sách ngữ cảnh của thẻ cũ; khi ôn hiện câu gặp gần nhất.
  - **Khác nghĩa** → tạo thẻ mới, lịch ôn riêng.
  - Cache tra từ theo (từ gốc + câu ngữ cảnh), không chỉ theo từ gốc, để không dùng nhầm nghĩa.
- **Tra lại một mục đã có trong kho (cùng nghĩa) = coi như đã quên:** tự chấm "Quên" cho thẻ đó (chiều Anh→Việt). *Quyết định của Claude:* tối đa một lần/ngày/thẻ, và bỏ qua thẻ vừa lưu chưa ôn lần nào.
- Popup có 2 mode (xem 5.3). Mode chỉ quyết định phần nào **hiện**; dữ liệu luôn lưu đầy đủ. Mode ngắn gọn có nút "Xem đủ".
- Cache: mục đã tra thì không gọi Gemini lại. Khi chưa có key / hết quota: dùng dự phòng (nghĩa Việt + định nghĩa Anh + phiên âm), mức độ = "chưa phân loại", tự bổ sung sau khi có quota.
- Lưu bằng phím tắt → vào **bộ đang dùng** (nếu có chọn), không hỏi gì thêm.

### 5.2 Ví dụ dữ liệu một thẻ (`establish`)
- establish /ɪˈstæb.lɪʃ/ (verb) 📝 — dạng gặp: establishes
- 🇻🇳 thành lập, thiết lập; xác lập (sự thật)
- 🇬🇧 to start or create an organization, system or rule that is meant to last a long time
- Câu gốc: "The study establishes a clear link between sleep and memory." — nguồn URL + ngày
- Nghĩa trong ngữ cảnh: xác lập, chứng minh
- Đồng nghĩa "thành lập": 🗣 set up, 🗣 start, 📝 found, 🎓 institute
- Đồng nghĩa "chứng minh": 🗣 show, 🗣 prove, 📝 demonstrate, 🎓 ascertain
- Ví dụ thêm (có nhãn mức độ)

### 5.3 Mode hiển thị (có thể thêm mode mới về sau — thiết kế mode như cấu hình "mặt nào hiện trường nào")

| | Tra từ (popup) | Lật thẻ – chiều Anh→Việt | Lật thẻ – chiều Việt→Anh |
|---|---|---|---|
| **Mode 1 – Đầy đủ** | Toàn bộ dữ liệu | Trước: từ + từ loại + phiên âm 🔊. Sau: toàn bộ dữ liệu | Trước: nghĩa Việt **theo ngữ cảnh** + từ loại (tiếng Việt), không ví dụ. Sau: từ + từ loại + phiên âm 🔊 + toàn bộ dữ liệu |
| **Mode 2 – Ngắn gọn** | Chỉ nghĩa Việt (+ Lưu, Xem đủ) | Trước: như trên. Sau: nghĩa Việt (theo ngữ cảnh) + câu gốc | Trước: như trên. Sau: từ + từ loại + phiên âm 🔊 + câu gốc |

Mặt sau luôn có 4 nút chấm: Quên / Khó / Nhớ / Dễ.

### 5.4 Ôn tập (web)
- Lặp lại ngắt quãng. Mặc định mỗi thẻ chỉ ôn chiều **Anh→Việt**.
- Công tắc **"Muốn dùng được từ này"** trên từng thẻ (bật lúc lưu hoặc sau đó) → thêm chiều **Việt→Anh** với **lịch ôn riêng**. (Cơ sở: học theo chiều nào thì giỏi chiều đó — receptive vs productive.)
- Nút **đảo thẻ** cho cả phiên ôn (chỉ đảo vị trí từ và nghĩa, giữ mode).
- Chọn ôn: tất cả thẻ đến hạn, hoặc chỉ một bộ, hoặc lọc theo nhãn tự động.
- **Web làm được CRUD đầy đủ**, kể cả **thêm mục mới** (ô nhập từ/cụm/câu + câu ngữ cảnh tùy chọn → tra Gemini như extension), sửa thẻ (vd. sửa câu trả lời sai của Gemini), xóa thẻ, tạo/đổi tên/xóa bộ, thêm/bớt thẻ khỏi bộ, bật/tắt "Muốn dùng được". Extension cũng có các thao tác này. Vì hai nơi cùng sửa được, đồng bộ phải gộp theo từng thẻ và ghi dấu xóa (tombstone).

### 5.5 Kho thẻ & bộ
- Một kho chung. Nhãn tự động: nguồn (domain/PDF), mức độ, loại (từ/cụm/câu), ngày lưu.
- "Bộ" = nhãn do người dùng đặt; một thẻ thuộc nhiều bộ; lịch ôn vẫn một (mỗi chiều) cho mỗi thẻ.
- Có "bộ đang dùng" để phím tắt lưu thẳng vào.

### 5.6 Lưu trữ & đồng bộ
- Bản làm việc lưu trong trình duyệt (extension và web mỗi bên một bản) → nhanh, offline được.
- **Bản chính trên Google Drive appDataFolder** của người dùng; tự đẩy lên sau mỗi thay đổi, kéo về khi mở trên máy khác.
- **Xuất/nhập file `.json`** sao lưu thủ công.
- Đăng nhập: một nút "Đăng nhập với Google" ở cả extension và web.
- **Giữ đăng nhập trên web (kể cả điện thoại):** một **Cloudflare Worker (gói free)** làm việc đổi mã đăng nhập lấy refresh token (giữ client secret), để web không phải đăng nhập lại mỗi phiên. Chủ repo đã chọn phương án này. Extension dùng cơ chế đăng nhập của Chrome, không cần Worker.
- Cài đặt (mode hiển thị, cách kích hoạt tra từ, bộ đang dùng, key Gemini...) đồng bộ qua Drive. *Quyết định của Claude:* key Gemini cũng đồng bộ để chỉ phải nhập một lần (appDataFolder chỉ app này đọc được).
- Key Gemini: tùy chọn; có trang hướng dẫn 3 bước với nút mở thẳng trang lấy key.

### 5.7 Phím tắt
Mọi thao tác đều có phím tắt: lưu khi bôi đen, xem đủ/ngắn, lật thẻ, chấm 4 mức, đảo thẻ, bật/tắt "Muốn dùng được", đổi mode, chọn bộ đang dùng, v.v. Phím tắt toàn trình duyệt dùng `chrome.commands` (Chrome gợi ý tối đa 4; người dùng tự đổi ở `chrome://extensions/shortcuts`); phím tắt trong popup/trang ôn do app tự xử lý.

### 5.8 Phân phối
- Web: GitHub Pages, tự deploy khi push lên `main` (GitHub Actions).
- Worker giữ đăng nhập: Cloudflare Workers free, deploy từ cùng repo (`apps/auth-worker`).
- Extension: GitHub Actions build zip và gắn vào GitHub Release khi tạo tag; README có hướng dẫn cài từng bước (kèm ảnh) + hướng dẫn lấy key Gemini + lưu ý quyền riêng tư (gói free Gemini có thể dùng dữ liệu gửi lên để cải thiện model).

## 6. Công nghệ (quyết định của Claude, chủ repo có thể sửa)
- TypeScript, monorepo (pnpm workspaces): `packages/core` (kiểu dữ liệu thẻ, lịch ôn, sync Drive, client Gemini + dự phòng, logic mode), `apps/extension` (WXT), `apps/web` (Vite + Preact).
- Lịch ôn: FSRS (thư viện `ts-fsrs`), khớp sẵn 4 nút chấm.
- Phát âm: audio từ từ điển nếu có, không thì Web Speech API.
- Model Gemini: Flash-Lite (quota free cao nhất, đủ cho tra từ); yêu cầu trả về JSON theo schema.

## 7. Để lại cho người xây dựng
- Cấu trúc file trong Drive (một file hay nhiều file), cách gộp khi hai máy cùng sửa (đề xuất: theo từng thẻ, bản sửa sau thắng; xóa dùng tombstone; lịch sử ôn thì gộp lại).
- Cách chặn/chuyển PDF sang trình xem riêng (kể cả PDF trên máy — cần quyền truy cập file URL).
- Bộ phím tắt mặc định cụ thể.
- Prompt và JSON schema cho Gemini; xử lý lỗi/quota.
- Giao diện chi tiết của popup, trang ôn, trang cài đặt, quản lý bộ thẻ.

## 8. Bản 2 (định hướng)
- Phụ đề YouTube: bấm từ trong phụ đề → dừng video, popup, lưu kèm câu phụ đề + mốc thời gian.
- Writing: gạch chân nhẹ từ đã lưu khi người dùng dùng đúng trong ô soạn thảo.
- Mode 3: câu có chỗ trống (cloze).
- Hỗ trợ Edge/Firefox chính thức; cân nhắc lên store.
