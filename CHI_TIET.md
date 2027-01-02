# Ballgames Physics – Tài liệu Kỹ thuật & Luật gốc (`v5.0.1`)

Tài liệu tra cứu thông số thực tế từ mã nguồn (`www/`, `android/`, `test/`). Bản giới thiệu người chơi xem tại [README.md](README.md).

---

## 1. Kiến trúc mã nguồn & Đóng gói

- Chuẩn **ES5 / UMD** thuần (`'use strict'`, `var`), không bundler/transpile; chuỗi hiển thị dùng **tiếng Việt có dấu**.
- Các module thuần logic (`engine.js`, `net.js`, `mp4.js`) không phụ thuộc DOM/Window để chạy trực tiếp trong Node.js.

| Đường dẫn | Vai trò chính |
|---|---|
| `www/index.html` | Giao diện HTML/CSS responsive (`--u: min(1vh, 0.6vw)`), dark mode, `.stickyBar`, `#trainHud`, `#fvControls` |
| `www/engine.js` | Vật lý tất định 120 Hz, 8 môn (`MAPS`), môn tự tạo (`normMap`), biến thể (`MODS`), vật phẩm (`ITEMS`), AI (`Bot`) |
| `www/game.js` | Vòng lặp chính, input (chạm/phím), HUD, phát lại, phát hiện cứu thua/suýt vào, thống kê, rating, derby, Sân tập, Admin (`GAME_VERSION = '5.0.1'`) |
| `www/draw.js` | Render Canvas 2D: sân, khung thành/rổ/lưới dây, cầu thủ, 16 màu áo, 15 skin bóng trên mọi môn, thời tiết, hiệu ứng ăn mừng |
| `www/audio.js` | Web Audio API: SFX, 5 style nhạc procedural, khán giả, mưa, ghi âm/tải lên âm thanh riêng & nhạc nền riêng (IndexedDB `bgp_sounds`) |
| `www/meta.js` | Hồ sơ người chơi, `COLORS` (16 màu), `SHOP`, xu, thống kê, mã chuyển dữ liệu thiết bị `B1` (`encodeSave` / `decodeSave`) |
| `www/editor.js` | Màn danh sách & trình chỉnh sửa môn tự tạo, bộ lọc/sắp xếp 6 kiểu, hướng dẫn 9 bước, xem bot đá thử |
| `www/highlights.js` | Nén khung hình 30 fps (`FS = 90`, `Int16Array` delta + gzip): `BGH1` (highlight) & `BGF1` (video cả trận), lưu IndexedDB / native Android |
| `www/mp4.js` | Muxer MP4 thuần JS: đóng gói luồng video (`avc1`/`vp09`) và audio (`mp4a`/`Opus`) |
| `www/net.js` | Đồng bộ mạng P2P rollback thuần logic: `encode`/`decode` (`VERSION = 16`), `HostSession`, `GuestSession`, `Predictor` |
| `www/online.js` | Lớp mạng WebRTC phòng chơi (`PeerJS`, prefix `bgp-room-`, kênh `'r'` tin cậy & `'u'` không thứ tự, TURN `BGNative.fetchTurn`) |
| `www/sync.js` | Đồng bộ tự động nhiều thiết bị theo mã chung (`PROTO = 3`, bắt tay 3 bước, cây đa slot `bgp-sync-CODE-0..3`, LWW theo khoá `bgp_*`) |
| `android/` | Shell Android WebView (`MainActivity.java`), khóa màn hình ngang, bridge `BGNative`, `version.env` (`VERSION_CODE=71`, `VERSION_NAME=5.0.1`) |
| `build_html.py` | Gộp toàn bộ JS theo thứ tự nạp vào 1 file HTML duy nhất (`dist/BallgamesPhysics.html` & `docs/index.html`) |
| `build_apk.sh` | Build APK không cần Gradle (`aapt2` → `javac` → `d8` → `zipalign` → `apksigner`); copy asset `www/` vào `build/assets/www/` |

---

## 2. Thông số vật lý & 8 môn thể thao (`engine.js`)

