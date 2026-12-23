# VESPER · 暮星极速 — 前端

一款可以直接在浏览器里运行的 **3D 写实暮光海岸赛车游戏**，现已接入正式账号注册登录、全量云端存档、在线成绩提交与全球排行榜。Three.js + Vite 原生 ES Modules，所有车体、赛道、天空、广告牌、粒子和声浪均由代码程序化生成，**不依赖任何外部模型、贴图、字体或音频文件**。`feature/horizon-realistic-redesign` 分支带来 **NIGHTFALL** 次世代写实外观：低角度落日、体积积云、微湿镜面路面、程序化都市天际线与针叶林剪影、曜石黑/午夜蓝金属清漆宽体超跑，以及 Bloom / 景深 / 径向动态模糊 / 粒子尾流光学管线。

- 前端仓库：本仓库（部署与推送时请使用你自己的仓库地址）
- 后端仓库：配套的 `racing-game-backend`（Fastify + MySQL + Redis）

![VESPER NIGHTFALL 主菜单](docs/screenshots/nightfall-menu.jpg)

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
- 后端可用时，首次打开会自动创建一个游客车手档案（JWT 保存在浏览器 `localStorage`），无需注册即可提交成绩并上榜；点击右上角车手徽章即可 **注册正式账号、登录已有账号或退出**。注册时当前游客原地升级，金币、战绩、个人最佳与偏好全部保留。
- API 默认同源 `/api`。如需独立 API 域名，构建前设置 `VITE_API_BASE_URL=https://api.example.com/api`；本地可设置 `VITE_DEV_API_TARGET=http://127.0.0.1:3000`。

## NIGHTFALL · 写实视觉改版

- **暮色光影**：深靛蓝到暖橙的可控渐变天空、多层 fBm 体积积云、低角度暖色主光 + 冷青天光补光；远山改为低饱和暗部剪影，提升空气透视。
- **湿路面**：`MeshPhysicalMaterial` 清漆层 + 程序化积水粗糙度贴图 `createWetRoughnessTexture()`；平滑积水区反射落日、天际线和车灯，粗糙区域保留颗粒沥青质感。
- **金属清漆超跑**：宽体车身加宽至 1.96m、轮距加宽；三车均为真实深色金属漆（午夜蓝 / 曜石黑 / 钨钢蓝），`metalness 0.72 / roughness 0.20 / clearcoat 1.0 / clearcoatRoughness 0.026`，PMREM 黄昏环境反射；深色拉丝轮毂 + 高饱和橙色六活塞卡钳；暖白头灯、冷色日行灯与克制红色贯穿尾灯。
- **场景纵深**：前景护栏/路肩/草地/扬尘，中景赛道与车流，远景三层暗色山脉、针叶林带、430–645m 都市天际线（暖窗、冷窗、天线与航空障碍灯）。
- **动态粒子**：普通工况的稀薄排气尾雾、氮气加速的电蓝雾焰、高速时后轮卷起的冷灰蓝水雾、路肩暖色扬尘、漂移轮胎烟和碰撞火花。
- **光学后处理 `src/game/postfx.js`**：`RenderPass → CinematicPass → UnrealBloomPass → OutputPass`。CinematicPass 读取真实深度纹理做 10-tap 景深（赛车保持锐利、护栏/远景渐虚），叠加 7-tap 径向速度模糊、冷暗部/暖高光调色、细颗粒与暗角；Bloom 只对高亮车灯和高光边缘生效。
- **性能降级**：`CINEMATIC → HIGH → BALANCED → PERFORMANCE → OFF` 五档，逐级降低像素比、景深采样、Bloom/动态模糊。桌面默认自动选档；墙钟看门狗在滚动帧率持续低于约 45fps 时自动降档，直到直通渲染。顶栏画质按钮可手动循环切换；也可用 URL `?quality=cinematic|high|balanced|performance|off`、`?auto=0` 固定画质。
- **暗色玻璃 UI**：深色烟熏磨砂玻璃、冰钢细描边、窄体 Bahnschrift 无衬线数字、低饱和象牙白正文；霓虹青用于计时/转速/数据，琥珀用于主操作/名次/金币。移除高饱和荧光绿、粗斜体与拟物斜切按钮，改为主按钮克制的琥珀细边玻璃样式 + 圆形箭头。

## 可切换场景预设

页面顶部固定一条半透明磨砂玻璃胶囊按钮组，当前场景以主题高亮色描边；点击后 1.25s 内插值灯光色/强度、太阳方向、天空渐变、云层、雾色与能见度、路面粗糙度/金属度/清漆/环境反射、地形配色、城市与霓虹亮度，同时交叉淡入能见度粒子。主菜单文案、时间、仪表弧形条、主操作色与金币/数据高亮色全部随场景切换；转场有短暂景深遮罩，主题选择写入浏览器本地设置。

