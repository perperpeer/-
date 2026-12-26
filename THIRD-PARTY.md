# 随包附带的第三方组件

这些文件与 `index.html` 一起平铺在仓库根目录，由本项目直接以 `<script>` 加载，**无需安装、无需联网**（本地 `file://` 打开时 PDF worker 例外，见 README）。均为官方发布版本，未做修改。

| 文件 | 项目 | 版本 | 许可证 | 来源 |
| --- | --- | --- | --- | --- |
| `pdf.min.js` | Mozilla PDF.js | 3.11.174 | Apache-2.0 | https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js |
| `pdf.worker.min.js` | Mozilla PDF.js | 3.11.174 | Apache-2.0 | https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js |
| `mammoth.browser.min.js` | mammoth.js | 1.6.0 | BSD-2-Clause | https://cdn.jsdelivr.net/npm/mammoth@1.6.0/mammoth.browser.min.js |

- PDF.js 项目：https://github.com/mozilla/pdf.js （Apache License 2.0 全文见 https://www.apache.org/licenses/LICENSE-2.0）
- mammoth.js 项目：https://github.com/mwilliamson/mammoth.js （BSD-2-Clause 全文见其仓库 LICENSE）

## 按需从 CDN 加载（未随包附带）

| 组件 | 用途 | 地址 | 许可证 |
| --- | --- | --- | --- |
| Tesseract.js 5 | 图片截图 OCR | `https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js`（语言包与 core 由组件自行从默认 CDN 获取） | Apache-2.0 |

Tesseract.js 体积与语言数据较大，未打包进仓库；只有上传图片时才会加载。未联网或未使用图片功能时不影响任何其它功能。
