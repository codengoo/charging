# Bản đồ trạm sạc ô tô VinFast — Web

Webapp bản đồ ~25.000 trạm sạc ô tô VinFast, dữ liệu làm mới hằng ngày. Port từ app Android
`charge-map-android`. Chạy tại **https://charging.cangao.asia**.

- **Bản đồ:** MapLibre GL JS + tile **OpenFreeMap** (miễn phí, không cần key).
- **Dữ liệu:** GitHub Action build mỗi ngày → R2 → Worker phục vụ `/data/*` (xem
  "Pipeline dữ liệu" bên dưới). Client tải `manifest` → `base` (vẽ bản đồ) → `power` (số cổng, kW).
- **Deploy:** Cloudflare **Worker + Static Assets** (`wrangler.jsonc`, `worker/index.ts`).

> Quy ước giao diện (màu, chữ, component, pattern bảng/QR) ở [`design.md`](design.md) — dùng chung hệ với chiatien.

## Tính năng

- Bản đồ toàn VN, tự gom cụm marker, bấm cụm để phóng to.
- Mở trang tự xin vị trí hiện tại và bay về đó. Không có nút zoom; nút gốc của GeolocateControl
  ẩn (control vẫn chạy để vẽ chấm vị trí), thay bằng **nút định vị riêng** góc dưới phải
  (`MapView.tsx` `locate()`): bấm khi đang bám theo thì bay lại về vị trí chứ không tắt theo dõi như
  nút gốc; trạng thái chờ / bám theo / lỗi quyền suy từ `_watchState` (trường nội bộ maplibre 4.x).
- Tìm trạm theo tên/địa chỉ (không phân biệt dấu). Gõ ≥ 3 ký tự thì thêm mục **Địa điểm** (HERE qua
  `/api/geocode`, chờ ngừng gõ 400 ms, ưu tiên gần GPS / tâm bản đồ): chọn → ghim tạm, bay tới, mở "Trạm gần
  <địa điểm>". Ô còn trống thì hiện **Vừa xem** — 10 trạm mở gần nhất (`src/data/recent.ts`, localStorage
  `tramsac.recent`, không đi kèm sao lưu). Nút **micro** (`src/lib/speech.ts`, Web Speech API `SpeechRecognition`,
  vi-VN / en-US theo trang): chữ hiện dần vào ô trong lúc nói; trình duyệt không có API (Firefox) thì ẩn nút.
  Nhận dạng do trình duyệt làm (Chrome gửi âm thanh lên Google), app không gửi gì thêm.
- Lọc (kết hợp phép VÀ, `passesFilters` trong `src/data/stations.ts`): đã lưu, **sạc nhanh DC** /
  **≥ 120 kW** (theo cổng DC mạnh nhất; trạm chưa có dữ liệu power bị ẩn khi lọc), **đang hoạt động**.
  **Lọc thêm** trong Cài đặt (`Settings.publicOnly / freeParking / minPorts`): chỉ trạm công cộng, miễn phí
  gửi xe, số cổng ≥ 2/4/8 (chưa có power thì ẩn); đang bật thì hiện chip "Bộ lọc (n)" mở Cài đặt. Áp cho bản
  đồ và Gần tôi; Dọc đường vẫn chỉ theo lọc công suất.
- **Màu ghim theo công suất** (`TIER_COLORS` trong `src/map/pins.ts`): AC/chưa rõ xanh lá, DC < 120 kW
  xanh dương, DC ≥ 120 kW tím; trạm đã lưu vẫn đeo ghim nhóm. Chú giải `src/ui/PowerLegend.tsx`.
- **Trạng thái trạm**: bảo trì / ngừng / sắp khai trương vẽ mờ (`icon-opacity`), có nhãn trong chi
  tiết. Lấy từ bản build ngày; mở trạm thì `depot_status` live (kể cả "hết cổng trống") đè lên.
- **Gần tôi** (`src/ui/NearbySheet.tsx`): 20 trạm đang hoạt động gần nhất theo bộ lọc công suất,
  vị trí GPS hoặc tâm bản đồ.
- Chi tiết trạm: tên, địa chỉ, công cộng/nội bộ, trụ LINK, phí gửi xe, **số cổng + công suất
  từng mức kW (AC/DC)** — ~89% trạm có dữ liệu.
- **Nhóm trạm đã lưu** (port từ app Android): 3 nhóm dựng sẵn + nhóm tự tạo (tên, biểu
  tượng, màu, thời hạn tự gỡ), danh sách đã lưu lọc theo nhóm. Lưu trong localStorage
  khoá `tramsac.groups`; khoá cũ `tramsac.favorites` tự chuyển sang nhóm "Yêu thích". Danh sách hiện **cổng
  trống** của 6 trạm đầu (gần nhất trước) khi bảng mở (`useLiveMany` trong `src/data/live.ts`: ≤ 3 lượt song
  song, nhớ 2 phút — `/api/live` dùng chung giới hạn 30 lượt / phút / IP với tìm đường, tìm địa chỉ).
- **Ghim trạm** vẽ từ SVG (`src/map/pins.ts`, port `ic_pin_*` / `ic_grp_*`): vỏ giọt nước
  trắng + đĩa màu nhạt + hình đậm, raster theo `devicePixelRatio` rồi `map.addImage`.
- Nút **Chỉ đường** mở Google Maps.
- **Chia sẻ bằng QR** (`src/ui/ShareSheet.tsx`): QR link trạm (mở app) và QR vị trí Google Maps,
  tải ảnh thẻ QR / Web Share.
