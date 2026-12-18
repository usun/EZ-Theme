# EZ-Theme 本地开发与构建

本项目使用本机已有的 Node.js 和 npm，不自动安装或切换 Node。用户端通过同源 `/api/v1` 访问 Xboard，开发服务器负责转发 API 及 `/s/` 订阅短链接。

## 1. 固定的本地基线

| 项目 | 配置 |
|---|---|
| Node.js | `25.6.0`，沿用现有安装 |
| npm | `11.8.0`，沿用现有安装 |
| 上游起点 | `6e24d2f49493f9e04903f843868a3429f6067983` |
| 构建工具 | Vue CLI 5 / Webpack，具体依赖由 `package-lock.json` 锁定 |
| 开发地址 | `http://127.0.0.1:8080` |
| 默认后端 | `http://127.0.0.1:7001`，当前运行中的 Xboard |
| 前端 API 基础路径 | `/api/v1` |
| 生产产物 | `dist/` |

`package.json` 的 `devEngines` 会在安装依赖和运行 npm 脚本前核对版本。本次未安装或切换 Node；`.node-version` 和 `volta` 字段记录同一基线，已安装的版本管理器可能读取这些声明并选择相应工具。

所有命令均在 `E:\DEV\gitRes\xboard\EZ-Theme` 中执行。

## 2. 安装与环境检查

仓库已有锁文件后，使用：

```powershell
node --version
npm --version
npm ci --include=dev
npm run check:env
```

安装时需要开发依赖，因为 Vue CLI、Webpack 和样式处理工具位于开发依赖中。

`package-lock.json` 必须进入版本管理。日常恢复依赖使用 `npm ci`；仅在有意调整依赖时运行 `npm install` 并检查锁文件变化。不使用 `--force` 或默认忽略依赖冲突。

## 3. 启动开发服务器

```powershell
npm run dev
```

打开 `http://127.0.0.1:8080`，修改组件后由开发服务器热更新。`npm run serve` 保留为等效入口。

请求关系如下：

```text
浏览器 → 127.0.0.1:8080 → 页面及热更新
                       → /api/* → 127.0.0.1:7001
                       → /s/*   → 127.0.0.1:7001
```

本地服务器仅监听 `127.0.0.1`。在终端以前台方式运行时，使用 `Ctrl+C` 停止。

## 4. 切换后端与端口

共享默认值位于 `.env.development`。需要覆盖时，新建被 Git 忽略的 `.env.development.local`：

```dotenv
DEV_PROXY_TARGET=http://127.0.0.1:7002
DEV_PORT=8080
```

修改配置后重启开发服务器。`DEV_PROXY_TARGET` 应为服务地址，不附带 `/api/v1`。

`7002` 隔离后端需要另行建立，不能仅修改端口就认为后端存在。默认 `7001` 指向现有数据库和业务环境；实际登录、下单及授权操作会作用于该环境。订单和 VOX 权益测试应在隔离环境中进行。

前端 API 基础路径在 `src/config/index.js` 中固定为 `/api/v1`。中间件代理和原演示 API 已关闭，插件接口可在该基础路径后追加 `/provider-bridge/...`。

### 面板类型与项目扩展

**用户端开发公约：** 后续对 EZ-Theme 用户端的修改，如无特殊说明，默认仅针对 `PANEL_TYPE: 'usun-xboard'` 模式，包括功能、页面、样式、交互和接口适配。项目专属逻辑统一使用 `isUsunXboard()` 判断；涉及共享组件、公共样式或请求层时，也须将行为变化限定在该模式内，保持 `V2board`、`Xiao-V2board` 和 `Xboard` 的既有行为与连接配置兼容。只有明确要求适用于其他类型或所有类型时，才扩大修改范围。`usun-xboard` 继承 Xboard 接口兼容行为，ProviderBridge 等可选功能仍须按后端实际能力与用户权益启用。

**平台资源统一展示（2026-12-06）：** 用户端将平台资源视为整体，不呈现 Vox、其他供应商、自建／原生等来源差异。流量只显示平台总额度、总用量、剩余流量、单一趋势与合并账单记录；不增加来源筛选、分来源图例或表列。节点与订阅不自动添加来源品牌标签。来源分账、供应商实例及采样原因保留在管理端与内部服务，用户 API 按白名单提供汇总。更新延迟、估算、待同步及错误必须使用通用文案如实提示，不能隐藏不完整统计、补零缺失日或漏算历史用量。日汇总按原账单日期归并，不伪称已完成跨时区自然日重分配；倍率不得重复计算。功能差异、协议、计费倍率和真实可用性仍如实展示。完整约束见同级 Xboard 仓库 `PROJECT_SPEC.md` 的用户端开发公约。