### Hằng số thế giới & cơ thể cầu thủ
- Sân ảo: `W = 1600`, `H = 900`, mặt sân `GROUND = 780`, trần `CEIL = -700`.
- Bước vật lý cố định: `DT = 1/120` giây (`ITERS = 3`), tốc độ bóng tối đa `BALL_MAX = 2300` px/s.
- Hình học cầu thủ (`BODY` 6 phần + `LEG`/`ARM` 2 phần, `NS = 8`, `NB = 6`, `HEAD = 5`): trọng tâm `COM_H = 95`, hông `HIP_H = 80`, vai `SHOULDER_H = 138` (`ARM_H = 132`), khối lượng `P_MASS = 5`, quán tính `P_INERTIA = 2600`.
- Góc chi: chân `LEG_REST = -0.12` → `LEG_KICK = 1.95`; tay bóng rổ `ARM_REST = 1.0` (`ARM_LOW = 0.15` khi bóng thấp dưới `75 px` trong khoảng `[-25, 140]` px) → `ARM_UP = 2.75`.
- Ném bóng rổ: hướng về trước tối thiểu `ARM_FWD = 0.4` (~24°), vận tốc tối đa `ARM_VMAX = 1450` px/s (×1,55 nếu có 🔥 Siêu sút).

### Bảng thông số 8 môn mặc định (`MAPS`)

| ID | Tên | Scoring `type` | `g` / `gBall` | `jump` | `legSpd` | `mu` | `ballR` | `ballM` / `ballE` | `ballDrag` / `ballRoll` | `kickE` / `lift` | Kích thước mục tiêu |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `soccer` | ⚽ Bóng đá | `goal` | 2000 / 1700 | 1000 | 16 | 0.90 | 24 | 1.0 / 0.62 | 0.05 / 0.70 | 0.80 / 0.50 | `goalH=330`, `goalD=165`, `tire=true` |
| `basket` | 🏀 Bóng rổ | `hoop` | 1900 / 1500 | 1080 | 15 | 0.95 | 28 | 1.1 / 0.78 | 0.03 / 0.50 | 0.75 / 1.00 | `rimH=300`, `boardX=150`, `rimFront=320`, `limb='arm'`, `farX=800` |
| `football` | 🏈 Bóng bầu dục | `posts` | 2000 / 1600 | 1000 | 17 | 0.90 | 22 | 0.9 / 0.50 | 0.06 / 1.20 | 0.85 / 0.85 | `barH=175`, `postX=125`, `oval=true` |
| `volley` | 🏐 Bóng chuyền | `volley` | 2000 / 300 | 1050 | 14 | 0.80 | 30 | 0.6 / 0.70 | 0.55 / 2.50 | 0.70 / 1.00 | `netH=230`, `serveY=380`, `split=true` |
| `moon` | 🌙 Mặt Trăng | `goal` | 850 / 650 | 690 | 15 | 0.85 | 24 | 1.0 / 0.70 | 0.00 / 0.40 | 0.80 / 0.50 | `goalH=330`, `goalD=165`, `dark=true` |
| `ice` | 🧊 Sân băng | `goal` | 2000 / 1700 | 1000 | 16 | 0.12 | 24 | 1.0 / 0.55 | 0.02 / 0.05 | 0.80 / 0.40 | `goalH=330`, `goalD=165` |
| `giant` | 🎈 Bóng khổng lồ | `goal` | 2000 / 1000 | 1050 | 15 | 0.90 | 62 | 0.75 / 0.72 | 0.15 / 0.80 | 0.70 / 0.60 | `goalH=480`, `goalD=210` |
| `bomb` | 💣 Bóng bom | `bomb` | 2000 / 1500 | 1050 | 16 | 0.90 | 28 | 1.1 / 0.55 | 0.05 / 0.90 | 0.85 / 0.60 | `bombTime=12`, `split=true` |

