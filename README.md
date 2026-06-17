# 俄语学伴 — 部署说明

## 本地开发

```bash
# 1. 安装 Vercel CLI
npm i -g vercel

# 2. 进入项目目录
cd russian-app-vercel

# 3. 复制环境变量文件并填入 API Key
cp .env.example .env

# 4. 启动本地开发服务器
vercel dev
```

## 部署到 Vercel

### 方式一：Vercel CLI
```bash
cd russian-app-vercel
vercel --prod
```

### 方式二：Vercel Dashboard（推荐）

1. 登录 [vercel.com](https://vercel.com)
2. 点击 **New Project** → 导入此项目目录
3. **Framework Preset** 选择 `Other`
4. **Root Directory** 保持默认
5. 在 **Environment Variables** 中添加：
   - Key: `DEEPSEEK_API_KEY`
   - Value: `your-deepseek-api-key`
6. 点击 **Deploy**

## 项目结构

```
russian-app-vercel/
├── api/
│   └── translate.js       # Serverless 翻译 API（接入 DeepSeek）
├── public/
│   ├── index.html          # 前端入口
│   └── assets/
│       ├── api.js          # API 服务层（含硬编码示例数据降级）
│       └── app.js          # UI 渲染引擎（组件化）
├── .env.example            # 环境变量模板
├── vercel.json             # Vercel 配置
├── package.json
└── README.md
```

## 环境变量

| 变量名 | 说明 | 必填 |
|--------|------|------|
| `DEEPSEEK_API_KEY` | DeepSeek API 密钥 | 是 |

## 关键设计

- **Serverless 函数**：所有翻译请求通过 `/api/translate` 处理，API Key 仅存于服务端环境变量
- **冷启动预设**：每个页面首次加载时展示硬编码示例数据（`api.js` 中 `SAMPLE_WORD` / `SAMPLE_SENTENCE` 等）
- **API 降级**：网络异常时自动降级到示例数据，并 Toast 提示用户
- **加载状态**：按钮禁用 + 旋转 spinner
- **错误提示**：完整中文错误信息