当前配置为 `PANEL_TYPE: 'usun-xboard'`。四种类型的边界如下：

| 类型 | 接口兼容行为 | 项目专属判断 |
|---|---|---|
| `V2board` | 保留原有默认请求格式 | `isUsunXboard()` 为 `false` |
| `Xiao-V2board` | 保留原有 Xiao 请求格式和功能判断 | `isUsunXboard()` 为 `false` |
| `Xboard` | 保留原有 Xboard 请求格式、礼品卡接口和百分比优惠券计算 | `isUsunXboard()` 为 `false` |
| `usun-xboard` | 继承 Xboard 兼容行为，`isXboard()` 为 `true` | `isUsunXboard()` 为 `true` |

通用 Xboard 适配继续调用 `isXboard()`，仅本项目适用的修改调用 `isUsunXboard()`，两者均从 `@/utils/baseConfig` 导入。不要在各页面重复比较面板类型字符串。未提供 `PANEL_TYPE` 时仍沿用上游的 `V2board` 默认值。

面板类型不改变 `API_CONFIG`、多地址选择或中间件配置，也不证明 ProviderBridge 已安装、启用或用户已获得权益。后续插件入口应在项目类型判断之外，根据后端实际能力及用户授权决定；纯自建模式仍须可用。

执行 `npm run verify:panels` 可离线检查四种面板、缺省配置、API 地址模式、POST 编码和礼品卡请求；此检查不调用业务后端。

## 5. 生产构建

```powershell
npm run build
```

若开发入口的 `/s/...` 返回 404，先确认开发服务器已加载上述代理配置；修改 `vue.config.js` 后需要重启 `npm run dev`。前端转发正常后，订阅令牌、套餐权限及订阅生成错误由后端处理，不应将这类错误替换为前端页面。

正式部署需要静态服务器提供产物，并将 `/api` 等后端入口正确转发给 Xboard。

`.env.production` 固定关闭反调试、独立配置文件和配置混淆：

```dotenv
VUE_APP_DEBUGGING=false
VUE_APP_CONFIGJS=false
VUE_APP_OBFUSCATION=false
```

上游在开启独立配置文件时会生成随机文件名。本基线关闭该功能，避免将随机配置文件纳入构建一致性比较。其他生产模式和开启这些开关后的行为需要重新验证。

## 6. 验证构建产物一致性

停止正在使用构建缓存的开发服务器后执行：

```powershell
npm ci --include=dev
npm run verify:build
```

校验脚本在同一份依赖安装和同一源码目录下执行两次生产构建，每次删除编译缓存，Vue CLI 自动清理输出。脚本逐文件比较路径及 SHA-256，并写出：

```text
.local/build-1.log
.local/build-2.log
.local/build-verification.json
```

报告记录 Node/npm 版本、平台、锁文件哈希、产物清单和差异。文件有差异或任一次构建失败时，命令返回非零退出码。

这项检查验证的是当前本机平台的构建一致性，不代表每次重新安装依赖、跨目录、跨操作系统、离线安装或 Linux 镜像构建均已验证。运行校验期间不要同时编辑源码或运行其他构建。

## 7. 验证页面和 API 代理

启动开发服务器并确认后端运行后执行：

```powershell
npm run verify:proxy
```

检查范围：

1. 开发入口返回页面 HTML。
2. 经开发入口读取的原生公共配置与直连后端一致。
3. 插件未登录访问返回 401 或 403。
4. 使用无效令牌请求 `/s/...`，确认开发入口返回与直连后端一致的拒绝响应，避免订阅请求落入前端404或页面回退。

检查不会登录、下单或调用 VOX，不代表登录后的产品流程和 VOX 网络连接已经验收。

## 8. 版本管理与后续工作

应提交的文件包括锁文件、工具链声明、共享环境配置、开发代理、辅助脚本和本文档。不要提交 `node_modules/`、`dist/`、`.local/` 或 `.env.*.local`。

