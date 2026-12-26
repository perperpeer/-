# 专八星标词汇 · 标注与查询

一个**纯静态单页工具**：内置 4028 条「英语专业星标八级词汇」，把文章里的重点词自动高亮，点击即看音标、词性、中文释义与搭配。可上传 TXT / MD / DOCX / PDF / 图片截图，可选接入 AI 接口做语境详解。

- 无后端、无构建、无需安装任何环境或依赖，打开 `index.html` 即用
- 词表已嵌入网页，查词与标注**完全离线**，文章不上传
- 可直接作为 GitHub 仓库内容上传，用 GitHub Pages 免费发布成网址

---

## 一、快速开始

### 方式 A：本地双击使用（零安装）

下载/解压后，双击 `index.html`，浏览器打开即可。

- 立刻可用：查词、收藏、粘贴文本标注、TXT/MD/HTML/CSV 上传、导出
- DOCX / PDF：解析组件已随包附带，本地双击时 PDF 的 worker 需联网加载一次
- 图片截图 OCR：首次需联网加载识别组件与语言包

### 方式 B：上传到 GitHub 并开启 Pages（推荐）

1. 在 GitHub 新建仓库（例如 `tem8-vocab-marker`），**不要**勾选初始化 README（避免冲突）。
2. 把本目录**里面的 12 个文件**上传到仓库根目录。所有文件已平铺，没有子文件夹、也没有 zip：
   - 网页上传（最简单）：仓库 → `Add file` → `Upload files`，打开本目录全选所有文件（`Ctrl/Cmd + A`），一起拖进上传区，确认文件列表里能看到 `index.html`、`vocab.js`、`app.js` 等，再点 `Commit changes`；
   - 或把整个 `vocab-marker` 文件夹拖进上传区（Chrome/Edge 支持），内容会作为仓库根目录文件；
   - 或用 git：`git init && git add . && git commit -m "init" && git remote add origin <仓库地址> && git push -u origin main`；
   - 或用 GitHub Desktop：`Add local repository` 选择本目录后 Publish。
3. 仓库 → `Settings` → `Pages` → `Build and deployment` → Source 选 `Deploy from a branch`，分支选 `main`、目录选 `/ (root)` → Save。
4. 约 1 分钟后访问 `https://<用户名>.github.io/<仓库名>/`，即为在线版；手机浏览器同样可用。

> **不要上传 zip 压缩包**：GitHub 不会自动解压，仓库里只有 zip 时 Pages 找不到 `index.html`。必须上传散文件。
> `.nojekyll` 已包含，用于让 GitHub Pages 跳过 Jekyll 处理、直接托管静态文件。仓库设为 Public 才能免费使用 Pages。

---

## 二、功能与用法

| 功能 | 操作 |
| --- | --- |
| 放入文章 | 拖入文件到虚线框 / 点框选文件（可多选）/ 直接在文本框粘贴 |
| 开始标注 | 点「开始标注」（或 `Ctrl/Cmd + Enter`）；不确定效果可先点「载入示例」 |
| 查看释义 | 点文中高亮词或右侧命中词，弹出音标、词性、释义、搭配；`Esc` 关闭 |
| 收藏 | 释义卡片里点 ☆；「收藏」页查看、导出；只存当前浏览器 |
| 查词 | 「查词」页支持英文拼写、前缀、中文释义搜索；「随机一词」可当抽背卡 |
| 显示调整 | 高亮开关、仅看命中句、字号、命中词排序、只看收藏 |
| 导出 | 自包含 HTML（保留高亮 + 词汇表）、Markdown、TXT、命中词 CSV、复制标注结果 |
| AI 讲解笔记 | 启用 API 后，结果区出现「AI 讲解笔记」，生成中文学习笔记并可下载 Markdown |

### 支持的文件格式

| 类型 | 说明 |
| --- | --- |
| `.txt .md .markdown .csv .log .html .htm` | 浏览器本地读取，完全离线；HTML 会自动去标签 |
| `.docx` | 用随包附带的 `mammoth` 提取正文文字（旧版 `.doc` 不支持，请先另存为 `.docx`） |
| `.pdf` | 用随包附带的 PDF.js 提取文字层；**扫描版/图片型 PDF 无文字层**，请另存为图片后按截图上传 |
| `.png .jpg .jpeg .webp .bmp .gif` | 截图/照片走 OCR 识别，识别出的文字自动填入文本框，再点「开始标注」 |

多个文件会依次提取并合并到文本框，每段前有 `【文件名】` 标记。

### 匹配规则

