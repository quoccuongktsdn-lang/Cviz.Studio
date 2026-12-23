# Cviz Render

App render kiến trúc bằng AI cho CvizStudio, chạy trên Cloudflare, không cần cài gì trên máy.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/quoccuongktsdn-lang/Cviz.Studio)

## Đưa app lên web

1. Bấm nút ở trên và đăng nhập Cloudflare. Nhập `OWNER_EMAIL` là email chủ app, `MASTER_KEY` là một chuỗi ngẫu nhiên từ 30 ký tự.
2. Triển khai xong, mở app trong **Workers & Pages**, vào thẻ **Access**, bấm **Protect this Worker behind Access**, chọn **All traffic**, chọn **Email domain** và nhập đuôi email của team, ví dụ `gmail.com`. Trước bước này app khóa hoàn toàn.
3. Mở địa chỉ app, đăng nhập bằng email chủ app, vào **Model và khóa API** và bấm **Chạy thử mọi tính năng miễn phí**.
4. Vào **Thành viên** để cấp quyền cho từng email trong team.

Model và giá nằm trong `public/models.js`.