后续变更工具链时，统一更新 Node/npm 声明，重新执行锁文件安装、生产构建和一致性检查。本次使用的是用户已有工具版本，不代表已经完成其他 Node 版本的兼容验证。

Docker Desktop 的 `linux/x64` 容器构建与基础镜像 digest 固定已完成，配置与实际验证结果见第 10 节；这不代表已经完成独立 Linux VPS 部署、跨平台构建一致性或业务验收。CI、隔离测试后端、登录及 ProviderBridge 产品接口整合仍属于后续工作。

## 9. 本次实际验收记录

验证日期：2026-12-03；平台：Windows x64；Node.js `25.6.0`；npm `11.8.0`。

| 检查 | 实际结果 |
|---|---|
| 首次依赖安装 | 成功，生成 `package-lock.json` |
| 锁文件重装 | `npm ci --include=dev --prefer-offline --no-fund` 成功，安装 1142 个包 |
| 环境检查 | `npm run check:env` 通过 |
| 两次生产构建 | `npm run verify:build` 通过，98 个文件的路径和 SHA-256 完全一致 |
| 开发服务器 | `8080` 在 `127.0.0.1` 监听 |
| 公共 API 代理 | 开发入口返回的公共配置与直连 `7001` 一致 |
| 插件未登录拦截 | 开发入口通过 401/403 检查 |
| 浏览器加载 | 无头 Chromium 检查开发入口的首页、登录页，均正常渲染，无未处理的 JavaScript 异常和失败请求；未提交登录表单 |
| 改动空白检查 | `git diff --check` 通过 |

本次锁文件 SHA-256：

```text
e5f6e6eecf94b8af33b7c2564675f9ad0bd1ef914fc738a9baf72d93f22a23df
```

构建报告为 `.local/build-verification.json`，浏览器检查结果为 `.local/browser-verification.json`，截图为 `.local/browser-*.png`。这些文件用于本次本地验收，被 Git 忽略。浏览器检查额外使用了本机已有的 Python/Playwright，不属于日常安装和构建的依赖。

安装过程中首次出现 `ERR_SSL_CIPHER_OPERATION_FAILED`；保留证书校验，利用下载缓存重试后成功。外部环境继承的 `npm_config_user_agent` 包含错误版本，环境检查和构建报告现改为从实际执行脚本的 npm 安装读取版本。

### 已知待处理事项

- 完整依赖审计报告 27 项漏洞：12 项中危、12 项高危、3 项严重。仅生产依赖的 `npm audit --omit=dev` 报告 12 项：3 项中危、7 项高危、2 项严重。计数为审计报告中的依赖条目数，不代表独立漏洞数量或已确认的可利用路径。
- 生产依赖审计涉及 Vue I18n、Shepherd、ECharts、AiEditor 的依赖链，以及 `optimist → minimist`。部分修复需要跨主版本升级，应在独立变更中升级并回归，本次没有执行 `npm audit fix --force`。审计结果会随公告和依赖更新变化。
- 构建仍有 Sass legacy JS API 弃用警告和资源体积警告：最大 JS 文件约 1004 KiB，另一个 JS 文件约 469 KiB，背景图约 737 KiB，均为未压缩传输前的文件大小。
- 当前验证覆盖本地开发环境和公共页面/接口，未验证登录、订单、支付、订阅或 VOX 业务；默认后端仍为现有 `7001`，未创建 `7002` 隔离环境。

## 10. Docker Compose 构建与统一管理

### 10.1 文件与运行方式

- [Dockerfile](Dockerfile)：Node `25.6.0`、npm `11.8.0` 构建，最终仅将 `dist/` 复制到 Nginx 运行镜像。
- [.dockerignore](.dockerignore)：构建上下文使用白名单，排除 `node_modules/`、本机 `dist/`、`.local/`、Git 和私有环境文件；仅纳入公开构建配置 `.env.production`。
- [Nginx 模板](docker/default.conf.template)：提供用户端静态文件，其余请求转发到 Xboard。
- [Compose 扩展](../Xboard/compose.frontend.yaml)：将 `ez-theme` 加入现有 Xboard Compose 项目，共用默认网络，通过 `http://xboard:7001` 访问后端。

两个仓库须保持同级：

```text
项目目录/
├── Xboard/compose.yaml
├── Xboard/compose.frontend.yaml
└── EZ-Theme/Dockerfile
```