### Quy tắc riêng từng môn & Bóng chết
- **Khung thành (`goal`)**: `gh <= GOAL_MAX (710)`, tự hạ `P.ballR <= gh/4`, `gd >= 2*ballR + 70`; tính điểm khi trọn bóng vượt qua vạch (`b.x + R < goalD` hoặc `b.x - R > W - goalD`) dưới `goalTop + 4`. Cầu thủ bị đẩy khỏi nóc khung thành (`offRoof`) và không nhảy được từ nóc (`noJump = true`).
- **Bóng rổ (`hoop`)**: chỉ tính điểm khi bóng đã nằm hoàn toàn trên vành (`b.y + R <= rimY`) rồi rơi qua `rimY` (`b.over`). Ném từ sân nhà (`lastX >= farX = 800` tính từ rổ đích) được **+2 điểm**; phản lưới luôn **+1**. Úp rổ (`isDunk`): `lastKind === 'hand'`, trong `DUNK_T = 0.8s`, ở vùng `boardX..rimFront + 70` và `lastY < rimY + 5`. Sàn sau trụ rổ (`x < outX` hoặc `> W - outX`) chỉ nảy tối đa `OUT_BOUNCE = 0.25`.
- **Bóng chuyền (`volley`)**: giao bóng thả tại `y = serveY (380)`; chạm bóng đầu tiên của bên phòng thủ sau khi bóng qua lưới từ bên kia làm `b.vy *= BUMP_UP (1.2)` (chỉ khi `b.vy < 0`).
- **Đầu ván đối xứng (`resetRound`)**: `phase` và góc lắc lư của 2 đội đối xứng gương qua giữa sân (`Math.PI`), bóng thả thẳng xuống giữa sân (`W/2`, `y = 200` hoặc `150` ở bom; 2 bóng cách nhau `twoBallGap`).
- **Thả lại bóng**: tự thả lại giữa sân sau `OUT_TIME = 3s` nếu bóng kẹt ngoài biên (trên nóc khung, sau bảng rổ, sau cột bầu dục) hoặc sau `STILL_TIME = 15s` nếu tốc độ `< 30` px/s không ai chạm (trừ bom); game báo đếm ngược trước 3 giây.

---

## 3. Điều khiển, Nhảy, Khuỵu gối & Va chạm người–người

### Điều khiển (`control`, `jump`, `idleTire`)
- **Nhớ lần bấm & không nhảy giữa không trung**: mỗi lần bấm giữ tối đa `JUMP_KEEP = 0.2s` (`jumpCd = 0.2s`, `jumpDelay` mặc định `0` s trong `DEFAULT_SETTINGS`, chỉnh 0–120 ms trong Cài đặt) và chỉ nhảy khi chân chạm đất (`p.cT < GROUND_CT = 0.03`). Bị đóng băng ❄️ hoặc sét đánh ⚡ xóa sạch `jumpKeep` và `jumpT`.
- **Hướng nhảy**: `ja = clamp(p.a + p.f * JUMP_LEAN, -0.6, 0.6)` (lệch tối đa `0.6 rad ≈ 34,4°` khi đứng); khi đang nằm (`-cos(ja) > -0.55`) sẽ bật thẳng lên (`jy = -0.95`, `riseT = 2s`). Vận tốc góc mang vào cú nhảy bị giới hạn bởi `JUMP_SPIN = 0.8` (`0.4` nếu đang `riseT > 0`).
- **Giữ nút lâu**: từ `HOLD_TIRE = 1s` chi rung (`LEG_SHAKE = 0.06`) và hạ dần tới `HOLD_MAX = 5s` thì mất hiệu lực `act` tới khi nhả ra bấm lại. Khi đang bay giữ nút quay lộn ngược `12 rad/s` (trừ bóng rổ giữ tay giơ cao và giữ thẳng người).
- **Đứng yên khuỵu gối (`idleTire`, khi `tire: true` hoặc `p.tireT >= 0`)**: không bấm trong `IDLE_T = 12s` → khuỵu dần trong `IDLE_SINK = 3s` hạ tối đa `CROUCH_D = 44 px` (đường cong smoothstep); bấm lại `crouch = 0` ngay lập tức (nhân vật vẽ bật dậy 0,09s), vật lý nhảy khớp hệt lúc không mỏi.
- **Điểm neo xoay mặt sân (`p.anchor`, v5.0.0)**: khi đứng dậy từ góc nghiêng lớn (`|p.a| > 0.45`, `p.w * p.a < -1.0`, không đang `upHop`/nhảy/nẩy/choáng/lốc/hố), `control` cộng gia tốc hướng tâm `p.w² * rfx * dt` / `rfy` và `stepPlayers` giữ bàn chân chạm sát đất (`fg < 10 * sc`) tránh nhấc hổng chân rồi rơi lại.