- **Trạm dọc đường** (`src/ui/TripPanel.tsx`, `src/data/useTrip.ts`, port từ `charge-map-android`):
  dán link chỉ đường Google Maps (hoặc chia sẻ từ Google Maps vào PWA đã cài trên Android — Web
  Share Target `action: /trip`). Link rút gọn mở qua `/api/maps-link`; chặng chỉ có tên đoán toạ
  độ bằng HERE; tuyến tính bằng HERE Routing (`/api/route`). Đi thẳng 2 điểm thì xin tối đa 3 tuyến
  (thẻ trong bảng + đường xám chạm được trên bản đồ, không ghi vào URL). Khối `data=` của link đọc theo
  cây (`src/lib/mapsLink.ts`): toạ độ chặng `!2m2!1d<lng>!2d<lat>`, điểm kéo tuyến `!3m…!1m2!1d!2d` (gửi
  HERE dạng via `passThrough`), tránh `!2m…!1b1` cao tốc / `!2b1` thu phí / `!3b1` phà, tuyến đang chọn
  `!5iN` (chỉ để gợi ý). Link iOS `maps.google.com/?saddr=…&daddr=…&geocode=…` cũng đọc được. Client giải mã flexible polyline
  (`src/lib/flexiblePolyline.ts`), lọc hành lang 2/5/10 km (`src/data/routeCorridor.ts`: đo phẳng,
  bỏ trạm bên kia dải phân cách cao tốc, trạm sát cao tốc mà không phải trạm dừng nghỉ cùng chiều (phải
  > 150 m hoặc bên trái) gắn `viaExit` — kế hoạch sạc cộng quãng vòng ước tính `EXIT_ACCESS_KM` (2,5 km) mỗi chiều, trần 400 trạm theo độ lệch), xếp theo km gặp trên đường.
  URL `/trip?link=…` mở lại hành trình. Cần secret `HERE_API_KEY` (xem "API proxy HERE").
- **% pin khi đến trạm** (`src/data/battery.ts`, `src/data/useBattery.ts`, `src/data/vehicles.ts`, `src/ui/BatteryControl.tsx`): chọn xe
  trong Cài đặt (10 mẫu VinFast hoặc Tuỳ chỉnh, công tắc điều hoà ×1,08), kéo % pin hiện tại (localStorage
  `tramsac.battery`, cũ sau 2 giờ). Bảng trạm hiện "Còn ~X–Y% khi tới" theo quãng đường lái (`/api/drive`; đường
  chim bay × 1,3 khi lỗi) và thời gian sạc lên 80% ở cổng mạnh nhất còn trống; Dọc đường hiện % tại từng trạm
  (`atKm + 2 × offsetKm`) và vạch "Trạm cuối còn kịp" (ước tính bi quan ≥ mức dự phòng, mặc định 10%). Tính hoàn toàn ở client, không
  gọi thêm HERE/EVCS. Mô hình: tiêu thụ thực tế ước tính của xe × hệ số tốc độ trung bình (< 40 km/h 0,95 … ≥ 90
  km/h 1,25), hiện khoảng ±8%. Thông số xe tra 2026-11-17, `kwhPer100` là ước tính (≈ dung
  lượng ÷ NEDC × 0,8), không phải số hãng công bố.
- **Độ dốc** (`src/data/elevation.ts`): `/api/route` xin `return=elevation` → polyline 3D, `here.ts` giữ độ cao vào
  `RoutePath.elev`. Leo / xuống tích luỹ theo km (lọc trễ 5 m bỏ nhiễu địa hình); kWh thêm = m·g·(leo ÷ 0,85 − xuống
  × 0,6), m = `Vehicle.massKg` (gần đúng) + 150 kg tải. Áp cho % pin từng trạm Dọc đường và kế hoạch sạc
  (`planCharging(..., climb)`). Bảng trạm cũng vậy: `/api/drive` xin polyline + độ cao, `driveInfoOf` chỉ giữ tổng
  mét leo / xuống (`DriveInfo.upM / downM`, `climbKwhOf`); thiếu độ cao thì vẫn ghi "chưa tính độ dốc".
- **Tiền sạc** (`src/data/cost.ts`): giá đ/kWh trong Xe của bạn (`Settings.pricePerKwh`, mặc định 3.858 đ —
  giá trạm VinFast tham khảo; 0 = miễn phí, ẩn tiền). kWh tính tiền = kWh vào pin ÷ 0,92 (hao hụt sạc). Hiện ở
  bảng trạm (sạc lên 80%) và kế hoạch sạc (từng điểm dừng + tổng). Kế hoạch còn **so với xe xăng**: điện cả
  chuyến (gồm pin lúc xuất phát, có độ dốc) với xăng cùng quãng (`Settings.fuelPer100` mặc định 7 L/100 km,
  `fuelPrice` 21.000 đ/L; giá 0 = không so), và nút **Mở trong Google Maps** (`src/data/planLink.ts`: `dir/?api=1`,
  điểm ghé = chặng giữa của người dùng + trạm dừng theo km, tối đa 9).
- **Tầm pin** (`src/data/range.ts`, `src/ui/RangeCard.tsx`, lớp `battery-range` trong `src/map/layers.ts`): chip
  "Tầm pin" vẽ vòng liền "đi tới được" và vòng đứt "đi rồi về" quanh vị trí GPS (chưa có thì tâm bản đồ lúc bật),
  kèm thẻ có thanh kéo % pin. Ước tính bi quan (tiêu thụ +8%, chừa `reservePct`), tốc độ hỗn hợp; bán kính chim
  bay = quãng lái ÷ 1,3, nhãn ghi quãng lái. Ghim / cụm ngoài vòng "đi tới được" vẽ mờ (biểu thức `within`, không
  dựng lại dữ liệu); thẻ đếm trạm DC đang hoạt động theo bộ lọc trong tầm.