基础镜像使用 AWS 公共镜像库中的 Docker 官方镜像副本并固定多平台清单 digest：

| 镜像 | 固定 digest |
|---|---|
| `public.ecr.aws/docker/library/node:25.6.0-bookworm-slim` | `sha256:3746b7c78e343062cbad1a1a9f22e582e2aaeda5b183b7050b5831e22f988730` |
| `public.ecr.aws/docker/library/nginx:1.28-alpine` | `sha256:a8b39bd9cf0f83869a2162827a0caf6137ddf759d50a171451b335cecc87d236` |

选择该镜像源是因为本次 Docker Hub 直连失败，AWS 公共镜像清单可访问。更换镜像源或版本时，使用 `docker compose build --build-arg NODE_IMAGE=完整镜像引用 --build-arg NGINX_IMAGE=完整镜像引用 ez-theme`，并重新记录 digest 和验证结果。此工具链沿用现有基线；不代表已完成其他 Node 版本兼容或升级验收。

### 10.2 当前本地环境启动

以下命令在 **Xboard 仓库根目录**执行。显式使用 `-f` 后不会自动补入原有覆盖文件，因此当前本地 MySQL 配置需要同时列出 `compose.override.yaml`：

```powershell
docker compose -f compose.yaml -f compose.override.yaml -f compose.frontend.yaml config --quiet
docker compose -f compose.yaml -f compose.override.yaml -f compose.frontend.yaml build ez-theme
docker compose -f compose.yaml -f compose.override.yaml -f compose.frontend.yaml up -d --no-deps ez-theme
docker compose -f compose.yaml -f compose.override.yaml -f compose.frontend.yaml ps
docker compose -f compose.yaml -f compose.override.yaml -f compose.frontend.yaml logs --tail=100 ez-theme
```

`--no-deps` 用于后端已经运行的场景，只启动或重建用户端。打开 `http://127.0.0.1:8082`。开发仍使用 `8080`；容器入口独立使用 `8082`。`/healthz` 只证明静态服务存活，不代表后端或业务流程健康。

### 10.3 生产接入与更新

生产机安装 Docker 与 Compose，并准备 Xboard 原有配置、插件、持久化目录及数据库。若生产部署只使用基础 Compose，可执行：

```bash
docker compose -f compose.yaml -f compose.frontend.yaml config --quiet
docker compose -f compose.yaml -f compose.frontend.yaml up -d --build
```

若生产另有数据库、网络或资源覆盖文件，须在上述命令中一并加入；不要用本机覆盖文件替代生产配置。`up` 会按合并结果创建或更新服务，应先核对已有生产配置。

`ez-theme` 默认仅映射 `127.0.0.1:8082`，将宿主已有 Nginx/OpenResty 的整个站点反向代理到该入口，由外层继续管理域名和 HTTPS，并传入原始 `Host`、`X-Forwarded-Proto` 与转发 IP。外层代理若在另一个容器中，需要使用共同网络上的服务地址 `ez-theme:8080`，不能将该容器的 `127.0.0.1` 当成宿主地址。

流量分配如下：

| 路径 | 处理方式 |
|---|---|
| `/`、`/index.html`、`/landingpage.html` | 返回用户端入口，不长期缓存 |
| `/static/*`、`/images/*` | 用户端静态文件，缺失返回 404 |
| `/healthz` | 静态服务健康检查 |
| 其他路径 | 保留完整路径及查询参数，转发给 Xboard |

因此 `/api/*`、实际管理入口、`/assets/admin/*`、订阅、支付回调和插件页面继续由 Xboard 处理。当前用户端采用 Hash 路由，页面地址中 `#` 后的部分由浏览器处理；将来若改为 History 路由，需要重新设计路径分配。新增根路径静态资源也要同步修改白名单。

更新源码后重新构建并仅更新 `ez-theme` 服务即可。正式发布时设置独立 `EZ_THEME_VERSION` 标签并保存已验收镜像；回滚时选择旧标签，使用 `up -d --no-deps --no-build --pull never ez-theme`，避免重新构建旧标签。`EZ_THEME_PORT` 可覆盖宿主端口；这些变量应在本次命令环境或 Xboard Compose 使用的环境文件中设置。构建可在开发机/CI 完成，推送自有镜像仓库后由生产机拉取，避免小内存 VPS 现场编译。

