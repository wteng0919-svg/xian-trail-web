<div align="center">

# 寻迹长安

**西安沉浸式旅游地图 · Vue 3 + MapLibre GL**

把 306 个景点、地铁线网、区县边界和一份 AI 生成的行程，装进一张可以随手拖动的地图里。

[![在线体验](https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E4%BD%93%E9%AA%8C-xjca.wteng0919.cn-9d2f28?style=flat-square)](https://xjca.wteng0919.cn)
[![API](https://img.shields.io/badge/API-api.wteng0919.cn-3f6b5c?style=flat-square)](https://api.wteng0919.cn/docs)
[![Vue](https://img.shields.io/badge/Vue-3.5-42b883?style=flat-square&logo=vue.js&logoColor=white)](https://vuejs.org/)
[![Vite](https://img.shields.io/badge/Vite-8-646cff?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![MapLibre](https://img.shields.io/badge/MapLibre_GL-6-295da5?style=flat-square)](https://maplibre.org/)
[![Turf](https://img.shields.io/badge/Turf.js-7-6c9a3f?style=flat-square)](https://turfjs.org/)
[![License](https://img.shields.io/badge/License-MIT-c9a227?style=flat-square)](#许可证)

[功能](#功能) · [界面](#界面) · [线上部署](#线上部署) · [快速开始](#快速开始) · [项目结构](#项目结构) · [设计取舍](#设计取舍) · [接口](#与后端对接)

</div>

---

> **当前版本：`v2 · AI`** —— 侧栏底部有这枚标记，看不到它说明你打开的是旧构建或旧缓存。

![寻迹长安 · AI 行程](docs/drawer.png)

---

## 这是什么

一个**只做前端**的旅游地图应用。所有景点、行程、筛选数据都来自配套的 FastAPI + PostGIS 服务，前端不持有任何业务数据。

它解决三件具体的事：

1. **找** —— 306 个景点按 10 类、14 个区县、评分、热度筛，地图实时跟随；
2. **排** —— 选好天数和偏好，AI 挑点、算法排路，生成一份带时间轴的行程；
3. **带走** —— 行程可以在地图上增删点位、一键复制成 Markdown、导出成 PNG、或生成分享链接。

---

## 功能

| 模块 | 能力 |
|---|---|
| **探索** | 关键词搜索 · 10 类分类筛选 · 最低评分 · 热度/评分排序 · 地图聚合 |
| **图层** | 地铁线网（260 站）· 区县 POI 密度填色 · 热度图 · 地名标签 |
| **工具** | 测距 · 测面积 · 定位 · 复位 · 沉浸模式 · GeoJSON 拖拽导入 |
| **AI 行程** | 天数 / 起点 / 住宿 / 偏好 / 预算 / 必去 → 生成 · 地图连线 + 编号标记 · 右侧抽屉时间轴 |
| **编辑** | 抽屉内删点 · 左侧列表「+」加点 · 一键空间重排 · 冲突检测（>30 km 或排到 20:00 后告警） |
| **输出** | 复制 Markdown · 导出地图 PNG · 生成 `?trip_id=` 分享链接 |

---

## 界面

### 首屏：一句话就能开始

![首屏引导](docs/hero.png)

左侧是 AI 表单——天数、起点、住宿、偏好、预算、必去；地图中央是三个一键方案。

点「经典 2 日」，**不用填任何东西**，10 秒后就能看到一条完整路线。

### AI 行程：生成之后

![AI 行程抽屉](docs/drawer.png)

右侧抽屉按天分段时间轴：到达时间、停留时长、推荐理由；底部是当天花费与顺路美食。

地图上彩色虚线是当天路线，**灰色虚线是进出城**——从酒店或机场到当天首末站，一眼看出这一天的通勤成本。

### 数据层：区县分级与卫星底图

![区县分级](docs/districts.png)

切到卫星底图并打开「区县分级」，306 个景点在 14 个区县上的密度一目了然。

### 自己跑一遍

```bash
npm run dev
# 打开 http://localhost:5173/?demo=classic
```

`?demo=classic` 只在开发环境生效，会自动生成一份 2 日行程——抽屉滑出、连线铺开，省去手动点选。

> 侧栏顺序也调过：**AI 行程规划排在第一位**，数据看板、分类筛选和景点列表依次下移。

---

## 配色

整套 UI 用「纸、墨、朱砂、金」四个基调，避开常见的蓝紫渐变色卡。

| 色 | 值 | 用途 |
|---|---|---|
| 纸 | ![#f4ecdf](https://img.shields.io/badge/-f4ecdf-f4ecdf?style=flat-square) `#f4ecdf` | 背景、卡片底 |
| 墨 | ![#211d17](https://img.shields.io/badge/-211d17-211d17?style=flat-square) `#211d17` | 正文、标题 |
| 朱砂 | ![#9d2f28](https://img.shields.io/badge/-9d2f28-9d2f28?style=flat-square) `#9d2f28` | 主操作、强调 |
| 金 | ![#ad8749](https://img.shields.io/badge/-ad8749-ad8749?style=flat-square) `#ad8749` | 分隔、次级强调 |
| 松绿 | ![#3f6b5c](https://img.shields.io/badge/-3f6b5c-3f6b5c?style=flat-square) `#3f6b5c` | 状态正常、起点锚点 |

行程按天取色：`#2b6cb0` 蓝 → `#c2701c` 橙 → `#3f6b5c` 绿 → `#9d2f28` 红 → `#6b46c1` 紫，最多 7 天。
颜色集中定义在 `src/lib/itinerary.js` 的 `DAY_COLORS`。

---

## 线上部署

| 服务 | 地址 | 位置 |
|---|---|---|
| 前端 | **https://xjca.wteng0919.cn** | Vercel（Git 推送自动构建） |
| 后端 API | **https://api.wteng0919.cn** | 阿里云 ECS · Docker Compose |
| 接口文档 | https://api.wteng0919.cn/docs | Swagger UI |

```bash
curl https://api.wteng0919.cn/health
# {"status":"ok","db":"up"}
```

`/health` 会真的 `SELECT 1` 探一次库——它返回 `db: "up"`，说明 Nginx、Uvicorn、PostGIS 三段链路都是通的。

### 架构

```mermaid
flowchart TB
  B[浏览器]

  subgraph V[Vercel]
    F[静态站点 · 全球 CDN<br/>xjca.wteng0919.cn]
  end

  subgraph A[阿里云 ECS]
    N[Nginx · 443 / TLS]
    U[Uvicorn · FastAPI<br/>127.0.0.1:8000]
    P[(PostgreSQL 17<br/>PostGIS 3.5)]
  end

  D[DeepSeek API]

  B -->|HTML / JS / 瓦片| F
  B -->|/api/v1/*| N
  N --> U
  U --> P
  U -.->|挑点| D

  style F fill:#f4ecdf,stroke:#ad8749,color:#211d17
  style N fill:#ece0cd,stroke:#ad8749,color:#211d17
  style U fill:#3f6b5c,stroke:#2c4a40,color:#f4ecdf
  style P fill:#9d2f28,stroke:#7e241f,color:#f4ecdf
  style D fill:#6b46c1,stroke:#4c3191,color:#f4ecdf
  style B fill:#ffffff,stroke:#887d6c,color:#211d17
```

> 前端和后端分属两个域，**没有在同域下挂反向代理**——这样前端可以走 CDN、后端可以独立扩缩，代价是要显式配 CORS。

### 前后端分离踩过的两个点

**① CORS 必须精确到域名**

前后端不同源时，后端的 `allow_origins` 要包含 `https://xjca.wteng0919.cn`。
漏了的表现很有迷惑性：`curl` 一切正常、Postman 正常，**只有浏览器红字** `blocked by CORS policy`。

**② API 地址是构建期注入的**

Vite 的 `import.meta.env.VITE_API_BASE` 在 **build 时**被静态替换，不是运行时读环境变量。
改完必须在 Vercel 重新 Deploy，改完刷新页面是没用的。

### 前端（Vercel）

| 配置项 | 值 |
|---|---|
| Framework Preset | Vite |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Environment | `VITE_API_BASE=https://api.wteng0919.cn/api/v1` |

### 后端（阿里云 ECS）

```bash
docker compose up -d                  # api + postgis 两个容器
docker compose logs -f api            # 看启动日志
```

Nginx 只做一件事——把 443 转到本机 8000：

```nginx
server {
    server_name api.wteng0919.cn;

    location / {
        proxy_pass         http://127.0.0.1:8000;
        proxy_set_header   Host              $host;
        proxy_set_header   X-Real-IP         $remote_addr;
        proxy_set_header   X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto $scheme;
    }
}
```

```bash
certbot --nginx -d api.wteng0919.cn    # 签发 + 自动改写 443 配置
systemctl status certbot.timer         # 续期由这个 timer 负责
```

> 容器端口只绑 `127.0.0.1:8000`，数据库端口**不要**映射到公网。公网入口只有 Nginx 一个。

### 上线自检

- [x] `GET /health` → `{"status":"ok","db":"up"}`
- [x] 线上 `?demo=classic` 能生成行程（说明 CORS 与 API 地址都对）
- [x] HTTPS 证书有效、自动续期
- [x] `.env` 未进仓库（`DEEPSEEK_API_KEY` / `DATABASE_URL` 都只在服务器上）
- [ ] 接口限流——`/itinerary` 每次调用都会消耗 token，公网暴露需要考虑

---

## 快速开始

### 前置

- Node.js ≥ 20
- 一个跑起来的后端（默认 `http://127.0.0.1:8000`）

### 安装与运行

```bash
npm install
cp .env.example .env     # 可选；留空即走代理
npm run dev              # → http://localhost:5173
```

> 开发期前端请求 `/api/v1/**`，由 Vite 代理转发到 `127.0.0.1:8000`，**不触发 CORS**。
> 用 `localhost` 而不是 `127.0.0.1` 打开——Vite 默认只监听 IPv6 回环。

不想本地起后端？把 `.env` 改成直连线上：

```ini
VITE_API_BASE=https://api.wteng0919.cn/api/v1
```

### 构建

```bash
npm run build            # 产物在 dist/
npm run preview          # 本地预览构建结果
```

`predev` / `prebuild` 会先把 MapLibre 的 worker 拷到 `public/`，这是离线加载地图样式的前提。

---

## 项目结构

```
webgis-lab/
├─ index.html
├─ package.json
├─ vite.config.js          # 端口 5173 + /api 代理
├─ edgeone.json            # 部署配置（构建命令 / 产物目录）
├─ .env.example
├─ docs/                   # README 截图（1600px）
├─ public/
│  ├─ favicon.svg
│  └─ maplibre-gl-worker.js    # 由 scripts/ 生成，已 gitignore
├─ scripts/
│  └─ copy-maplibre-worker.mjs
└─ src/
   ├─ main.js
   ├─ App.vue               # 状态中枢：搜索 / 筛选 / 行程 / 抽屉
   ├─ style.css             # 全局样式（含设计 token）
   ├─ api/
   │  ├─ client.js          # axios 实例 + 响应拦截
   │  ├─ pois.js            # 所有后端调用的唯一出口
   │  └─ adapter.js         # 后端 JSON → 前端 UI 形状
   ├─ components/
   │  ├─ MapView.vue        # 地图、图层、标记、截图
   │  ├─ Sidebar.vue        # 左侧侧栏
   │  ├─ ItineraryPanel.vue # 行程表单
   │  └─ ItineraryDrawer.vue# 右侧行程抽屉
   ├─ data/                 # 仅两个本地底图数据
   │  ├─ xian_metro.geojson
   │  └─ xian_districts.geojson
   └─ lib/
      ├─ basemaps.js        # 底图清单与样式
      ├─ categories.js      # 10 类分类字典（颜色 / 名称）
      ├─ geo.js             # bbox / 转义 / 空集合
      ├─ spatialJoin.js     # 区县聚合
      ├─ itinerary.js       # 行程 → 地图要素（Catmull-Rom 平滑）
      ├─ itineraryText.js   # 行程 → Markdown / 时长统计
      └─ replan.js          # 距离告警 + 本地重排兜底
```

---

## 前端架构

### 请求链路

```mermaid
flowchart LR
  U[浏览器] -->|/api/v1/*| V[Vite 代理]
  V --> F[FastAPI]
  F --> P[(PostGIS)]
  F --> D[DeepSeek]

  style U fill:#f4ecdf,stroke:#ad8749,color:#211d17
  style V fill:#ece0cd,stroke:#ad8749,color:#211d17
  style F fill:#3f6b5c,stroke:#2c4a40,color:#f4ecdf
  style P fill:#9d2f28,stroke:#7e241f,color:#f4ecdf
  style D fill:#6b46c1,stroke:#4c3191,color:#f4ecdf
```

### 行程是怎么画上去的

```mermaid
flowchart TD
  A[表单提交] --> B[POST /itinerary]
  B --> C[ItineraryDrawer]
  B --> D[MapView.syncItinerary]

  D --> E[itineraryToMapData]
  E --> F[连线 FeatureCollection]
  E --> G[站点数组]

  F --> H[(itinerary-lines 图层)]
  G --> I[带序号 DOM Marker]

  D --> J[buildTransferFeatures]
  J --> K[(itinerary-transfer 虚线)]

  style A fill:#f4ecdf,stroke:#ad8749,color:#211d17
  style H fill:#2b6cb0,stroke:#1e4a78,color:#f4ecdf
  style I fill:#c2701c,stroke:#8a4d12,color:#f4ecdf
  style K fill:#8a7a5f,stroke:#5f5340,color:#f4ecdf
```

---

## 设计取舍

### 1. 适配层，而不是改组件

后端返回的 `properties.id` 是数据库整数主键；而前端 500 行组件里，`properties.id` 是地图要素的身份（`selectedId`、`:key`、`setFilter`）。

**在边界加一层 12 行的 `adapter.js`**，把 `id` 还原成高德 `source_id`，再另存 `poiId`：

```js
properties: { ...p, id: p.source_id, poiId: p.id }
```

改一处适配，胜过改四个文件。

### 2. 一条 source，按属性着色

行程每天早上一条线，天数是用户选的，**不能按天建图层**（否则要动态 addLayer / removeLayer）。

做法：所有天的 LineString 塞进同一个 GeoJSON source，每条带 `color` 属性，图层用 `['get','color']` 取色。加减天数只是 `setData`。

### 3. 几何是纯函数

`lib/itinerary.js`、`lib/replan.js` 不 import Vue、不碰 map 实例，只做「输入数据 → 输出数据」。

好处是可以直接在 Node 里跑：距离阈值、平滑点数、重排结果都能脱离浏览器验证。

### 4. 降级优于报错

| 场景 | 行为 |
|---|---|
| 后端没实现 `/itinerary/replan` | 本地按热度 + 区县重排，提示「已用本地算法」 |
| 模型失败 | 后端返回 `source: "fallback"`，前端照常渲染，只换徽章文案 |
| 底图瓦片跨域 | 导出 PNG 时捕获异常，提示换 OSM / CARTO |
| 地图瓦片未加载完 | 等 `idle` + 强制一帧再截图 |

### 5. 截图读 canvas，不用 html2canvas

MapLibre 画在 WebGL canvas 上，html2canvas 读的是 DOM，截出来永远是空白。
正确做法是 `map.getCanvas()`，再用 `map.project()` 把 DOM 标记按投影坐标重绘到 2D 上下文。

---

## 与后端对接

Base URL：线上 `https://api.wteng0919.cn/api/v1`，本地走 Vite 代理的 `/api/v1`。线上版本 `0.5.0`。

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/pois` | 景点列表，支持 `category` / `district` / `keyword` / `limit` / `offset` |
| GET | `/pois/{id}` | 详情 |
| GET | `/pois/source/{source_id}` | 按高德 ID 查详情 |
| GET | `/meta/categories` | 分类字典 |
| GET | `/meta/districts` | 区县字典 |
| POST | `/itinerary` | 生成行程（天数 / 偏好 / 锚点 / 预算） |
| POST | `/itinerary/replan` | 按现有 `poi_ids` 重排 |
| POST | `/trips` | 保存行程快照，返回短码 |
| GET | `/trips/{code}` | 按短码取回行程 |

### 行程请求示例

```json
{
  "days": 2,
  "preferences": ["history"],
  "origin_poi_id": 174,
  "hotel_name": "钟楼",
  "budget_level": "comfort",
  "return_to_origin": true,
  "must_visit": ["兵马俑"]
}
```

### 响应里前端真正用到的字段

```
origin / hotel            → 地图上的 ✈ 与 ⌂
itinerary[i].items[].poi  → 连线与序号标记
itinerary[i].transfer_*   → 进出城虚线
itinerary[i].food / cost  → 抽屉里的「顺路吃」与花费
source                    → llm / fallback / replan 徽章
warnings                  → 抽屉顶部黄框
```

---

## 已知限制

- **单酒店锚点**：整趟行程假设住同一处，中间几天往返同一个点。多酒店（如临潼住一晚）需要后端把 `hotel` 改成数组。
- **美食是街区级**：库里没有餐厅表，推荐的是最近的 `street` / `mall`（回民街、SKP 这类），不是具体店铺。
- **距离是直线**：`@turf/length` 走 Haversine，真实路网通常 ×1.3。
- **不分页**：首屏一次拉 306 条（`limit=1000`），数据量再大需要改成分页或视口查询。
- **单实例部署**：ECS 上只有一个 Uvicorn 进程，没有多副本和反代缓存，并发上限就是它。
- **分享链接不过期**：`trips` 表只增不删，长期需要 TTL 或定时清理。

---

## Roadmap

- [ ] 视口驱动的按需加载（bbox 查询）
- [ ] 行程支持多酒店锚点
- [ ] `/itinerary` 加限流与结果缓存
- [ ] PWA 离线底图
- [ ] 移动端抽屉支持手势拖拽
- [ ] 分享链接 30 天过期

---

## 配套后端

线上：**https://api.wteng0919.cn** · 文档 `/docs` · 版本 `0.5.0`

`xian-trail-api`：FastAPI + SQLAlchemy 2.0 + PostGIS 3.5 + DeepSeek，Docker Compose 部署在阿里云 ECS。

职责划分很干脆：**后端负责「哪些点值得去、怎么排最顺」，前端负责「怎么让人看懂并且能改」**。

---

## 许可证

MIT