- **Ghi đè tiêu thụ:** VehicleSheet có ô "Tiêu thụ thực tế" (`Settings.usageOverride`) — giữ pin / công suất sạc
  của mẫu, chỉ thay kWh/100 km. Đổi mẫu thì xoá.
- **Pin còn lại / kiểu lái** (`vehicleOf(..., { health, style })`): `Settings.batteryHealth` 60–100% nhân dung lượng;
  `driveStyle` eco ×0,92 / normal / fast ×1,12 nhân tiêu thụ ước tính (không nhân khi đã có `usageOverride`).
- **Nhiều xe** (`Settings.carId`, `garage`; `switchCar` / `addCar` / `removeCar` trong `src/data/settings.ts`): tối đa
  6 xe, số hiệu "Xe N" ổn định. Các trường xe ở gốc Settings là của xe đang dùng; đổi xe tráo mẫu xe, tuỳ chỉnh, tiêu
  thụ thực tế, pin còn lại và % pin (`useBattery().replace`) với bản cất trong `garage`. Điều hoà, dự phòng, giá, kiểu
  lái dùng chung. Bản 0.18.0 lưu `carSlot` + `otherCar` → tự chuyển sang id 1 / 2 khi đọc.
- **Drawer điện thoại** (`src/components/ui/responsive-dialog.tsx`): khi đang mở chỉ BẬT chế độ snap (nội dung dài),
  không tắt — nội dung ngắn lại mà bỏ `snapPoints` thì vaul trên Safari iOS giữ độ dịch của mốc 60%, drawer trôi khuất.
  Bảng nhiều ô nhập (Xe của bạn) dùng `AppSheet snap={false}`: không bao giờ snap, nội dung luôn cuộn — ở mốc 60% khung
  nội dung khoá cuộn nên bàn phím iOS che ô đang nhập, và đổi mốc khi focus không đáng tin. Focus một ô nhập trong drawer:
  thêm khoảng trống cuối nội dung rồi `scrollIntoView` đưa ô lên cách đầu khung 80 px.
  Chạm (không kéo, < 10 px) ra ngoài ô nhập → focus chuyển sang khung nội dung (`tabIndex=-1`, không `blur()` ra body —
  Radix Dialog sẽ trả focus về ô) để iOS đóng bàn phím. `ResponsiveSelect` mở bằng Drawer riêng, không `NestedRoot`
  (NestedRoot co + đẩy drawer cha và trên iOS có lúc không trả lại); `DrawerNestedRoot` tắt `repositionInputs` như Drawer.
- **Giờ theo đồng hồ** (`src/data/eta.ts`): kế hoạch sạc có ô "Đi lúc" (mặc định bây giờ, làm tròn lên 5 phút),
  giờ tới / rời từng điểm dừng và giờ tới nơi — cùng tốc độ trung bình tuyến và `totalSeconds` của kế hoạch.
- **Hành trình gần đây** (`src/data/recentTrips.ts`, localStorage `tramsac.trips`): 5 link Dọc đường đã tính xong,
  hiện khi bảng Dọc đường chưa có tuyến; bấm là mở lại.
- **Kế hoạch dừng sạc** (`src/data/chargePlan.ts`): chip "Lên kế hoạch sạc" trong Dọc đường. Thứ tự ưu tiên:
  (1) ít lần sạc nhất → (2) tổng phút sạc ngắn nhất (chênh < 1 phút coi như bằng) → (3) tổng km vòng khỏi tuyến ít nhất.
  Duyệt theo lớp số lần sạc trên trạng thái (trạm DC ≥ 50 kW, % pin khi tới làm tròn 1%); mỗi lần dừng thử "vừa đủ
  tới trạm kế" và 50/60/70/80%, lần cuối vừa đủ tới đích; an toàn = ước tính bi quan khi tới ≥ mức dự phòng
  (`Settings.reservePct`, mặc định 10%). ≤ 20 ms với 400 trạm.
- **Đường cong sạc** (`src/data/vehicles.ts` `dcCurve`, `src/data/battery.ts` `chargeMinutes`): mỗi mẫu một đường
  [% pin, kW], hình dạng suy luận theo loại pin, co cho 10→70% khớp thời gian hãng công bố; thời gian sạc tích phân
  bước 0,5%, mỗi bước min(đường cong, cổng trạm).
- **Địa điểm hay dùng** (`src/data/places.ts`, `src/ui/PlacesSheet.tsx`, `PlaceChips.tsx`, `PointSheet.tsx`,
  `src/map/placeMarkers.tsx`): Nhà, Công ty + ≤ 8 tự đặt, localStorage `tramsac.places`, đi kèm sao lưu (`places`).
  Đặt bằng gõ địa chỉ (`/api/geocode?limit=5`), vị trí hiện tại, dán link Google Maps, hoặc chạm giữ bản đồ (tự đo
  550 ms trên touch — iOS không phát `contextmenu`). Dùng: chip Từ / Tới trong Dọc đường (`directionsLink` → link
  `dir/?api=1` mở như link dán), gốc của Gần tôi, ghim trên bản đồ; tên chặng trùng địa điểm (≤ 100 m) hiện "Nhà".
- **Quét QR** (`src/ui/QrScanSheet.tsx`, nút cạnh ⚙; điện thoại: hộp thoại toàn màn hình): `qr-scanner` nạp lười, nhận link `/station/<id>` và `/tram/<id>`
  cũ của đúng host app (`stationIdFromQr`).