### Va chạm người–người (`playerPlayer`, `stepPlayers`)
- **Chống xuyên người hoàn toàn**:
  - Chạy lịch cặp 1-factorization `PAIRD` (`[0,1], [2,3], [1,3], [0,2], [0,3], [1,2]`) bảo toàn đối xứng gương 2v2.
  - Khi hai người tiến gần nhau ở tốc độ cao, `stepPlayers` bật **adaptive sub-stepping** (`pSub` lên tới `8`, `stepLim = 4.5 * minSc`, `nSolve = 2`) cùng 8 hình tròn khớp (`NS`) + **5 đoạn capsule toàn thân & chi** (`SEG_LEG` / `SEG_ARM`) nhân đúng tỉ lệ `A.sc`, `B.sc`.
  - Khi khối lõi `0..NB-1` (đầu/thân/hông) lún sâu, ưu tiên pháp tuyến khối lõi (`csnx/csny`) và lan truyền trạng thái chặn tường/sàn độc lập trên trục `X/Y` (`cblk`) để tránh bị ép xuyên tường hoặc lún xuống đất.
- **Tách lực sút bóng khỏi va chạm người–người (`v5.0.1`)**:
  - Xung lực va chạm giữa hai đối thủ chỉ dùng vận tốc thân (`vx, vy, w`), **không cộng vận tốc tiếp tuyến của cú vung chân/tay (`ex/ey`)** vào xung lực hất người.
  - Mức thay đổi tốc độ quay mỗi cú va (`dw`) giới hạn ở `±3.0`, chặn tốc độ quay tối đa phát sinh từ va chạm ở `±10.0 rad/s` (không làm người quay vòng mất kiểm soát), và kìm vận tốc phóng lên trời (`vy < -1120 px/s`) khi tách va chạm đối thủ.
- **Đồng đội & Chống dính**:
  - Đồng đội (`mates`): chỉ triệt tiêu tốc độ lao vào nhau, tách ngang ưu tiên người đứng sau lùi (`separate`), hạ/đỡ người rơi từ trên xuống (`mateVert`) để không hất người phía trước.
  - Dính nhau quá `STICK_T = 0.3s`: tự trôi tách ngang tối đa `STICK_V = 200 px/s`.

---

## 4. AI Bot (`LEVELS`, `Bot`)

| Mức | `period` | `horizon` | `mistake` | `oppModels` | `smart` | `BIKE_CHANCE` |
|---|---|---|---|---|---|---|
| `easy` | 0.300 s | 0.45 s | 45% | 1 | 0.35 | 10% |
| `normal` | 0.120 s | 0.70 s | 15% | 1 | 0.75 | 15% |
| `hard` | 0.067 s | 0.90 s | 0% | 2 | 1.00 | 30% |
| `hardLite` | 0.067 s | 0.90 s | 0% | 1 | 1.00 | 30% |

- **Cơ chế lập kế hoạch trải đều frame**: mỗi `K = round(period / DT)` bước, Bot dự đoán trạng thái cơ sở `this.base` tại thời điểm áp dụng lệnh mới (`applyAt`), sau đó chia đều các lần rollout qua từng tick trong `job.per`. Trên máy yếu (`G.botMs > 220 ms/s`), `game.js` tự hạ `hard` → `hardLite` → `normal`.
- **Tối ưu hiệu năng mô phỏng dự đoán (`simFast`, v5.0.0+)**:
  - Lượt rollout sử dụng `stepPlayers(sim, …, 1, true)`: tắt sub-stepping nặng, chỉ chạy 1 vòng giải va chạm đơn giản trên 4 điểm đại diện (`FAST_PTS = [0, 2, 5, 7]`) mà vẫn giữ đầy đủ va chạm cứng ở trận thật (`stepPlayers` mặc định).
  - Tái sử dụng toàn bộ buffer (`this.sim`, `this.base`, `this.jobObj`, `tmpFut`, `h._pool`, `this.candsBuf`) để loại bỏ cấp phát rác bộ nhớ GC trong vòng lặp 120 Hz.