| 预设 | 光照与天空 | 路面与天气 | UI 高亮 |
| --- | --- | --- | --- |
| `dusk` 暮色海岸 | 低角度暖橙落日、体积积云、暖天光与冷补光 | 微湿清漆沥青、金色反射、海岸高楼华灯 | 冷青 + 冰白 |
| `mist` 樱花公路 | 春日冷青海天、粉白樱花成片、柔和晨光 | 露水微湿路面、花粉飘散、路旁樱花云冠 | 冷青 + 冰白 |
| `rain` 雨夜都市 | 深蓝黑夜空、近景高密度亮窗楼群、霓虹灯牌、街灯与斑马线 | 镜面湿路反射、青/品红霓虹倒影、1300 条雨丝、加强水雾 | 冷青 + 冰白 |
| `snow` 雪境公路 | 灰白低云、阴天冷漫射、地平线云海 | 程序化积雪/冰面材质、低反射、1750 片飘雪、冰蓝轮胎雪雾 | 冷青 + 冰白 |
| `volcano` 雪顶火山 | 金色侧逆光火烧云、高山雪顶火山与火山灰雪线 | 微湿山路、碎石暖反射、轻度山岚 | 冷青 + 冰白 |

<table>
<tr><td align="center"><b>晨雾山路 · MISTY PASS</b></td><td align="center"><b>雨夜都市 · NEON RAIN</b></td></tr>
<tr><td><img src="docs/screenshots/nightfall-mist.jpg" alt="晨雾山路" /></td><td><img src="docs/screenshots/nightfall-rain.jpg" alt="雨夜都市" /></td></tr>
<tr><td align="center"><b>雪境公路 · GLACIER RUN</b></td><td align="center"><b>暮色海岸 · GOLDEN COAST</b></td></tr>
<tr><td><img src="docs/screenshots/nightfall-snow.jpg" alt="雪境公路" /></td><td><img src="docs/screenshots/nightfall-race.jpg" alt="暮色海岸" /></td></tr>
</table>

## 在线功能

| 入口 | 功能 |
| --- | --- |
| 顶栏车手徽章 | 绿点＝在线，灰点＝离线；显示昵称，点击打开 **车手档案**：修改昵称、注册/升级、登录、退出、查看金币资产、完赛/夺冠、最佳成绩与最近战绩 |
| 顶栏奖杯按钮 | 打开 **全球排行榜**：新秀/职业/传奇三档独立；完赛总用时榜 / 最快单圈榜切换；前三名特殊配色、自己高亮、我的名次栏、刷新 |
| 「立即发车」 | 同时向后端申请一次性赛事票据（不阻塞倒计时）；断网自动降级离线 |
| 完赛结算 | 自动把成绩与金币/氮气拾取数提交后端校验并写入 MySQL；页面底部状态条显示「已写入全球排行榜 / 第 N 名 / 刷新个人最佳」或离线/拒绝原因，可一键查看排行榜 |

成绩具有后端防重放与合理性校验，详见后端仓库 README。前端只负责提交客户端计时结果，最终榜单以服务端响应为准。

![全球排行榜](docs/screenshots/leaderboard.jpg)

## 正式账号与全量云端存档

- **游客即开即玩**：打开页面自动创建游客，金币、偏好和比赛也拥有独立的云端档案；未登录时浏览器顶栏显示车手昵称与在线状态。
- **注册 / 原地升级**：车手档案内点击「注册 / 升级账号」，填写 3–20 位小写字母/数字/下划线的用户名与 8–72 位密码（两次确认）；后端用 bcrypt 哈希保存密码，返回 JWT。游客升级会保留同一车手 ID 的 **金币余额、累计金币、完赛次数、夺冠次数、个人最佳、全部历史成绩与偏好设置**，不丢失已有进度。
- **登录已有账号**：输入用户名与密码，服务器返回该账号的完整档案并立即驱动游戏界面：金币钱包、最近战绩、所选座驾、难度与静音状态全部恢复；错误密码会在表单内显示原因而不影响当前游客。
- **退出登录**：当前 JWT 写入 Redis 注销黑名单，浏览器清除令牌并自动新建独立游客档案；正式账号的云端数据不受影响，再次登录全部恢复。
- **每项用户数据都落库**：账号身份与昵称、金币余额与累计金币、完赛/夺冠统计、各难度最佳完赛/最快圈、每场圈速/名次/车辆/金币与氮气拾取数、最近战绩、当前座驾、难度、静音偏好。切换车辆、难度、静音后前端自动 `PATCH /api/me/preferences` 保存到账号。
- **在线金币以服务器为准**：拾取时 HUD 立即乐观 +1；完赛提交 `coinsCollected`，后端校验后在同一事务给账号钱包入账并返回最新余额。未完成/被拒绝的比赛不会增加云端资产；离线模式仍使用浏览器本地钱包与本地成绩。
- **换设备 / 刷新恢复**：JWT 与会话缓存保存在 `localStorage`，刷新后调用 `/api/me` 校验并恢复账号；到另一台设备用用户名密码登录即恢复全部云端存档。