- **Offline** (`vite.config.ts`, vite-plugin-pwa): precache app shell; `/data/base|power-*` CacheFirst,
  `manifest.json` NetworkFirst; ô bản đồ OpenFreeMap StaleWhileRevalidate (4000 mục, 30 ngày); `/api/route|maps-link|
  geocode|revgeocode|drive` NetworkFirst (7 ngày) → mở lại hành trình vừa xem khi mất sóng; live / đánh giá không
  cache. Nhãn "Đang offline" (`src/ui/OfflineBadge.tsx`). `sw.js` no-cache trong `public/_headers`. Tính trên danh sách trạm dọc đường đang hiện (theo bộ lọc công suất), không gọi thêm API. Bật thì bản
  đồ chỉ vẽ ghim các điểm dừng.
- **Lối tắt PWA** (`shortcuts` trong `public/manifest.webmanifest`): nhấn giữ icon app → Gần tôi (`/?open=nearby`,
  tự xin vị trí), Dọc đường (`/trip`), Quét QR (`/?open=scan`). `?open=` đọc và xoá ở `src/app/useUrlSync.ts`.
- **Lớp bản đồ** (`src/map/basemaps.ts`, `Settings.mapLayer`): Mặc định (positron / dark theo giao diện), Đường phố (OpenFreeMap
  liberty), Vệ tinh (Esri World Imagery + nhãn place / transportation_name / water_name của positron, chữ trắng viền tối; giữ
  glyphs / sprite cho lớp chữ của app). Đổi bằng `setStyle` + `transformStyle` như sáng/tối. Có `VITE_ARCGIS_KEY` lúc build thì
  dùng endpoint có key (ArcGIS Location Platform), chưa có dùng URL công khai — nên lấy key trước khi có nhiều người dùng.
  Service worker cache ảnh vệ tinh 1.000 ô / 7 ngày.
- **Về Nhà** (`homeAdvice` trong `src/ui/BatteryControl.tsx`, `RangeCard`): từ trạm / vị trí tới địa điểm Nhà, chim bay × 1,3,
  ước tính bi quan — đủ về còn ≥ dự phòng hay cần sạc lên tối thiểu bao nhiêu. Không gọi API.
- **So sánh tuyến** (`useTripPlan().routeSummaries`): mỗi tuyến chạy `planCharging` (độ dốc riêng) → số lần sạc + phút sạc trên thẻ.
- **Thời tiết dọc đường**: `/api/weather` trả 24 giờ; `weatherAt` tra giờ tới từng điểm dừng (5 điểm đầu, `useWeatherMany` tuần tự).
- **Sắp Đã lưu theo cổng trống**: chip Gần nhất / Còn cổng trống (theo `useLiveMany`).
- **Trạm dự phòng** (`src/data/planBackups.ts`, `withBackups`): mỗi điểm dừng của kế hoạch sạc kèm tối đa 2 trạm DC ≥ 50 kW trong
  hành lang, cách trạm chính ≤ 30 km trên tuyến, nằm giữa điểm dừng trước / sau, tới được từ điểm dừng trước (ước tính bi quan
  ≥ dự phòng), không là trạm chính của điểm dừng nào. Xếp: số cổng DC ≥ 50 kW ↓ → kW ↓ → quãng vòng ↑ → gần trạm chính ↑.
  "Đổi làm điểm dừng" = `planWithFixed` (giữ các điểm dừng trước, ghé trạm đó, tính lại phần sau); điểm chốt nhớ theo link +
  tuyến (`src/data/planPins.ts`, 5 hành trình). Chia sẻ kế hoạch (`planShareText`) liệt kê điểm dừng + dự phòng, mỗi trạm một
  link chỉ đường; link Google Maps cả chuyến chỉ qua trạm chính. Chi tiết trạm của kế hoạch được tải trước
  (`prefetchStationDetails`), service worker giữ `/api/station/*` 150 mục / 7 ngày để mất sóng vẫn mở được. Mobile copy theo đặc tả
  trong PR.
- **Thời tiết tại trạm** (`worker/weather.ts`, `src/data/weather.ts`, `src/ui/WeatherBox.tsx`): `/api/weather?at=lat,lng` → Open-Meteo
  (miễn phí, không key, CC BY 4.0 — ghi công trong Credits; dùng thương mại cần gói trả phí). Toạ độ làm tròn 0,05° (~5 km),
  cache edge 15 phút, client nhớ 10 phút. Bảng trạm hiện nhiệt độ, trạng thái (mã WMO), gió, 6 giờ tới kèm % mưa; nhắc mang ô
  khi 3 giờ tới có giờ mưa ≥ 50%. Chỉ tải khi mở trạm, không cache offline.
- **Ghi chú cá nhân** (`src/data/notes.ts`, `src/ui/NoteBox.tsx`): localStorage `tramsac.notes`, ≤ 1.000 ký tự;
  sao lưu mang trường `notes` (gộp giữ bản sửa sau).
- **Đánh giá & bình luận công khai** (`worker/reviews.ts`, `src/ui/ReviewsSection.tsx`): xem mục bên dưới.
- **Sao lưu / chuyển máy** (`src/data/backup.ts`, `src/ui/BackupSheet.tsx`): sổ nhóm nén
  `deflate-raw` + base64url trong hash `/#import=…` (không tới server), QR khi link ≤ 2.000 ký
  tự, tải / nhập file `.json`. Nhập luôn **gộp**, hỏi xác nhận trước.

### Dữ liệu ở client (`src/data/useStationData.ts`)