- **Nhận thức va chạm & thoát kẹt (`v5.0.0`)**:
  - `startJob` phát hiện đối thủ áp sát bóng/người (`oppClose`), trạng thái kẹt tường/ép góc (`jammed`, `leanBlocked`) để chèn thêm các mẫu bấm thoát kẹt (`ESC_NORMAL`, `ESC_HARD_LEAN`, `ESC_HARD_JAM`).
  - `evaluate` chấm điểm quỹ đạo bóng (`ballFutureInto`), thế sân (`mapPotential`), phạt bị chặn đường (`blockPen`), ép góc (`pinPen`), dính nhau (`stickPen`), thưởng tranh chấp bóng bổng (`contestBonus`) và phát hiện đối thủ khuỵu gối để sút bổng qua đầu.

---

## 5. Vật phẩm, Biến thể, Thời tiết & Môn tự tạo

- **Biến thể (`MODS`)**: `twoBalls`, `giant` (`×1.3`), `tiny` (`×0.72`), `trampoline` (`floorE=0.82`), `movingGoal` (chu kỳ ~5,7s; thấp nhất trên đầu người `MOVE_GAP=30`, cao nhất `min(+8%, đỉnh nhảy + ballR)`), `bouncy` (`ballE ×1.45`), `lowGrav` (`g ×0.55`, `jump ×0.8`), `slowmo` (`timeScale=0.6`). Bỏ tích **😐 Bình thường** → luôn áp dụng biến thể mỗi ván.
- **Vật phẩm (`ITEMS`)**: `kick` (7s, lực sút ×1.55), `shield` (7s, chắn miệng khung/rổ/cột), `magnet` (5s, hút bóng 1), `freeze` (2.5s, đóng băng đội kia), `big` (7s, cỡ ×1.4). Bỏ tích **😐 Bình thường** → thời gian chờ ×0.15.
- **Thời tiết (`WX`)**: `fog` (mỗi 5–10s, 6s), `rain` (8–15s, 12s; giảm `mu` 60%, giảm `ballRoll` 70%), `quake` (8–15s, 10s), `lightning` (8–15s, cảnh báo `0.8s`; trúng đất tạo hố `5s`, trúng người choáng `5s`, trúng bóng hủy ván sau `5s`, trúng bom nổ luôn), `tornado` (8–15s, 6s, `TOR_R=170`, `TOR_TOP=300`). Khi 1 hiện tượng chạy, 90% reset các đồng hồ khác.
- **Môn tự tạo (`normMap`, `LIMITS`, `OBJ_LIMITS`)**:
  - Mã chia sẻ: `BGP1.<base64url(JSON theo CODE_KEYS)>.<fnv1a_6chars>`, bất biến khi game cập nhật thông số môn gốc.
  - Hình dạng bóng đa giác (`square/triangle/pentagon/hexagon/star`): cùng diện tích bóng tròn, xoay và nằm phẳng trên cạnh (`shapeHit`, `reachTo`).
  - Đồ vật (`MAX_OBJS = 12`): `bar` / `round`, di chuyển `none` / `updown` / `leftright` / `spin`, đối xứng `mir`, chặn người `pl`, bật người `pb`/`pe` (tối đa `1500 px/s`). Tối ưu hóa bằng `boxSeg(s)` và `moveObjs` chỉ cập nhật đồ vật chuyển động. Bàn thắng có `b.objT` sau lần chạm cuối của người chơi hiện `ĐỒ VẬT GHI! 🧱`.

---

## 6. Thống kê, Rating, Highlight, Video & Admin