这只增加用户端镜像，不构建 Xboard 核心。Xboard 现有 `latest` 固定、完整业务回归、依赖升级和正式生产切流仍是单独待办。

### 10.4 本次容器化验证记录

验证日期：2026-12-03；Windows 宿主上的 Docker Desktop，构建目标 `linux/x64`。

| 检查 | 实际结果 |
|---|---|
| Compose 合并校验 | 基础配置、本地 MySQL 覆盖及用户端扩展通过 `config --quiet` |
| Linux 容器构建 | Node `25.6.0`、npm `11.8.0` 环境检查通过；`npm ci` 安装 1143 个包，生产构建成功 |
| 镜像 | `local/ez-theme:dev`，镜像 ID 为 `sha256:079b34b1127d436d6a2845effbb7fd30828bf8e4d7bfaee9715451034aa98f2c` |
| Nginx | `nginx -t` 通过；`xboard-ez-theme-1` 状态 `healthy`，入口 `127.0.0.1:8082` |
| 用户端入口 | 首页、落地页及首页引用的 3 个本地静态资源返回成功；入口使用 `no-cache`；缺失静态文件返回 404 |
| 公共 API | 公共配置经容器转发返回 200，JSON 与直连 `7001` 一致 |
| 原生管理端资源 | `/assets/admin/manifest.json` 返回 200，JSON 与直连一致 |
| 拒绝与错误响应 | 插件未登录 403、无效订阅令牌 403、后端未知路径 404，均与直连一致 |
| 原服务 | Xboard、MySQL 容器 ID 保持不变，均未重建 |

验证脚本为被 Git 忽略的 `.local/verify-docker-frontend.py`；首次构建日志为 `.local/docker-build.stdout.log` 和 `.local/docker-build.stderr.log`。后续只修改 Nginx 上传限制并重新构建，依赖与编译层命中缓存，生成上表最终镜像 ID。

本次没有提交登录、创建订单、触发支付或调用 VOX；未验证合法订阅交付、管理端登录操作、浏览器完整业务流程或生产 HTTPS 切流。单次 Linux 容器构建成功也不代表跨平台产物哈希一致。原有依赖弃用、Sass 和资源体积告警仍然存在。

## 11. 节点列表接入

`usun-xboard` 模式的节点页改为调用 `/api/v1/provider-bridge/nodes`，由 ProviderBridge 插件返回“原生节点 + 当前套餐授权的 Vox 地区协议”。其余面板继续使用原生节点接口；插件接口异常会显示错误和重试，不静默回退。

节点展示接口不获取上游连接配置。页面不显示来源标签，未知可用性统一显示“状态未知”，不能据此推断实时连通性。接口缺少主机、端口等完整连接数据时，不显示详情与单节点导入按钮；客户端仍从仪表盘导入正式订阅。修复了本页错误处理调用不存在的 `$toast.error()` 的问题，改为注入对象提供的 `showToast()`。

在用户端仓库运行：

```powershell
node --experimental-vm-modules scripts/verify-node-list.cjs
```

该脚本执行真实 API 模块和页面取数函数，验证面板路由、非法响应、接口异常、三态兼容、详情入口、清除旧数据及重试恢复。后端 SQLite 内存库回归脚本与字段约定见 ProviderBridge README。部署需同时更新插件和前端构建，重载 Octane，并重新构建、更新本地 `ez-theme` 服务。

## 12. 客户端订阅导入验证

2026-12-06：`usun-xboard` 仪表盘一键导入 sing-box、Hiddify、FlClash、ClashMeta、V2rayNG、Shadowrocket、Surge 与 Stash 时，由 `src/utils/clientSubscription.js` 在订阅 URL 中设置对应 `flag`。已有 token、筛选参数和 URL 片段保留；其他面板类型沿用原订阅地址。普通复制订阅保持后端 UA 自动识别。

在用户端仓库根目录运行：

```powershell
node --experimental-vm-modules scripts/verify-client-subscriptions.cjs
npm run verify:panels
npm run build
```

新增脚本执行真实 `Dashboard.vue` 导入函数，包含 18 种客户端入口在项目模式和其他模式下的 36 项检查。后端需同步启用本次 ProviderBridge 协议适配；其格式、版本限制和隔离回归见插件 README。源码构建完成后，容器入口仍需按第 10 节重新构建并更新 `ez-theme`。