- `GET /data/manifest.json` với `cache: 'no-cache'` (luôn hỏi lại, thường chỉ 304) →
  `base-<gen>-<hash>.json` (vẽ bản đồ) → `power-<gen>-<hash>.json` tải ngầm, căn theo thứ tự hàng của base.
- Tab để mở lâu: quay lại tab (sau ≥ 30 phút) thì hỏi manifest; tên file base/power đổi (`dataKey`
  trong `src/data/format.ts`) → tải lại và thay chỉ mục **không dựng lại bản đồ**. Trạm đang mở và
  nhóm đã lưu giữ nguyên (cùng `entityId`).

## Link trạm & chia sẻ

- Mỗi trạm có URL `/station/<entityId>-<slug>` (`src/lib/stationUrl.ts`; trước 0.7.0 là `/tram/…`,
  Worker 301 `/tram/<rest>` → `/station/<rest>` giữ query để QR đã in vẫn mở được). App đọc URL lúc mở để
  chọn trạm, và đổi URL theo trạm đang mở.
- `worker/index.ts` (route `/station/*`, khai trong `run_worker_first`) thay meta title /
  description / Open Graph theo trạm trong `index.html` để link gửi qua Zalo, Messenger có
  preview đúng; slug sai → 301 về slug đúng, id không tồn tại → 404. HTML không cache.
- Tra trạm từ shard `seo-<gen>/<id % 32>.json` (~100 KB) do builder ghi lên R2 — parse cả base
  4 MB vượt hạn 10 ms CPU Free plan. Manifest chưa có `seo` (bản build cũ) thì vẫn mở app,
  chỉ thiếu preview.
- **Dữ liệu trạm là nội bộ:** trang `/station/*` gắn `noindex` (header `X-Robots-Tag` + thẻ meta),
  không JSON-LD; `/data/*` cũng `noindex` + `Disallow` trong robots.txt. `public/sitemap.xml`
  chỉ có trang chủ.

## Đánh giá & bình luận (`worker/reviews.ts`, D1)

Mỗi thiết bị một đánh giá (1–5 sao + bình luận ≤ 500 ký tự + biệt danh) mỗi trạm, sửa / xoá được. Ẩn danh: máy
sinh `deviceId` ngẫu nhiên (`tramsac.device`), gửi header `X-Device`; D1 chỉ lưu `SHA-256(REVIEW_PEPPER:deviceId)`.
Bài có 3 thiết bị báo cáo thì tự ẩn (tác giả vẫn thấy kèm nhãn). Lọc link / email / số điện thoại (422), giới hạn
`REVIEW_LIMIT` 5 lần ghi / phút / IP, Turnstile khi có secret. Schema: `migrations/0001_reviews.sql`.

| Endpoint | Việc |
|---|---|
| `GET /api/reviews/<entityId>[?before=<updatedAt>]` | Điểm TB, phân bố, bài của tôi, 20 bài mới nhất |
| `PUT /api/reviews/<entityId>` | Viết / sửa bài của tôi `{ rating, body, nickname, turnstile? }` |
| `DELETE /api/reviews/<entityId>` | Xoá bài của tôi |
| `POST /api/reviews/report/<id>` | Báo cáo `{ turnstile? }` |
| `GET /api/admin/reviews?hidden=1\|2\|all` | Bài bị ẩn (1 tự ẩn, 2 admin ẩn) / tất cả — `Authorization: Bearer <ADMIN_TOKEN>` |
| `POST /api/admin/reviews/<id>` | `{ "hidden": 0 }` hiện lại (xoá báo cáo cũ) / `{ "hidden": 2 }` ẩn |
| `DELETE /api/admin/reviews/<id>` | Xoá hẳn |

**Bật trên production (một lần):**

```bash
# Token CLOUDFLARE_API_TOKEN cần quyền D1:Edit (hoặc `npx wrangler login`).
npx wrangler d1 create tramsac-reviews          # đã tạo 2026-11-17 (id trong wrangler.jsonc)
npx wrangler d1 migrations apply tramsac-reviews --remote
npx wrangler secret put REVIEW_PEPPER           # chuỗi ngẫu nhiên dài, ĐỪNG đổi sau này (đổi = mất quyền sửa bài cũ)
npx wrangler secret put ADMIN_TOKEN
# Turnstile (khuyên bật): dashboard Cloudflare → Turnstile → Add widget, hostname charging.cangao.asia.
npx wrangler secret put TURNSTILE_SECRET        # Secret key
npm run deploy                                  # site key nằm trong .env.production (công khai)
```

Chưa có `TURNSTILE_SECRET` thì Worker không bắt token (chỉ còn rate limit + lọc nội dung). Có secret mà build thiếu
`VITE_TURNSTILE_SITEKEY` thì mọi lần ghi bị 403 — đặt cả hai. Local: chép `.dev.vars.example` thành `.dev.vars`,
`npx wrangler d1 migrations apply tramsac-reviews --local`, `npx wrangler dev --local`.

Duyệt bài bị báo cáo:

```bash
curl -H "Authorization: Bearer $ADMIN_TOKEN" https://charging.cangao.asia/api/admin/reviews?hidden=1
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
  --data '{"hidden":0}' https://charging.cangao.asia/api/admin/reviews/<id>
```

### Hạn chế đã biết: "mỗi thiết bị một đánh giá" chưa chặt