### Luật Cứu thua, Chặn bóng, Suýt vào & Thống kê trận
- **Cứu thua (`watchSaves`, `CfLog`)**: bóng bay `>= 400 px/s` (hoặc rơi vào rổ) sẽ tự vào trong `SAVE_LOOK = 1.6s`, bị hậu vệ bên sân nhà chặn lại sau cú sút `>= 0.15s` khi có bấm nút (`SAVE_ACTIVE = 0.35s`) hoặc đang bay chủ động (`SAVE_JUMP = 1.5s`), VÀ chạy lại vật lý thật `CfLog.goesInWithout` (bỏ toàn bộ nút bấm của hậu vệ từ lúc sút) xác nhận bóng **chắc chắn sẽ vào**. Chờ `SAVE_CONFIRM = 0.25s` chắc không vào lưới (trừ khi đối thủ đã chạm lại bóng). Cứu thua cách nhau `< 3s` gộp thành 1 pha; highlight giữ hết cứu thua liên tiếp và top 1/3 pha lẻ.
- **🛑 Chặn bóng**: bóng `>= 150 px/s` sắp vào trong `1.6s` bị cản ở sân nhà nhưng không đủ điều kiện cứu thua (đứng yên để dội, `goesInWithout` không vào, quá gần `0.06–0.15s`, hoặc chậm `< 400` ở môn thường).
- **😱 Suýt vào (`followFlight`, `scoreGap`)**: đường bay thật sau cú sút (`>= 450 px/s`) tới gần mục tiêu trong `MISS_NEAR * R` (`goal: 1.9`, `hoop: 1.5`, `posts: 1.5`) hoặc chạm khung gỗ (`frameHit` / `frameTouch`, `MISS_WOOD = 0.04s`). Không tính nếu ghi bàn trong cùng đợt tấn công (trừ khi đối thủ phá ra rồi đội tấn công giành lại). Highlight giữ 20% pha đẹp nhất.
- **Thống kê trận (`statsStep`)**: đếm mỗi bước 1/120s cho kiểm soát bóng (`lastPid`), phần sân (`b.x` so với `W/2`), sút trúng đích (`futNow === D` từ ngoài `OWN_THIRD = W/3` hoặc vào lưới), sút ra ngoài (`>= 450 px/s`, `gap <= shotNear(A)`), trúng cột/xà (`frameHit`), suýt vào. (Từ `v4.9.6+` đã bỏ hoàn toàn chỉ số Phá bóng).

### Công thức chấm điểm `rate()` (`v4.9.5`) & MVP
- Khoảng `3.0 – 10.0` (trung bình ~`6.0`), nhận diện: đóng góp mỗi phút (`per`), phần bàn thắng đội (`share`), hiệu số bàn so với trung bình đối thủ (`edge`, trọng số `1.45`), tỉ lệ cứu thua (`keep`, `1.75` + `saveBonus`), trừ phản lưới (`own`), thưởng kết quả (`0.32` nếu thắng + `1.05 * margin/T`), và ưu thế thế trận (`shotDom` dùng sút trúng đích cá nhân `pOn/pOppOn` ở 2v2 + `terr` phần sân).
- **MVP**: người có `rating` cao nhất (hòa xét bàn thắng → cứu thua → thắng trận).

### Highlight, Video cả trận, MP4 & Chế độ Admin
- **Định dạng lưu**: Highlight (`BGH1`) & Full Match (`BGF1`) lưu 30 fps (`STEP = 4`, `FS = 90` số thực/frame nén `Int16Array` + delta + gzip).
- **Xuất MP4 (`mp4.js`, `VideoScene`)**: vẽ từng khung hình 1920×1080 (hoặc 1280×720) 30 fps qua WebCodecs (`H.264 avc1` / `VP9`) + âm thanh offline (`Snd.render`, `AAC` / `Opus` 48 kHz stereo); máy không hỗ trợ WebCodecs tự fallback sang `MediaRecorder`.
- **Video cả trận & 🛡️ Admin (`v4.9–v4.9.5`)**: giãn thời gian phát đều từ `0:00` đến hết thời lượng trận; nút Admin ở góc dưới phải menu xác thực bằng **SHA-256 có salt**, mở thanh công cụ đánh dấu chỉnh sửa (`FV_EV_WIN = ±0.16s`) cứu thua/chặn bóng/suýt vào và xuất JSON hoặc commit trực tiếp vào `test/feedback_*.json` qua GitHub API.

---

## 7. Mạng Online P2P (`net.js`, `online.js`) & Đồng bộ đa thiết bị (`sync.js`, `meta.js`)

