# VESPER · 暮星极速 — 前端

一款可以直接在浏览器里运行的 **3D 暮光海岸赛车游戏**，现已接入在线车手、成绩提交与全球排行榜。Three.js + Vite 原生 ES Modules，所有车体、赛道、天空、广告牌、粒子和声浪均由代码程序化生成，**不依赖任何外部模型、贴图、字体或音频文件**。

- 前端仓库：本仓库（部署与推送时请使用你自己的仓库地址）
- 后端仓库：配套的 `racing-game-backend`（Fastify + MySQL + Redis）

![VESPER 主菜单](docs/screenshots/menu.jpg)

## 立即运行

环境要求：Node.js ≥ 18（推荐 20/22），推荐使用 pnpm（仓库包含 `pnpm-lock.yaml`）；也可以使用 npm。

```bash
pnpm install
# 另开一个终端启动后端（默认 http://127.0.0.1:3000，本地内存模式即可体验全部在线界面）
# cd ../backend && pnpm install && STORE_MODE=memory pnpm dev
pnpm dev        # http://localhost:5173，/api 自动代理到 127.0.0.1:3000
pnpm build      # 产出 dist/ 纯静态站点
pnpm preview    # 预览构建结果 http://127.0.0.1:4173（同样代理 /api）
```

- 未启动后端时，前端会自动进入 **离线模式**：右上角车手状态变为灰色，单机竞速和本地纪录完全可用；排行榜弹层会给出友好提示。
- 后端可用时，首次打开会自动创建一个游客车手档案（JWT 保存在浏览器 `localStorage`），无需注册即可提交成绩并上榜。
- API 默认同源 `/api`。如需独立 API 域名，构建前设置 `VITE_API_BASE_URL=https://api.example.com/api`；本地可设置 `VITE_DEV_API_TARGET=http://127.0.0.1:3000`。

## 在线功能

| 入口 | 功能 |
| --- | --- |
| 顶栏车手徽章 | 绿点＝在线，灰点＝离线；显示昵称，点击打开 **车手档案**：修改昵称、在线完赛/夺冠次数、最佳完赛/最快圈、最近战绩 |
| 顶栏奖杯按钮 | 打开 **全球排行榜**：新秀/职业/传奇三档独立；完赛总用时榜 / 最快单圈榜切换；前三名特殊配色、自己高亮、我的名次栏、刷新 |
| 「立即发车」 | 同时向后端申请一次性赛事票据（不阻塞倒计时）；断网自动降级离线 |
| 完赛结算 | 自动把成绩提交后端校验并写入 MySQL；页面底部状态条显示「已写入全球排行榜 / 第 N 名 / 刷新个人最佳」或离线/拒绝原因，可一键查看排行榜 |

成绩具有后端防重放与合理性校验，详见后端仓库 README。前端只负责提交客户端计时结果，最终榜单以服务端响应为准。

![全球排行榜](docs/screenshots/leaderboard.jpg)

## 单机玩法与操作

三台可选超跑、6 车同场、3 圈竞速、三档 AI 难度，从最后一格发车。

| 操作 | 键盘 | 触屏 |
| --- | --- | --- |
| 油门 | `W` / `↑` | 右下角「油门」 |
| 刹车 / 倒车 | `S` / `↓` | 「刹车」 |
| 转向 | `A` `D` / `←` `→` | 左下角方向按钮 |
| 手刹漂移 | `Space` | 「漂移」 |
| 氮气加速 | `Shift` | 「N₂O」 |
| 复位到赛道 | `R` | 暂停后重新开始 |
| 暂停 / 继续 | `Esc` 或 `P` | 右上角暂停按钮 |
| 音效开关 | `M` | 顶栏 / 暂停面板 |

- 入弯前松油或刹车，弯心贴内侧路肩，出弯自然滑向外侧。
- 手刹漂移降低后轮抓地并产生轮胎烟，同时快速为氮气回充；直道上按住 Shift 喷射可突破极速。
- **赛道拾取物**：每圈赛道上分布 63 枚旋转发光金币与 6 个 N₂O 氮气补给罐。驶过金币立即增加金币资产（+1/枚，HUD 与主菜单实时显示并可跨场次、跨刷新持久化）；驶过氮气罐立即补充 30% 氮气，支持短暂过充到 130%，让氮气喷射更持久。每通过起跑线进入新一圈，所有拾取物都会重新出现。
- 擦撞护栏会掉速、冒火花并震动镜头；逆行有 HUD 警告；按 R 可复位。
- 本地纪录保存在 `localStorage`：`vesper.records.v1`（最快圈、最快完赛、夺冠次数）、`vesper.wallet.v1`（金币资产与累计拾取）、车辆/难度/静音偏好。

