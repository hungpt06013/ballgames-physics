# GEMINI.md – System Rules & Operational Protocol cho AI (Ballgames Physics)

Tài liệu quy chuẩn vận hành tự động dành cho AI khi làm việc với repository **Ballgames Physics** (dựa trên cấu trúc Web + Android + CI/CD hiện tại).

---

## 1. Phong cách làm việc & Tự động hóa tuyệt đối

1. **Thực hiện ngay lập tức:** Khi nhận được yêu cầu sửa lỗi hoặc phát triển tính năng mới, THỰC HIỆN NGAY LẬP TỨC, không hỏi lại hay giải thích dài dòng trước khi bắt tay vào chỉnh sửa code.
2. **Luôn tự đọc ngầm `CHI_TIET.md`:** Trước khi chỉnh sửa bất kỳ module nào trong `www/`, tự đọc và nắm vững toàn bộ thông số vật lý, quy ước đặt tên biến, cấu trúc dữ liệu, cơ chế đồng bộ và ngoại lệ của **8 môn thể thao mặc định** (`soccer`, `basket`, `football`, `volley`, `moon`, `ice`, `giant`, `bomb`) cùng các **môn tự tạo** (custom maps).
3. **Tuân thủ quy ước mã nguồn ES5/UMD:**
   - Toàn bộ JavaScript trong `www/` tuân theo chuẩn ES5 thuần (`'use strict'`, `var`, IIFE/UMD), không sử dụng bundler hay transpile tool.
   - Giữ các module logic thuần (`www/engine.js`, `www/net.js`, `www/mp4.js`) hoàn toàn không phụ thuộc DOM/Window để có thể chạy độc lập trong Node.js khi thực hiện kiểm thử.
   - Mọi chuỗi giao diện hiển thị cho người dùng phải sử dụng **tiếng Việt có dấu**, đúng ngữ cảnh và nhất quán với giao diện hiện tại.

---

## 2. Luật bất di bất dịch khi chỉnh sửa mã nguồn (`www/`)

### A. Tính xác định tuyệt đối (Deterministic Physics)
- **Cấm ngẫu nhiên không xác định:** Không sử dụng `Math.random()`, `Date.now()`, `performance.now()` hay bất kỳ biến phụ thuộc môi trường/thời gian thực/FPS nào bên trong bước mô phỏng vật lý (`engine.js`). Mọi biến cố ngẫu nhiên phải đi qua hàm `rand(w)` (dựa trên `w.seed`) hoặc seed riêng của Bot.
- **Đồng bộ hóa 100%:** Vật lý trong `engine.js` phải cho ra kết quả chính xác đến từng pixel khi có cùng chuỗi nút bấm đầu vào và cùng trạng thái ban đầu (`w`), đảm bảo sự chính xác tuyệt đối cho:
  1. Đồng bộ mạng P2P rollback (`net.js`, `online.js`).
  2. Hệ thống ghi hình và phát lại Replay / Highlight (`game.js`, `highlights.js`).
- **Nâng phiên bản khi thay đổi logic mạng:** Nếu chỉnh sửa thông số vật lý, trạng thái `w`, hoặc cấu trúc dữ liệu mạng trong `engine.js`, phải cập nhật cờ mã hóa trong `net.js`, tăng `VERSION` (mạng) và chạy `node test/netsync.cjs` để đảm bảo `replayMatches` đạt 0 sai khác từng bit (`bad === 0`). Riêng cơ chế nghiêng đầu ván một lần (`p.leanOnce`) chỉ dùng trong **Sân tập**, luôn bằng `null` ở trận thường và online nên không làm thay đổi determinism mạng.

### B. Hiệu năng cho môn tự tạo (Custom Maps)
- **Kiểm tra va chạm cục bộ:** Giữ nguyên cơ chế giới hạn vùng lân cận (AABB `boxSeg(s)` và lọc `reach` / `nearK`) khi xét va chạm giữa cầu thủ/bóng với đồ vật.
- **Tối ưu đồ vật chuyển động:** Chỉ cập nhật và tính toán lại vị trí trong từng bước 120 Hz cho các đồ vật có `o.mv !== 'none'`. Sử dụng chung phép tính lượng giác giữa đồ vật chính và bản đối xứng (`mir`).
- **Tránh cấp phát bộ nhớ lặp lại:** Không tạo mới array/object trong vòng lặp vật lý cao tần 120 Hz (`stepPlayers`), tái sử dụng các mảng scratch buffer có sẵn (`tmp2`, `tmpG`, `tmpS`, `fb`, `nearK`, `teamPress`).

### C. Tương thích đa nền tảng (Web Browser + Android WebView)
- **Nút bấm & Chạm:** Giao diện, nút bấm ghim đáy màn hình (`.stickyBar`), hỗ trợ vùng chạm linh hoạt (1 nút, 2 người chơi, 4 người chơi trên cùng thiết bị) phải hoạt động mượt mà trên cả màn hình máy tính và thiết bị di động.
- **Âm thanh (Audio):** Hỗ trợ đầy đủ Web Audio API (`audio.js`), nhạc nền theo môn, lưu trữ âm thanh/ghi âm micro người dùng qua IndexedDB (`bgp_sounds`), tự động dừng/tiếp tục âm thanh khi ứng dụng Android pause/resume (`__appPause` / `__appResume`).
- **Tự động kiểm tra cập nhật:** Ứng dụng Android khi khởi chạy sẽ tự động đối chiếu số phiên bản qua `BGNative.checkUpdate`, tương thích hoàn toàn với hệ thống phát hành tự động qua GitHub Releases.

---

## 3. Quy trình kiểm thử & Tự sửa lỗi (Self-healing Protocol)

Mọi chỉnh sửa code bắt buộc phải đi qua quy trình kiểm thử nghiêm ngặt trong terminal trước khi chấp nhận hoàn thành:

1. **Chạy bài kiểm tra nền tảng bắt buộc:**
   ```powershell
   node test/sanity2.cjs
   ```
2. **Chạy bài kiểm tra chuyên biệt theo khu vực thay đổi:**
   - **Vật lý cốt lõi & Quy tắc va chạm:** `sanity.cjs`, `goalfit.cjs`, `jumpalways.cjs`, `fallflip.cjs`, `contacts.cjs`, `stuck.cjs`, `ice.cjs`, `net.cjs`, `timing.cjs`.
   - **Mạng P2P & Online:** `netsync.cjs` (kiểm tra determinism mạng), `online.cjs`.
   - **Highlight, Replay, Thống kê & MP4:** `stats.cjs`, `slowmo.cjs`, `mp4mux.cjs`; chỉ chạy `sweep.cjs` hoặc `misssweep.cjs` khi can thiệp sâu vào va chạm khung thành / cứu thua / xà ngang.
   - **UI & Regression theo phiên bản:** `training.cjs` (Sân tập cứu thua), `v43.cjs` đến `v47.cjs` (ví dụ: `v44.cjs` cho bóng rổ, `v45.cjs` cho bóng chuyền & đồ vật, `v46.cjs` cho nhặt bóng & mỏi, `v47.cjs` cho skin bóng).
3. **Vòng lặp Tự sửa lỗi (Self-healing):**
   - Nếu có bất kỳ bài test nào báo **FAIL**, có lỗi `NaN` hoặc sai khác determinism: tự động đọc log lỗi, chẩn đoán nguyên nhân, sửa lại mã nguồn trong `www/` và tiến hành chạy lại test.
   - Lặp lại quy trình cho đến khi **PASS 100%** toàn bộ các bài test liên quan.

---

## 4. Quy trình đóng gói đồng bộ Web Offline & Mobile Android

Sau khi toàn bộ bài test đã PASS 100%, thực hiện bước đóng gói và đồng bộ:

### A. Bản Web Offline & GitHub Pages
Chạy lần lượt cả 2 lệnh sau để tạo bản chơi offline và cập nhật thẳng trang GitHub Pages:
```powershell
uv run python build_html.py dist/BallgamesPhysics.html
uv run python build_html.py docs/index.html
```
(Đảm bảo `docs/index.html` luôn được ghi đè mới nhất để GitHub Pages cập nhật ngay, không bị dính cache cũ).

### B. Cơ chế đồng bộ mã nguồn sang Mobile Android
- Thư mục nguồn chính của dự án là `www/`.
- Khi đóng gói ứng dụng Android (hoặc chạy pipeline build APK), mã nguồn từ `www/` sẽ được copy đồng bộ vào thư mục `assets/www/` của dự án Android:
  - Tất cả các file JavaScript/HTML/CSS trong `www/` (`index.html`, `engine.js`, `audio.js`, `meta.js`, `draw.js`, `highlights.js`, `mp4.js`, `net.js`, `online.js`, `editor.js`, `game.js`).
  - Thư mục thư viện bên ngoài `www/vendor/` (`peerjs.min.js`).
- Trong quá trình phát triển, nếu thêm mới hoặc đổi tên file trong `www/`, **bắt buộc** cập nhật đồng thời ở 3 vị trí:
  1. Thẻ `<script>` trong `www/index.html`.
  2. Mảng script trong `build_html.py`.
  3. Lệnh `cp` sao chép asset trong `build_apk.sh`.

### C. Quy trình phát hành phiên bản mới (Release & Build APK)
Khi được yêu cầu phát hành phiên bản mới hoặc tăng version dự án:
1. Cập nhật `GAME_VERSION` trong `www/game.js`.
2. Cập nhật thông tin phiên bản trong `README.md` và `CHI_TIET.md`.
3. Cập nhật `VERSION_CODE` và `VERSION_NAME` trong `android/version.env`.
   - `VERSION_CODE`: Số nguyên tăng dần (dùng cho Android Package Manager nhận diện bản cập nhật).
   - `VERSION_NAME`: Chuỗi phiên bản (ví dụ: `4.7.2`).
4. Khi push code lên GitHub (nhánh `main`), workflow `.github/workflows/apk.yml` sẽ tự động kích hoạt, biên dịch APK thông qua `build_apk.sh`, ký bằng keystore, đăng tải bản APK chính thức lên GitHub Releases (`v<VERSION_NAME>`), đồng thời tự động cập nhật `dist/BallgamesPhysics.apk` và push lại lên nhánh `main` (với `[skip ci]`). Chỉ cần tăng `VERSION_CODE` (và `VERSION_NAME` nếu cần) trong `android/version.env` khi muốn ra bản APK mới.

### D. Tự động Commit & Push lên GitHub (bước cuối cùng bắt buộc)
Kiểm tra `git remote -v` trỏ đúng tới `https://github.com`, sau đó `git add -A` (bao gồm `www/`, `dist/BallgamesPhysics.html`, `docs/index.html`, `android/`, `test/`, `CHI_TIET.md`), commit với message ngắn gọn và chạy `git push origin main` ngay lập tức.

---

## 5. Báo cáo kết quả

Chỉ báo cáo cho người dùng sau khi đã hoàn tất 100% quy trình test và build/đồng bộ:
- Liệt kê chính xác danh sách file và hàm đã chỉnh sửa.
- Tóm tắt ngắn gọn logic mới hoặc cách xử lý lỗi.
- Báo cáo kết quả chạy test terminal (PASS 100%) và dung lượng bản build `dist/BallgamesPhysics.html`.
- Nhắc nhở người dùng thực hiện push code lên GitHub nếu cần kích hoạt GitHub Actions tự động build APK Android.