- **Chơi Online (`net.js`, `VERSION = 16`)**:
  - Máy chủ phòng (`HostSession`) giữ trận thật chậm tối đa `MAX_WAIT = 30` bước (~0,25s) đợi nút bấm từ khách qua kênh UDP-like `'u'`; gửi trạng thái bit-exact (`Float64Array` qua `toText`) ở 20 Hz + nút bấm chính thức.
  - Mọi máy (kể cả chủ phòng) chạy `Predictor` mô phỏng từ trạng thái thật mới nhất tới hiện tại; khi có gói đến muộn sẽ rollback và làm mượt hình lệch (`EASE_T = 0.09s`, nhảy thẳng nếu lệch `> SNAP = 260 px`). Giữa các ván gửi mirror state 30 Hz (`mf`).
  - `online.js`: tạo phòng 5 ký tự (`bgp-room-CODE`), dùng STUN + TURN relay (`bgp-turn.hungpt0604.workers.dev`, gọi qua `BGNative.fetchTurn` trên Android tránh CORS).
- **Đồng bộ tự động (`sync.js`, `PROTO = 3`)**:
  - Bắt tay 2 chiều 3 bước bắt buộc (`syn` → `synack` → `ack`) mới báo `🟢 Đã kết nối` và tính đúng số máy `devices`.
  - Cây đa slot (`bgp-sync-CODE-0..3`, dự phòng ID ngẫu nhiên): slot cao chỉ gọi slot thấp để tránh race condition và ghost slot 0.
  - Heartbeat `ping/pong` (`3s/10s`), gói `bye` khi đóng, chia mảnh gói `> 28 KB` (`MAX_CHUNKS = 500`), LWW theo `(ts, dev)` cho 9 khoá `SYNC_KEYS`.
- **Mã thiết bị thủ công (`meta.js`)**: định dạng `B1z<base64url(deflate-raw)>.<fnv1a_4>` (hoặc `B1j…` nếu không có CompressionStream), nén bảng tên trường (`FIELD_DICT`) và bitmask đồ đã mua (`packMeta`).

---

## 8. Sân tập, Derby, Trang phục & Âm thanh

- **🏋 Sân tập cứu thua (`game.js`)**: giữ duy nhất bài `goalline` (lưu `bgp_trainingBest` và `bgp_trainingCfg`). Chỉ tính +1 điểm/chuỗi khi chạm bóng bảo vệ cầu môn nhà rồi đưa bóng vào lưới đối phương. Hỗ trợ graph lưới tọa độ X/Y (`drawTrainGraph`), kéo thả trực tiếp bóng và 1–2 đối thủ trên sân, `p.leanOnce` (áp dụng góc nghiêng đầu ván 0–45° đúng 1 nửa chu kỳ đầu rồi trả về dao động chuẩn), `p.tireT` (chỉnh thời gian ngồi 0–15s cho đối thủ).
- **🏆 Derby (`bgp_derbies`)**: lưu tên, cặp đấu A/B, tỉ số `prior` trước derby, lịch sử trận và `look: { a, b }` (trang phục + bóng riêng từng người); trận derby đổi bóng qua lại mỗi ván.
- **🎨 Trang phục (`meta.js`, `draw.js`)**: 16 màu áo cách nhau `>= 26.7` CIEDE2000; `distinctColors` đảm bảo không trùng màu trong trận (2v2 dùng chung màu đội). 18 mũ, 12 tóc, 12 áo, 16 bóng (15 skin vẽ được lên cả 6 loại bóng ở mọi môn và kích hoạt 15 hiệu ứng ăn mừng trong `skinFxStart`).
- **🔊 Âm thanh (`audio.js`)**: 5 style nhạc procedural (`sport` 148 bpm, `beach` 128, `space` 134, `arena` 162, `menu` 118); nhạc tải lên tối đa `180s` / `15 MB`; 10 SFX tự thu/tải lên tối đa `25 MB` cắt khoảng lặng & chuẩn hóa đỉnh 92%. Tự ngủ `AudioContext` khi ẩn tab hoặc `__appPause` trên Android.

---

## 9. Dữ liệu lưu trữ (`localStorage`, IndexedDB, Android)