Hiện **không dựa vào IP**: duy nhất theo `UNIQUE (station_id, device_hash)`, với "thiết bị" = mã ngẫu nhiên trong
localStorage (`tramsac.device`). IP chỉ dùng tạm cho rate limit (`REVIEW_LIMIT` 5 ghi / `API_LIMIT` 30 đọc mỗi phút)
và gửi kèm khi xác minh Turnstile — không lưu vào D1. Chốt giữ như vậy (2026-11-17), khắc phục khi có dấu hiệu bị
dìm / thổi điểm.

**Lỗ hổng:** tab ẩn danh, xoá dữ liệu trang, trình duyệt khác, PWA trên iOS (localStorage tách khỏi Safari) → mã
thiết bị mới → đánh giá thêm cho cùng trạm. Turnstile chỉ chặn bot, không chặn người làm tay.

**Các hướng đã cân nhắc** (chi tiết lý do trong lịch sử thảo luận khi làm 0.10.0):

| Hướng | Được | Vướng |
|---|---|---|
| Chặn cứng N bài / IP / trạm / 30 ngày | Chặn người vô tình đánh giá lại trên cùng mạng | CGNAT 4G và wifi công cộng tại trạm → chặn nhầm đúng người đang ở trạm; máy bay / đổi mạng / IPv6 / VPN là lách; IP là dữ liệu cá nhân (NĐ 13/2023) — phải HMAC có pepper (IPv4 băm thường dò ngược được), cron xoá sau 30 ngày; phải đếm theo nhật ký tạo bài (không thì xoá rồi viết lại là lách) |
| FingerprintJS mã nguồn mở (v5, MIT) | Miễn phí, chạy ở trình duyệt | Chính xác ~40–60%: iPhone cùng đời trùng mã → chặn nhầm; mã sinh ở client nên tự sửa được; chỉ đáng làm tín hiệu phụ |
| Fingerprint Pro (trả phí) | Nhận ra ẩn danh / xoá dữ liệu, server xác minh, ~99,5% (hãng công bố) | ~99 USD / tháng / 20k lượt (giá 2026, kiểm lại); phụ thuộc dịch vụ ngoài; là công nghệ theo dõi — cần ghi vào chính sách riêng tư, có thể phải xin đồng ý |
| Đăng nhập (Google / Zalo) | Thật sự mỗi người một bài | Làm OAuth + phiên; người dùng ngại đăng nhập |

**Đề xuất khi cần làm:** bước đầu **không chặn mà gộp khi tính điểm** — lưu `HMAC(pepper, IP hoặc tiền tố IPv6 /64)`
(xoá sau 30 ngày) cho mỗi bài; điểm trung bình tính các bài trùng mạng của cùng trạm là một (bình luận vẫn hiện đủ);
`/api/admin/reviews` thêm lọc "nhiều bài từ cùng mạng". Cần chắc chắn mỗi người một bài thì chuyển sang đăng nhập
(hoặc Fingerprint Pro nếu chấp nhận chi phí). Kiểm tra định kỳ: `GET /api/admin/reviews?hidden=all`.

## Chạy local

```bash
npm install
npm run dev        # http://localhost:5173 — /data/* proxy sang https://charging.cangao.asia
npm run build      # ra thư mục dist/
```

## Kiểm tra

```bash
npm run typecheck  # tsc cho src/ + worker/ (workers-types, không DOM) + builder/ (.mjs, @ts-check)
npm test           # Vitest, logic thuần (env node) — script đã cố định --maxWorkers=2
```

Luôn chạy test với **tối đa 2 worker** (`npm test` / `npm run test:watch` đã gắn sẵn
`--maxWorkers=2`; gọi `npx vitest` trực tiếp thì tự thêm) — chạy full core làm treo máy.
CI (`.github/workflows/ci.yml`) chạy typecheck + test + build trên mỗi push / PR vào `main`.
Test nằm cạnh file (`*.test.ts`); test chưa phủ hook / component React.

## Cấu trúc mã

```
src/
  App.tsx            ghép trạng thái + bảng; logic tách ra src/app/
  app/               useUrlSync (deep link trạm / hành trình / sao lưu, URL + tiêu đề tab),
                     useTripPlan (kế hoạch sạc + lớp tuyến), useSheets (cờ mở bảng), MapChips
  map/               MapView (vòng đời MapLibre), layers.ts (nguồn / lớp / sự kiện / ảnh ghim), pins.ts
  ui/                các bảng (AppSheet = khung chung), StationRow, useQrCanvas (QR / chép / nháy)
  components/ui/     primitive shadcn (dialog, drawer, responsive-dialog, …)
  data/              miền + hook: stations, groups, trip (mạng) / here (đọc body HERE) / tripTypes /
                     routeCorridor / chargePlan / battery (thuần) + useTrip / useBattery / useSettings…
                     format.ts = định dạng file R2 dùng chung builder ↔ Worker ↔ client
  lib/               storage (localStorage an toàn), http (fetchJson + HttpError), geo (GeoPoint,
                     distanceKm, getPosition), text (bỏ dấu, base64url), format, mapsLink, stationUrl…
worker/              index.ts (bảng ROUTES + guard), http.ts (json / fail / sameSite / checkGuard),
                     manifest.ts (cache manifest + tra shard SEO), api / locator / evcs / reviews
builder/             ETL Node thuần (.mjs, @ts-check), check.mjs chặn upload bản build hỏng
```

Quy ước: `localStorage` chỉ qua `src/lib/storage.ts`, `fetch` JSON chỉ qua `src/lib/http.ts`,
`navigator.geolocation` chỉ qua `src/lib/geo.ts` (bản đồ theo dõi vị trí bằng GeolocateControl).
Module thuần trong `src/data/` không import React — hook để file `use*.ts` riêng.