<table>
<tr><td align="center"><b>游客注册 / 升级账号</b></td><td align="center"><b>登录后恢复全部云端数据</b></td></tr>
<tr><td><img src="docs/screenshots/account-register.jpg" alt="注册升级账号" /></td><td><img src="docs/screenshots/account.jpg" alt="正式账号全量存档" /></td></tr>
</table>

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
- 本地缓存保存在 `localStorage`：`vesper.records.v1`（最快圈、最快完赛、夺冠次数）、`vesper.wallet.v1`（金币资产与累计拾取）、车辆/难度/静音偏好。在线时正式账号与游客的权威数据在服务器 MySQL，登录/刷新会用服务端钱包和偏好覆盖本地缓存；离线时使用本地缓存继续游戏。

## 功能清单

- **3D 场景**：自定义 GLSL 天空穹顶（体积积云、橙紫暮色、低角度落日、暮星）、三层暗色远山、都市天际线、针叶林剪影、程序化地形、约 1.03 km 的 Catmull-Rom 封闭赛道。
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
- **在线层**：正式账号注册、游客原地升级、登录/退出、JWT 自动恢复、bcrypt 密码与 Redis 注销黑名单、金币钱包/战绩/偏好全量云端存档、赛事票据、成绩自动提交、全球排行榜、车手档案改名与最近战绩、完整离线降级。

## 画面预览

| 车库 · 午夜蓝金属漆与橙色卡钳 | 暮色海岸 · 顶部场景预设切换栏 |
| --- | --- |
| ![NIGHTFALL 车库](docs/screenshots/nightfall-garage.jpg) | ![NIGHTFALL 主菜单](docs/screenshots/nightfall-menu.jpg) |

| 手机端主菜单 · 暗色磨砂玻璃 | 黄昏低角度暖光 · 远景都市 |
| --- | --- |
| ![NIGHTFALL 手机端菜单](docs/screenshots/nightfall-mobile.jpg) | ![NIGHTFALL 主菜单](docs/screenshots/nightfall-menu.jpg) |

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
   ├─ account.css             注册/登录表单、正式账号存档卡与同步档案样式
   ├─ horizon.css             NIGHTFALL 视觉皮肤：窄体字、磨砂玻璃、青/琥珀数据色
   ├─ scenes.css              顶部场景磨砂玻璃切换栏、主题变量与转场遮罩
   └─ game/
      ├─ config.js            车辆参数、AI 阵容、难度、发车格
      ├─ Game.js              主循环、物理、AI、碰撞、圈数、镜头、结算、本地存档
      ├─ car.js               程序化超跑建模与可动部件
      ├─ environment.js       天空着色器、远山、光照、地形、路面、护栏、龙门架、植被
      ├─ track.js             赛道采样、曲率、最近点投影、坐标系
      ├─ effects.js           轮胎烟、扬尘、碰撞火花 GPU 点精灵
      ├─ pickups.js           金币/氮气罐布局、动画、碰撞拾取与每圈刷新
      ├─ postfx.js            HDR EffectComposer：真实深度景深、径向速度模糊、Bloom、自适应画质
      ├─ scenePresets.js      dusk/mist/rain/snow/volcano 五套光照、天空、路面、天气与 UI 色彩数据
      ├─ weather.js           世界空间雨丝、飘雪、体积薄雾与粒子权重交叉淡入
      ├─ worldExtras.js       雨夜近景楼群/路灯/斑马线、樱花树、雪顶火山与云海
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
pnpm build       # dist/index.html + dist/assets/*（JS gzip≈213KB，CSS gzip≈24KB）
```

`dist/` 为纯静态文件，可直接上传对象存储 + CDN 或由云主机 Nginx 托管。完整的两仓库上线步骤（MySQL/Redis 初始化、后端 systemd、Nginx HTTPS、自动部署/回滚/排障）见：

**配套后端仓库中的 `deploy/DEPLOYMENT.md`**

最快路径（云主机已有 Nginx/MySQL/Redis 且后端已配置）：

```bash
cd /opt/vesper/frontend && git pull --ff-only && bash deploy/deploy-frontend.sh
```

浏览器需支持 WebGL2；首次点击发车或按钮后才会启用声音。在线功能依赖浏览器允许同源 `fetch` 与 localStorage（隐私模式可能禁用本地缓存，但当前会话仍可游戏）。