| Khoá / Kho lưu trữ | Nội dung |
|---|---|
| `bgp_meta` | Xu, đồ đã mua (`owned`), 4 hồ sơ người chơi, trang phục bot, bóng chung, màu đội 2v2 (`teamCols`), thống kê tổng (`stats`) |
| `bgp_prefs` | Tùy chọn chế độ, thể thức, danh sách môn đã chọn, biến thể/vật phẩm/thời tiết, nhạc nền theo môn (`musicFor`), giao diện sáng/tối, chính sách highlight |
| `bgp_settings` | Thanh trượt vật lý (`jump`, `kick`, `gravity`, `bounce`, `ballSize`, `speed`, `jumpDelay`, `tapLen`) |
| `bgp_history` | Danh sách tối đa 500 trận (không xóa trận `fav: true`), kèm stats trận, stats người chơi, mã môn tự tạo |
| `bgp_customs` · `bgp_customMeta` · `bgp_customView` | Danh sách môn tự tạo, metadata (ngày tạo/sửa/số trận), trạng thái tìm kiếm/lọc/sắp xếp |
| `bgp_derbies` | Danh sách derby, thành tích trước derby, các trận đã đấu và trang phục/bóng riêng |
| `bgp_trainingBest` · `bgp_trainingCfg` | Kỷ lục chuỗi cứu thua & cấu hình Sân tập |
| `bgp_syncCode` · `bgp_syncMeta` | Mã đồng bộ dùng chung và vector timestamp (không đồng bộ chéo) |
| `bgp_ghToken` · `bgp_adminTests` | Token GitHub & nhật ký đánh dấu Admin (chỉ lưu cục bộ) |
| IndexedDB `bgp_highlights` (Web) / `files/highlights/*.bgh` (Android) | Dữ liệu nhị phân nén highlight (`<id>`) và video cả trận (`full_<id>`) |
| IndexedDB `bgp_sounds` | Dữ liệu PCM 16-bit của 10 âm thanh tự thu (`own`) và file nhạc nền tự tải (`music:<id>`) |
| Android `BGNative` (`MainActivity.java`) | `appVersion()`, `openUrl()`, `fetchTurn()`, `hlPut*/hlGet*/hlDel()`, `videoBegin/Chunk/End()`, `saveTextFile()`, `window.__appPause/__appResume/__back` |

---

## 10. Quy trình kiểm thử & Phát hành

### Bộ kiểm thử chính (`test/`)
- **Bắt buộc & Vật lý lõi:** `sanity2.cjs` (8 môn + biến thể), `perf_bot.cjs` (benchmark 1.000 tick 4 Bot 2v2 + custom12), `kick_launch.cjs` (chống bay xoay vòng khi sút nhau), `player_collision.cjs` (19 kịch bản chống xuyên người), `contacts.cjs`, `stuck.cjs`, `jumpalways.cjs`, `fallflip.cjs`, `goalfit.cjs`, `hazards.cjs`, `stillball.cjs`, `getup.cjs`, `bot_v5.cjs`.
- **Mạng P2P & Đồng bộ:** `netsync.cjs` (kiểm tra 0 sai khác bit khi rollback), `sync.cjs`, `online.cjs`.
- **Tính năng, UI & Trọng tài:** `training.cjs`, `stats.cjs` (2.505 tình huống), `sweep.cjs` (84.996 tình huống cứu thua), `misssweep.cjs` (9.447 tình huống suýt vào), `cases.cjs`, `bots.cjs`, `four.cjs`, `dress.cjs`, `video.cjs`, `mp4mux.cjs`, `music.cjs`, `native.cjs`, `v41.cjs`–`v495.cjs`.

### Build & Release
- **Web Offline & GitHub Pages:**
  ```powershell
  uv run python build_html.py dist/BallgamesPhysics.html
  uv run python build_html.py docs/index.html
  ```
- **Android APK (`.github/workflows/apk.yml` & `build_apk.sh`):**
  1. Cập nhật đồng bộ `GAME_VERSION` (`www/game.js`) và `VERSION_CODE` / `VERSION_NAME` (`android/version.env`).
  2. Khi push lên nhánh `main` (có thay đổi `www/**`, `android/**`, `build_apk.sh`), GitHub Actions tự build, kiểm tra chữ ký `KEYSTORE_B64` (SHA-256 `9C:7C:D9:AD…FF:FB:A8`), cập nhật `dist/BallgamesPhysics.apk` và phát hành release `v<VERSION_NAME>`.
