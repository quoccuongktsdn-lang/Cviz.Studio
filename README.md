# Cviz Render

App render kiến trúc bằng AI cho CvizStudio và team. Bản chạy thật: https://cviz-render-app.quoccuongktsdn.workers.dev

## Công nghệ

- **Máy chủ:** Cloudflare Workers, JavaScript thuần (ES modules), không có bước build.
- **Lưu trữ:** D1 cho dự án, lịch sử, thành viên và ngân sách. KV cho ảnh, video và mô hình 3D.
- **Chạy nền:** Durable Object `Runner` và cron mỗi 2 phút.
- **Đăng nhập:** Cloudflare Access, app tự xác minh JWT rồi đối chiếu danh sách thành viên.
- **Giao diện:** HTML, CSS, JavaScript thuần. mediabunny ghép video, model-viewer xem 3D.
- **Google Flow:** không có API, nên app chỉ chuẩn bị ảnh và prompt rồi nhận ảnh về (trạng thái `waiting`).
- **Model AI:** Workers AI (miễn phí), Hugging Face, Google, fal.ai. Khóa nhập trong app và được mã hóa AES-GCM trước khi lưu.

## Cấu trúc

```
src/                 Máy chủ
  index.js           API, gọi model, ngân sách, chạy nền
  access.js          Xác minh đăng nhập Cloudflare Access
  keys.js            Mã hóa và lưu khóa API
  files.js           Kho file trên KV, bản ảnh gửi model, xóa file
  params.js          Kiểm tra seed và thiết lập lưu kèm mỗi lần chạy
  prompts.js         Lệnh cho model đọc ảnh và viết kịch bản
public/              Giao diện
  app.js             Toàn bộ màn hình và thao tác
  tools.js           Các chức năng bổ sung. Thêm chức năng ảnh mới ở đây
  prompts.js         Các chức năng gốc, nhóm menu, cách ghép prompt
  models.js          Danh sách model và đơn giá
  images.js          Giữ nguyên ảnh gốc khi tải lên, lưu canvas không mất dữ liệu
  restore.js         Lưu và mở lại thiết lập của một lần render
  merge.js pbr.js pano.js samples.js   Ghép video, map PBR, xem 360, ảnh mẫu
dev/local.js         Chỉ dùng khi chạy trên máy
dev/mock.js          Chạy trên máy với AI giả lập, không tốn lượt
test/                Kiểm tra tự động
wrangler.jsonc       Cấu hình bản chạy thật
wrangler.dev.jsonc   Cấu hình chạy trên máy
```

## Chạy trên máy

Cần Node.js 22 trở lên và tài khoản Cloudflare.

```
npm ci
npx wrangler login
npm run dev
```

Mở http://localhost:8787. Bản này tự đăng nhập với vai trò chủ app và dùng dữ liệu riêng trên máy. Model miễn phí vẫn chạy trên Cloudflare nên có trừ vào lượt trong ngày.

Muốn thử thao tác mà không tốn lượt, dùng AI giả lập (ảnh ra chỉ là ô màu):

```
npm run dev:mock
npm test
```

## Deploy

Đẩy lên nhánh `main` là Cloudflare tự deploy, khoảng 1 đến 2 phút:

```
git push origin main
```

Kho phải nối với Worker trong Workers Builds. Nên dùng cách này, vì `npm run deploy` từ máy có thể khiến bản chạy thật khác với GitHub.

`OWNER_EMAIL` nằm trong bảng điều khiển Cloudflare, mục Settings của Worker, không nằm trong kho mã. `MASTER_KEY` không bắt buộc: thiếu thì app tự tạo. Đừng thêm hoặc đổi khi đã lưu khóa API, vì các khóa cũ sẽ không đọc được nữa.

## Thêm người vào team

1. Cloudflare Zero Trust, Access, mở ứng dụng của app và thêm đúng email người đó vào policy.
2. Trong app, mở **Thành viên** và thêm cùng email.

## Cài lên điện thoại

Mở địa chỉ app bằng Chrome trên Android, đăng nhập, bấm **Cài app** (hoặc menu ⋮, **Thêm vào màn hình chính**). Trên iPhone dùng Safari, nút Chia sẻ, **Thêm vào MH chính**. App cài kiểu này luôn dùng bản mới nhất, không cần cập nhật tay.