Thử cả Worker (`/data/*` từ R2 giả lập + preview `/station/*`):

```bash
node builder/run-local.mjs                       # sinh builder/out/
# nạp builder/out vào R2 local: npx wrangler r2 object put tramsac-data/<file> --file=builder/out/<file> --local
npm run build && npx wrangler dev --local        # http://127.0.0.1:8787
# hoặc: DATA_ORIGIN=http://127.0.0.1:8787 npm run dev
```

## API proxy HERE (`worker/api.ts`)

Trạm dọc đường cần tính tuyến (HERE Routing v8) và đoán toạ độ từ tên (HERE geocode). Key nằm
ở Worker, không xuống client:

| Endpoint | Việc |
|---|---|
| `GET /api/route?stops=lat,lng;lat,lng[!p][;…]&alt=0..2&avoid=toll,highway,ferry` | HERE Routing v8 (`polyline,summary` + spans `length,functionalClass`), 2–22 điểm; `!p` = via `passThrough`; `alt` (tuyến khác) chỉ khi không có điểm giữa |
| `GET /api/geocode?q=…[&at=lat,lng]` | HERE discover (có `at`) / geocode trong VN |
| `GET /api/revgeocode?at=lat,lng` | Tên điểm từ toạ độ |
| `GET /api/maps-link?url=<maps.app.goo.gl/…>` | Mở link rút gọn, trả `{ url }` thuộc `google.*/maps` hoặc `maps.google.*/` |
| `GET /api/drive?from=lat,lng&to=lat,lng` | Quãng đường lái xe thật tới trạm đang mở (`return=summary`), 1 lượt Routing Car |

## Số cổng trống thời gian thực (`worker/evcs.ts`)

Port `EvcsApi` / `EvcsHistory` của app Android. `charging_status` của VinFast trễ 1–2 giờ; EVCS.VN
trả số cổng trống theo từng mức kW gần như tức thời. `storeId` VinFast (`C.HNO1129`) = locationId
của EVCS. Khách vãng lai, không cần đăng nhập.

| Endpoint | Việc | Cache (Cache API, dùng chung) |
|---|---|---|
| `GET /api/live/<storeId>` | Token (POST trang trạm, `X-Partial: user`) → POST `/charging`: `ports` ("60kW trống 7/10 cổng"), `chargingKw`, `maintPorts`, `depotMaint`, `ticker` | 60 s |
| `GET /api/live-history/<storeId>` | socket.io qua WebSocket `www2.evcs.vn`: `history_data` + `history_kw_data` 24h, ghép bằng cắt chuỗi | 5 phút |

- Chỉ gọi `/live` + `/live-history` khi người dùng MỞ một trạm (không quét nền, không huy hiệu trên
  ghim). EVCS tự cache ~5 phút và chặn nhịp — gọi dày hơn vô ích.
- EVCS (Cloudflare) chặn `/charging` trên `evcs.vn` và `www2` khi gọi từ Worker (403) nên Worker gọi qua
  `www1.evcs.vn` (token vẫn xin ở `evcs.vn`). Trình duyệt không gọi thẳng được: `/charging` đòi `Referer`
  thuộc `evcs.vn`. Vẫn bị chặn thì bảng trạm ước tính cổng trống từ điểm cuối lịch sử 24h (dùng khi điểm
  cuối ≤ 3 giờ — EVCS chỉ ghi điểm khi số xe đổi).
- 403 trả ngay, không thử lại. Lỗi tạm khác (503, trả HTML) thử lại 2 lần (700 ms, 1,8 s); token hết hạn trên socket (`44`) xin lại một lần.
- Dự báo "xe sắp sạc xong" (`ticker`) hiện bị khoá cho khách vãng lai (cần EVCS Go) — client vẫn
  đọc nếu có.

- Body HERE trả **nguyên** (stream, không parse) để dưới hạn 10 ms CPU; client tự giải mã.
- Chỉ nhận request cùng origin (`Sec-Fetch-Site` / `Origin` / `Referer`) + rate limit 30 request /
  60 s theo IP (binding `API_LIMIT`). Chưa đặt key thì 3 endpoint HERE trả 503.
- Secret: `npx wrangler secret put HERE_API_KEY`. Local: chép `.dev.vars.example` → `.dev.vars`.

## Deploy

```bash
npm run deploy     # = npm run build && wrangler deploy
```

`wrangler.jsonc`: Worker `tramsac`, static assets từ `dist/` (SPA fallback), R2 `tramsac-data`,
custom domain `charging.cangao.asia`. `public/_headers`: asset có hash cache vĩnh viễn.

## Pipeline dữ liệu (precompute trên Cloudflare)

Dữ liệu trạm được **tính sẵn ở server** rồi CDN qua Cloudflare, client chỉ tải và dùng.

### Quy tắc lấy version mới nhất

VinFast tự công bố con trỏ "latest" ở CDN:

```
GET https://static-cms-prod.vinfastauto.com/locators/locators-meta.json
→ {"generation":2785,"count":70553,"full":"locators-2785.json.gz","sc":"locators-sc-2785.json.gz"}
```

- `generation` tăng dần → so với gen đã build, khác thì rebuild.
- `full` = tên snapshot đầy đủ → tải `{CDN}/{full}` (~6MB gz → ~72MB JSON, lọc `type=2444`).
- `count` = tổng locator **mọi loại**. `sc` = ~1.400 showroom / xưởng dịch vụ (không có trạm sạc) — không dùng.
- Trạng thái trạm nằm ngay trong snapshot: `charging_status` (`ACTIVE`, `BUSY`, `INACTIVE`=bảo trì,
  `UNAVAILABLE`=chưa khai trương, `OUTOFSERVICE`), khớp `extra_data.depot_status` của `get-locator`.