- 内置 4028 条词条、4105 个词形（英美拼写变体如 `anaemia/anemia`、`centralise/centralize`，可选词尾如 `cyclic(al)`，以及 `ad hoc`、`bona fide`、`à la carte` 等短语）。
- 默认开启「识别词形变化」：`abated / abating` → `abate`，`abbreviations` → `abbreviation`，`acquiesced` → `acquiesce`，并支持 `-ly / -ness / -er / -est` 等常见派生。
- 大小写、重音符号不敏感（`à la carte` 可匹配 `a la carte`）；原文大小写与排版保持不变。
- 可在设置里关闭词形识别、调整最短匹配词长（默认 3）。

### 可选：AI 接口（默认关闭）

「设置」→「可选：AI 接口」，启用后填写 OpenAI 兼容服务信息：

| 项 | 说明 |
| --- | --- |
| 服务商预设 | DeepSeek / OpenAI / Moonshot(Kimi) / 智谱 GLM / 自定义，选中后自动填 Base URL 与模型名 |
| Base URL | 如 `https://api.deepseek.com/v1`，程序会自动拼 `/chat/completions` |
| API Key | 默认只存活在当前页面内存；勾选「记住 Key」才写入本机浏览器 localStorage |
| 模型名 | 如 `deepseek-chat`、`gpt-4o-mini` |
| 测试连接 | 发一条极短消息验证配置 |

启用后可用两处能力：释义卡里的「AI 详解」（带所在句子做语境讲解），以及整篇「AI 讲解笔记」。

**注意**：密钥由浏览器直连服务商，本项目不代理、不收集任何数据；不要把 Key 写进仓库文件。部分服务商未开放浏览器跨域调用（CORS），若控制台报 CORS 错误，请改用支持跨域的服务商或只使用离线功能。

---

## 三、目录结构

全部文件平铺在仓库根目录，**无子文件夹**，方便 GitHub 网页一次性全选上传：

```
├── index.html                 页面结构（入口，Pages 靠它识别）
├── style.css                  样式（浅/深色、打印样式）
├── app.js                     全部交互逻辑（无框架）
├── vocab.js                   内嵌词表：window.VOCAB_DATA（4028 条）
├── source-vocab.txt           原始词表备份，便于核对
├── pdf.min.js                 PDF.js（随包附带）
├── pdf.worker.min.js          PDF.js worker（随包附带）
├── mammoth.browser.min.js     DOCX 解析（随包附带）
├── build_vocab.py             可选：更换词表时重新生成 vocab.js
├── THIRD-PARTY.md             第三方组件与许可
├── .nojekyll                  让 GitHub Pages 跳过 Jekyll
└── README.md                  本说明
```

### 更换 / 更新词表（可选，使用网页不需要）

```bash
python build_vocab.py <新词表txt路径>
```

脚本按 `单词 [音标] 词性. 释义 || 搭配` 的格式解析，处理英美拼写变体、括号可选词尾与同形异义词编号，覆盖写入 `vocab.js`。

---

## 四、隐私与数据流向

| 数据 | 存放位置 |
| --- | --- |
| 词表 | 仓库 `vocab.js`，随页面加载进浏览器内存 |
| 上传的文章/截图 | 只在当前浏览器内解析，不上传服务器、不写入云端 |
| 收藏、设置 | 当前浏览器 localStorage（`vm_stars`、`vm_settings`） |
| API 请求（仅启用 AI 时） | 浏览器直连你填写的服务商，发送命中的词与文章片段 |

---

## 五、常见问题

**Q：双击打开和 GitHub Pages 有什么区别？**
Pages（http/https）下 PDF worker 走同仓库根目录的 `pdf.worker.min.js`，最稳定；本地 `file://` 下浏览器禁止本地 Worker，PDF worker 会从 CDN 兜底加载，因此需要联网一次。其余功能一致。

**Q：图片 OCR 为什么第一次比较慢？**
首次需下载 Tesseract.js 组件与英文语言包（数十 MB），之后浏览器会缓存。截图清晰、文字横排、英文为主时识别最好；「设置 → 图片 OCR」可切换「英文 + 简体中文」。

**Q：PDF 上传后提示未提取到文字？**
多为扫描版 PDF。把页面另存为 PNG/JPG 后用图片上传走 OCR。

**Q：词表里的释义能改吗？**
能。改 `source-vocab.txt` 后用 `build_vocab.py` 重新生成 `vocab.js`；或直接编辑 `vocab.js` 中对应数组（格式：`[词形数组, 音标, 词性, 释义, 搭配]`）。

**Q：手机能用吗？**
能，页面自适应；PDF / DOCX / 图片均通过浏览器本地解析，大文件建议用电脑。

---

## 六、第三方组件与许可

详见 `THIRD-PARTY.md`。词表文本来自用户提供的《英语专业星标八级词汇》，仅用于个人学习查询；请自行确认使用权限。