## 功能清单

- **3D 场景**：自定义 GLSL 天空穹顶（晚霞渐变、流动薄云、金色落日、暮星）、三层远山、程序化地形、约 1.03 km 的 Catmull-Rom 封闭赛道。
- **赛道细节**：沥青颗粒、路缘石、红白路肩、红白/深色护栏与金属顶轨、方格起跑线、发车格、发光龙门架与五联起跑灯、地面品牌漆面、LED 广告牌、棕榈树、岩石、灌木与实时阴影。
- **金币与氮气拾取物**：沿赛车线摆放的旋转金币列（InstancedMesh 批量绘制 + 加法光晕 + 拾取升腾动画与金色火花）、悬浮旋转的青色 N₂O 补给罐（胶囊罐体、发光环、全息 N₂O 标牌、青蓝能量碎光）、每圈刷新、拾取音效、金币资产钱包、氮气 130% 过充与 HUD 即时反馈。
- **三台座驾**：`STRATOS GT` 极光青均衡型、`SOLARIS R` 熔岩橙极速型、`NOCTIS RS` 暮霭紫操控型，独立物理参数与车库实时预览。
- **程序化超跑**：侧视轮廓挤出倒角车身、清漆车漆、玻璃座舱、碳纤维空力套件、发光日行灯/贯穿尾灯、号码贴、多辐轮毂、刹车卡钳、氮气尾焰。
- **街机物理**：120Hz 固定子步进；速度矢量与车头分离带来自然侧滑与手刹漂移；风阻、制动、倒车、氮气消耗/回充、护栏与邻车碰撞、镜头震动、速度 FOV。
- **AI 车手**：曲率与刹车距离预瞄、弯道内线、变线超车/跟车、轻度橡皮筋；后台补完未完赛对手得到真实总成绩。
- **完整流程**：载入 → 主菜单 → 车库 → 红灯倒计时 → 比赛 → 暂停/继续/重开 → 结算 → 再来一局/换车/返回。
- **HUD**：名次、圈数、当前圈/总用时、最快圈、SVG 速度表档位、分段氮气（显示真实余量，过充时高亮）、金币资产计数与 +1 跳动、氮气补给提示、实时小地图、漂移回充、逆行警示、最快圈/最后一圈广播。
- **程序化声浪**：WebAudio 多振荡器引擎（随档位/转速）、风噪、胎噪、氮气、倒计时、碰撞、冲线号角。
- **移动端**：响应式菜单/车库/HUD，触控虚拟按键支持多指同时按；手机竖屏与横屏均已适配。
- **在线层**：游客会话自动恢复/续期、赛事票据、成绩自动提交、全球排行榜、车手档案改名与最近战绩、完整离线降级。

## 画面预览

| 车库 · 实时换车 | 三圈竞速 |
| --- | --- |
| ![车库](docs/screenshots/garage.jpg) | ![比赛](docs/screenshots/race.jpg) |

| 在线成绩提交 | 车手档案 |
| --- | --- |
| ![在线结算](docs/screenshots/online-results.jpg) | ![车手档案](docs/screenshots/profile.jpg) |

| 手机端触控驾驶 | 手机端主菜单 |
| --- | --- |
| ![手机端游戏画面](docs/screenshots/phone.jpg) | ![手机端主菜单](docs/screenshots/phone-menu.jpg) |

![金币与氮气补给拾取](docs/screenshots/pickups.jpg)

## 技术栈与结构

