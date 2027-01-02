# ⚽ Ballgames Physics – v5.0.1

Game thể thao ragdoll 2D vui nhộn: 2 đội × 2 cầu thủ, điều khiển bằng **1 nút duy nhất**. Hỗ trợ chơi đơn đấu Bot, chơi chung máy (2P / 4P / 2v2), chơi Online P2P, tự tạo môn và đồng bộ đa thiết bị.

---

## 📥 Tải về & Chơi ngay

| Nền tảng | Liên kết | Ghi chú |
|---|---|---|
| 📱 **Android** | [Tải BallgamesPhysics.apk](https://github.com/hungpt06013/ballgames-physics/releases/latest/download/BallgamesPhysics.apk) | Android 5.0+; cài đè lên bản cũ giữ nguyên dữ liệu |
| 🌐 **Web Online** | https://hungpt06013.github.io/ballgames-physics/ | Chơi trực tiếp trên trình duyệt máy tính & điện thoại |
| 💻 **HTML Offline** | [BallgamesPhysics.html](https://github.com/hungpt06013/ballgames-physics/raw/main/dist/BallgamesPhysics.html) | Tải về 1 file duy nhất, mở bằng Chrome để chơi offline |

| Menu chính | Sấm sét trên Mặt Trăng |
|---|---|
| ![Menu](docs/screens/menu.png) | ![Sét đánh trên Mặt Trăng](docs/screens/moon_lightning.png) |

---

## 🎮 Cách điều khiển

| Thao tác | Tác dụng |
|---|---|
| **👆 Bấm nhanh** | Nhảy + vung chân sút (ở 🏀 Bóng rổ là vung hai tay ném). Bấm sớm trên không sẽ nhớ tới khi chạm đất, không nhảy giữa không trung. |
| **✊ Giữ khi đang bay** | Xoay lộn người (móc xe đạp). Ở 🏀 Bóng rổ là giơ hai tay cao để chặn bóng. |
| **↗️ Mẹo di chuyển** | Bấm khi thân người đang nghiêng về phía trước để lao lên mạnh hơn. |
| **🦵 Giữ nút quá 5 giây** | Chân/tay mỏi sau giây thứ 1, tự hạ xuống ở giây thứ 5 cho tới khi thả ra bấm lại. |
| **🧍 Đứng yên quá 12 giây** | Riêng ⚽ Bóng đá thường: cầu thủ tự khuỵu gối trong 3 giây (thấp đi ~1/4); bấm 1 lần là đứng thẳng dậy ngay. |

| Chế độ | Cảm ứng (Touch) | Bàn phím |
|---|---|---|
| **🤖 Đấu Bot / 🌐 Online** | Chạm bất kỳ đâu trên màn hình | `A` / `W` / `Space` / `L` / `↑` / `Enter` |
| **👥 2 người** | Nửa trái / nửa phải màn hình | Đỏ: `A` `W` `Space` · Xanh: `L` `↑` `Enter` |
| **🙋 4 người / 🤝 2 vs 2** | 4 góc màn hình (P1 dưới trái, P2 trên trái, P3 dưới phải, P4 trên phải) | P1 `A` · P2 `G` · P3 `K` · P4 `↑` (`Esc`: tạm dừng) |

---

## 🏟️ 8 môn thể thao mặc định

| Môn | Đặc điểm chính |
|---|---|
| ⚽ **Bóng đá** | Khung thành cao 330 px, vạch vôi tính khi trọn quả bóng vào lưới; có cơ chế đứng yên 12s khuỵu gối |
| 🏀 **Bóng rổ** | Vung 2 tay ném/chặn, hốt bóng sát sàn; ném từ sân nhà **+2 điểm**; đưa bóng trên vành xuống là **Úp rổ**; lưới dây rung theo bóng |
| 🏈 **Bóng bầu dục** | Bóng bầu dục nảy lệch góc; sút/ném qua trên xà ngang (cao 175 px) giữa 2 cột dọc |
| 🏐 **Bóng chuyền bãi biển** | Giao bóng từ độ cao vừa tầm (`y = 380`); chạm đầu tiên bên sân nhà khi bóng vừa qua lưới bật lên nhanh **×1,2** |
| 🌙 **Bóng đá Mặt Trăng** | Trọng lực thấp (`850`), bóng bay bổng lâu, cầu thủ nhảy cao và lộn vòng dễ dàng |
| 🧊 **Sân băng** | Mặt sân siêu trơn (`mu = 0,12`), cầu thủ tiếp đất trượt dài theo quán tính |
| 🎈 **Bóng khổng lồ** | Bóng bãi biển cỡ đại (`R = 62 px`), khung thành cao 480 px cho phép bật nhảy cản phá bóng sát xà |
| 💣 **Bóng bom** | Đếm ngược mặc định 12 giây (tùy chỉnh 3–60 giây); bom nổ bên sân đội nào thì đội đó thua |

---

## 👥 Các chế độ chơi

| Chế độ | Mô tả |
|---|---|
| **🤖 Đấu Bot** | 3 mức **Dễ / Thường / Khó**. Chọn phe Trái hoặc Phải. Từ **v5.0.0**, Bot nhận biết va chạm người–người khi dự đoán quỹ đạo, thoát kẹt góc/tường, sút bổng qua đầu đối thủ khuỵu gối và thỉnh thoảng móc xe đạp. |
| **👥 2P · 🙋 4P · 🤝 2 vs 2** | Chạm từng ô người chơi để đổi giữa **Người** và **Bot (Dễ/Thường/Khó)**. Đặt cả 4 ô là Bot để xem tự đấu. |
| **🌐 Chơi Online P2P** | Tạo phòng lấy **mã 5 ký tự**, hỗ trợ 2P / 4P / 2v2 (chỗ trống tự bổ sung Bot). Kết nối WebRTC trực tiếp kèm rollback, không cần tài khoản. |
| **🏋 Sân tập cứu thua** | Luyện **Cứu thua trên vạch vôi** & phản công ghi bàn vào lưới đối phương. Hỗ trợ bật **📐 Graph lưới X/Y** (kéo thả trực tiếp bóng & 0–2 người bên kia), random vị trí/lực/góc theo khoảng, nghiêng đầu ván 1 lần, chọn đối thủ đứng yên/Bot/ngồi. |
| **🎓 Hướng dẫn** | 3 bước tương tác nhanh (nhảy → sút → xoay người), hoàn thành lần đầu nhận **+30 🪙**. |

- **Thể thức:** Nhập tự do **số điểm thắng (1–99)** hoặc **số phút (0,5–60)**; chọn nhiều môn sẽ tự đổi môn sau mỗi điểm; đầu ván mọi môn luôn **đối xứng gương** hai bên.
- **Hết giờ mà hòa:** Mỗi người chơi bỏ phiếu chọn **🤝 Hòa** hoặc **⭐ Bàn thắng vàng** (chơi tiếp tới khi có đội ghi bàn; Online vào thẳng bàn vàng).

---

## ✨ Vật phẩm, Biến thể & Thời tiết

Mỗi danh sách cho phép bật/tắt và tích chọn từng mục. Có tùy chọn **😐 Bình thường**: bỏ tích thì biến thể xuất hiện ở **mọi ván**, vật phẩm rơi liên tục, thời tiết nối tiếp không nghỉ.

| Nhóm | Danh sách |
|---|---|
| **🎁 Vật phẩm** | 🔥 Siêu sút · 🛡️ Khiên chắn khung thành · 🧲 Nam châm hút bóng · ❄️ Đóng băng đối thủ · 🍄 Phóng to |
| **🎲 Biến thể** | ✌️ 2 quả bóng · 🦍 Người khổng lồ · 🐜 Người tí hon · 🤸 Sàn bật nhún · ↕️ Xà ngang di động · 🟣 Bóng siêu nảy · 🪶 Trọng lực thấp · 🐢 Quay chậm |
| **⛈️ Thời tiết** | 🌫️ Sương mù · 🌧️ Mưa (sân trơn, bóng lăn xa, có tia nước & tiếng mưa) · 🏚️ Động đất · ⚡ Sấm sét (tạo hố, giật người, trúng bóng hủy ván) · 🌪️ Lốc xoáy |

| Lốc xoáy ở Bóng khổng lồ | Highlight cứu thua |
|---|---|
| ![Bóng khổng lồ](docs/screens/giant_tornado.png) | ![Highlight: cứu thua](docs/screens/highlight_save.png) |

---

## 🛠️ Tự tạo môn & Chia sẻ mã

Menu → **🛠️ TỰ TẠO MÔN** → **➕ Tạo môn mới** (chọn 1 trong 8 môn làm gốc), xem trước trực tiếp bên trái và chỉnh 7 nhóm thông số bên phải (có giải thích `ⓘ`, nút `↺` hoàn tác từng dòng, hướng dẫn 9 bước lần đầu):

| Nhóm tùy chỉnh | Thông số hỗ trợ |
|---|---|
| 📋 **Chung** & 🏟️ **Sân** | Tên, biểu tượng (40 icon), cách ghi điểm (khung thành/rổ/cột/lưới/bom), nhạc nền, màu trời/sân (15 màu + HSL), trang trí trời, mặt sân, khán giả, ban đêm |
| 🥅 **Mục tiêu** & ⚽ **Bóng** | Kích thước khung thành/rổ/cột/lưới, độ cao giao bóng chuyền; kiểu bóng (kèm màu đơn), **6 hình dạng** (tròn, vuông, tam giác, ngũ giác, lục giác, ngôi sao), cỡ, 1–2 quả, trọng lực, độ nảy, lực cản, ma sát lăn, góc sút |
| 🏃 **Người** & 🎁 **Vật phẩm** | Cỡ người, 1 hay 2 người/đội, lực nhảy, trọng lực, **vung 🦵 chân hay ✋ tay**, độ bám sân, mũ bảo hộ; chọn vật phẩm được rơi, tần suất & thời lượng |
| 🧱 **Đồ vật (tối đa 12)** | Thanh ngang, tường, dốc, cột tròn, nấm nảy, bục — kéo trực tiếp trên hình; đối xứng 2 bên, chặn người, bật nảy người, chuyển động lên xuống/qua lại/xoay; tối ưu AABB không giật |

- **Chia sẻ & Quản lý:** Tạo mã **`BGP1.…`** qua nút **🔗 Mã** để gửi bạn bè nhập (**📥 Nhập mã**); bàn thắng từ đồ vật hiện nhãn riêng **ĐỒ VẬT GHI! 🧱**; tìm kiếm không dấu, lọc theo môn gốc/cách ghi điểm và sắp xếp 6 kiểu.

| Trang sửa môn tự tạo | Môn tự tạo nhiều đồ vật |
|---|---|
| ![Tự tạo môn: trang sửa](docs/screens/editor.png) | ![Môn tự tạo: đồ vật trên sân](docs/screens/custom_match.png) |

---

## 🏆 Derby & 🔄 Đồng bộ đa thiết bị

| Hệ thống | Tính năng chính |
|---|---|
| **🏆 Derby** | Dành cho 2 người hay đấu với nhau (Menu → 🏆 Derby). Nhập tên 2 người và thành tích trước derby; chọn bên trái/phải ngay khi tạo trận 2P; tự chọn **trang phục & quả bóng riêng cho từng người** (đổi bóng qua lại mỗi ván). Xem tỉ số tổng, chuỗi thắng, Top 5 trận thắng đậm nhất và lọc riêng trong **📜 Lịch sử → 🏆 Trận derby**. |
| **🔄 Đồng bộ tự động** | Vào **⚙️ Cài đặt → 🔄 Đồng bộ tự động nhiều thiết bị**: tạo hoặc nhập chung **mã 6 ký tự** để tự đồng bộ ngay lập tức qua WebRTC/TURN (xu, đồ đã mua, trang phục, lịch sử, môn tự tạo, derby, sân tập). Giao thức bắt tay 2 chiều 3 bước đảm bảo không lệch trạng thái; vẫn giữ nút **📤 Lấy mã / 📥 Nhập mã** sao lưu thủ công (`B1…`). |

---

## 🏆 Sau trận đấu, Highlight, Cửa hàng & Âm thanh

| Khu vực | Chi tiết |
|---|---|
| **📊 Thống kê & MVP** | Thống kê toàn trận (kiểm soát bóng, phần sân, sút trúng đích, trúng cột/xà, suýt vào) và từng người (⚽ bàn, 🧤 cứu thua, 🛑 chặn bóng, 🎯 sút trúng đích, 👟 chạm bóng, 😬 phản lưới) kèm **⭐ Rating (3,0–10,0)** tính theo phút/đóng góp cá nhân & **🏅 MVP**. |
| **🎬 Highlight & Video MP4** | Chiếu bàn thắng, sét trúng bóng, cứu thua và 20% pha suýt vào đẹp nhất; hỗ trợ tua tốc độ (`1×/0,5×/0,2×/0,1×`), nút **⏮ / ↺ Xem lại / ⏭**, và xuất **MP4 Full HD 1080p 30fps có tiếng** chạy nền (Android lưu vào `Movies/Ballgames`). Có thêm chế độ **🎬 Xem cả trận** và nút **🛡️ Admin** đánh dấu chỉnh sửa. |
| **⭐ Trận yêu thích & Lịch sử** | Lưu tối đa 500 trận kèm bộ lọc chi tiết; đánh dấu ⭐ để ghim highlight không bị xóa tự động theo hạn mức. |
| **🛒 Cửa hàng & 👤 Trang phục** | **18 mũ, 12 kiểu tóc, 12 áo, 16 quả bóng**; **16 màu áo** tách biệt hoàn toàn (tự đổi chỗ nếu trùng, 2v2 chung màu đội). Từ v4.7, **15 skin bóng** hiển thị ở mọi môn và tạo **15 hiệu ứng ghi bàn** riêng (phóng bóng bay, vỡ mảnh kính, dát gỗ, dát vàng, bi-a số 8, tuyết, mắt lồi, disco…). |
| **🎵 Nhạc nền & 🎙️ Âm thanh** | 4 phong cách nhạc procedural hoặc **tải nhạc nền riêng** theo từng môn (tối đa 3 phút, 15 MB); tự ngắt khi tạm dừng hoặc ra khỏi game. Ghi âm/tải lên thay thế **10 hiệu ứng âm thanh** (tối đa 25 MB, tự cắt lặng & chuẩn hóa). |
| **📱 Cập nhật & Giao diện** | Giao diện sáng/tối, nút thao tác ghim đáy màn hình (`.stickyBar`); bản Android tự kiểm tra GitHub Releases và mở link tải APK cài đè. |

| Bóng thủy tinh: vỡ thành mảnh kính | Bóng gỗ: đội thua bị dát gỗ |
|---|---|
| ![Bóng thủy tinh](docs/screens/skin_glass.png) | ![Bóng gỗ](docs/screens/skin_wood.png) |
| **Thống kê trận & MVP** | **Người chơi · Trang phục** |
| ![Thống kê trận + MVP](docs/screens/match_stats.png) | ![Người chơi · Trang phục](docs/screens/players.png) |

---

## 🛠️ Cho người sửa game

Mã nguồn thuần **ES5 / UMD** trong `www/`, không dùng bundler; logic vật lý & mạng tách khỏi DOM để chạy kiểm thử trực tiếp trên Node.js.

| Thành phần / Lệnh | Mục đích |
|---|---|
| `www/engine.js` · `www/net.js` · `www/mp4.js` | Vật lý tất định 120 Hz, AI Bot, rollback mạng P2P (`VERSION = 16`), muxer MP4 thuần JS |
| `www/game.js` · `www/editor.js` · `www/draw.js` | Luồng game, HUD, trình tạo môn, render Canvas 2D |
| `www/audio.js` · `www/meta.js` · `www/highlights.js` · `www/sync.js` · `www/online.js` | Âm thanh & nhạc nền, shop/save code `B1`, nén highlight `BGH1`/`BGF1`, đồng bộ đa thiết bị `PROTO=3`, WebRTC |
| `node test/sanity2.cjs` | Kiểm tra nền tảng 8 môn & toàn bộ biến thể |
| `node test/perf_bot.cjs` & `node test/kick_launch.cjs` | Benchmark tốc độ 4 Bot 2v2 (1.000 tick) & chống bay xoay vòng khi sút vào nhau |
| `node test/player_collision.cjs` · `jumpalways.cjs` · `fallflip.cjs` · `contacts.cjs` · `stuck.cjs` | Bộ kiểm thử va chạm cứng người–người, nhảy chuẩn, đứng dậy từ góc nghiêng lớn |
| `node test/training.cjs` · `stats.cjs` · `netsync.cjs` · `v44.cjs`–`v47.cjs` · `v495.cjs` · `bot_v5.cjs` | Sân tập cứu thua, trọng tài thống kê/cứu thua, đồng bộ mạng giả lập & regression UI Playwright |
| `uv run python build_html.py dist/BallgamesPhysics.html` | Đóng gói bản chơi offline 1 file HTML (và `docs/index.html` cho GitHub Pages) |
| `./build_apk.sh` (hoặc GitHub Actions) | Build & ký APK Android (`android/version.env` + `KEYSTORE_B64`) |

> Chi tiết toàn bộ thông số kỹ thuật, hằng số vật lý và kiến trúc hệ thống xem tại **[CHI_TIET.md](CHI_TIET.md)**.