### Kiến trúc hiện tại — GitHub Action → R2 → Worker

Build nặng (parse 72MB snapshot + 35MB KML) **không chạy được trong Workers Free plan**
(giới hạn 10ms CPU/invocation), nên ETL chạy ở **GitHub Action** (CI Node đầy đủ, không
dính 10ms), kết quả đẩy vào **R2** rồi Worker phục vụ.

```
GitHub Action (.github/workflows/build-data.yml), cron 0 19 * * * (02:00 VN):
  node builder/run-local.mjs
    1. GET locators-meta.json → generation
    2. STREAM snapshot + 2 KML My Maps (streaming, không load nguyên khối)
    3. Lọc type=2444, trộn enrich theo toạ độ (lệch → để trống), charging_status → cột status
    4. ghi builder/out/{base,power}-{gen}-{hash}.json, seo-{gen}/*.json (preview /station), manifest.json
  node builder/check.mjs   (< 20.000 trạm / < 50% có số cổng / tụt > 5% so bản đang chạy → dừng)
  → wrangler r2 object put … (JSON THÔ, manifest đẩy sau cùng)
R2 "tramsac-data" → Worker (worker/index.ts) phục vụ /data/* → Cloudflare auto-nén (zstd/gzip)
```

`base` v3: `[id, storeId, name, address, lat, lng, flags, availableDate, status]`, `status` 0 hoạt
động / 1 bảo trì / 2 ngừng / 3 chưa khai trương (`BUSY` gộp vào 0 — build chỉ chạy mỗi ngày). Client
đọc base v2 cũ (8 cột) thì coi mọi trạm là hoạt động.

Client: `GET /data/manifest.json` (con trỏ latest) → `base-{gen}-{hash}` (render ngay) →
`power-{gen}-{hash}` (lười, bật lọc công suất + hiện số cổng). Tên file mang generation **và** 8 ký tự
hash nội dung nên cache vĩnh viễn được: chỉ My Maps đổi trong ngày (generation VinFast giữ nguyên) cũng
ra tên mới, không bao giờ ghi đè file đang cache `immutable`. **Lưu R2 dạng JSON thô** — Cloudflare tự nén trên đường
truyền; không tự gzip vì Workers runtime strip `Content-Encoding` set thủ công.

Enrich từ **Google My Maps** (2 KML public): `Cổng sạc` → số cổng + kW + DC/AC. Ghép theo
toạ độ (làm tròn ~11m), phủ ~89%. Streaming parser ở `builder/lib/`.

**GitHub Action cần 2 secret** (repo → Settings → Secrets → Actions):
`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (token quyền R2 Edit). Chạy tay: tab
Actions → "Build station data" → Run workflow.

**Chi tiết trạm lúc mở** — `GET /api/station/<entityId>` (`worker/locator.ts`): Worker proxy
`get-locator/{entityId}` của VinFast (cần UA trình duyệt; 403 thì lấy cookie `__cf_bm` rồi thử
lại một lần), rút gọn còn ảnh thật, connector (kW, AC/DC, chuẩn đầu sạc), 24/7 / giờ mở cửa,
đặt trước, hotline, `depot_status`; cache edge 6h (lỗi 60s). Client (`useStationDetail`) CHỈ gọi
khi người dùng chọn một trạm — không crawl hàng loạt. Connector VinFast được ưu tiên hơn My Maps.

### Phương án dự phòng tương lai — Cloudflare Workflows (nếu lên Workers Paid)

Nếu dữ liệu phình to vượt **CPU/128MB RAM của một Worker invocation** (streaming không
còn đủ), chuyển builder sang **Cloudflare Workflows** — chia pipeline thành các bước bền
(durable steps), mỗi bước một invocation riêng với ngân sách RAM/CPU riêng, tự retry:

1. `checkMeta` — đọc `locators-meta.json`, so gen; chưa đổi thì kết thúc sớm.
2. `fetchSnapshot` — tải + lọc `type=2444` → ghi file tạm ra R2 (staging).
3. `fetchKml` — tải + parse 2 KML → ghi index toạ độ→công suất ra R2 (staging).
4. `merge` — đọc staging, trộn enrich, ghi `base/power/manifest` ra R2 (bản chính).
5. `cleanup` — xoá staging, cập nhật con trỏ gen đã build.

Ưu điểm: mỗi bước retry độc lập, không mất tiến độ khi lỗi mạng; vượt được giới hạn một
invocation vì state nằm ở R2 giữa các bước. Giữ nguyên cấu trúc output (`base/power/manifest`)
nên **client không phải đổi gì**. Kích hoạt khi một Worker streaming bắt đầu chạm trần.

## Lộ trình tiếp theo

- **Phase 2:** ~~chi tiết trạm từ `get-locator` qua Worker proxy~~ (xong); status refresh +
  EVCS real-time.
- **Phase 3:** chỉ đường, ~~PWA offline~~ (xong 0.14.0), ~~chia sẻ link trạm~~ (xong).
- **Đánh giá:** siết "mỗi thiết bị một đánh giá" — xem "Hạn chế đã biết" trong mục Đánh giá & bình luận.
- **Tiện ích quanh trạm** (cà phê, WC…): đã bỏ ở 0.10.0 vì Overpass công cộng chặn client tự động (406) và chập
  chờn. Nếu làm lại: tính sẵn từ bản OSM Việt Nam (Geofabrik) trong GitHub Action → shard R2, hoặc HERE Browse.