- [Three.js 0.187](https://threejs.org/)：WebGL2、材质、阴影、PMREM 环境反射
- [Vite 6](https://vite.dev/)：开发服务器、API 代理与生产构建
- 原生 ES Modules + CSS，无 UI 框架、无运行时外部依赖；在线接口使用原生 `fetch`

```text
frontend/
├─ index.html                 页面骨架、菜单、HUD、排行榜/车手档案弹层
├─ vite.config.js             相对 base、开发/预览 API 代理
├─ package.json / pnpm-lock.yaml
├─ deploy/deploy-frontend.sh  云主机构建并原子切换静态目录
├─ docs/screenshots/          实际运行截图
└─ src/
   ├─ main.js                 界面状态机、在线会话/排行榜/档案/成绩提交 UI、HUD/小地图
   ├─ api.js                  VESPER API 客户端（自动游客会话、JWT、超时、错误、离线降级）
   ├─ styles.css              单机界面视觉与响应式系统
   ├─ online.css              在线车手徽章、排行榜、档案、提交状态条样式
   ├─ pickups.css             金币资产、拾取提示与氮气过充样式
   └─ game/
      ├─ config.js            车辆参数、AI 阵容、难度、发车格
      ├─ Game.js              主循环、物理、AI、碰撞、圈数、镜头、结算、本地存档
      ├─ car.js               程序化超跑建模与可动部件
      ├─ environment.js       天空着色器、远山、光照、地形、路面、护栏、龙门架、植被
      ├─ track.js             赛道采样、曲率、最近点投影、坐标系
      ├─ effects.js           轮胎烟、扬尘、碰撞火花 GPU 点精灵
      ├─ pickups.js           金币/氮气罐布局、动画、碰撞拾取与每圈刷新
      ├─ audio.js             纯 WebAudio 合成引擎声与音效
      └─ textures.js          Canvas 生成的沥青、环境贴图、广告牌、号码贴
```

## 与后端交互的时序

```text
打开页面 → POST /api/auth/guest（或 GET /api/me 恢复）→ 顶栏绿点 + 昵称
点击发车 → POST /api/races/start → 后端在 Redis 签发一次性票据 raceId（前端不阻塞倒计时）
冲线     → POST /api/races/finish（JWT + raceId + 圈速/总用时/名次）
           → 后端校验 → MySQL 事务写入成绩与个人最佳 → Redis 榜单版本失效
           → 结算页状态条显示校验结果、个人最佳与当前名次
排行榜   → GET /api/leaderboard（公开，Redis 缓存 30s）+ GET /api/leaderboard/me（登录）
车手档案 → GET /api/me、GET /api/races/recent、PATCH /api/me
断网     → 自动进入离线模式，成绩仅保存在本机；输入框内按键不会误触发游戏快捷键
```

## 调校与二次开发

- 车辆性能：`src/game/config.js` → `CAR_MODELS[i].physics` / `stats`；后端只允许 `stratos|solaris|noctis` 三个合法车辆 ID，新增车辆需同步更新后端 `config.ts`。
- 对手强度：`DIFFICULTIES`（pace/cornerGrip/rubber）、`RIVALS`。
- 赛道形状：`src/game/track.js` → `TRACK_POINTS`（连续闭合回路，无立交；路面/护栏/AI/小地图自动跟随）。后端固定 `trackId=costa-rosa`。
- 圈数：`TOTAL_LAPS` 当前为 3，前后端一致；修改需同步后端校验。
- 视觉主题：`src/styles.css` 顶部 CSS 变量；在线组件样式在 `src/online.css`。
- 在线 API 路径集中在 `src/api.js`，默认同源 `/api`。

## 构建与部署

```bash
pnpm build       # dist/index.html + dist/assets/*（JS gzip≈192KB，CSS gzip≈17KB）
```

`dist/` 为纯静态文件，可直接上传对象存储 + CDN 或由云主机 Nginx 托管。完整的两仓库上线步骤（MySQL/Redis 初始化、后端 systemd、Nginx HTTPS、自动部署/回滚/排障）见：

**配套后端仓库中的 `deploy/DEPLOYMENT.md`**

最快路径（云主机已有 Nginx/MySQL/Redis 且后端已配置）：

```bash
cd /opt/vesper/frontend && git pull --ff-only && bash deploy/deploy-frontend.sh
```

浏览器需支持 WebGL2；首次点击发车或按钮后才会启用声音。在线功能依赖浏览器允许同源 `fetch` 与 localStorage（隐私模式可能禁用本地缓存，但当前会话仍可游戏）。
