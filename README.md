# GitHub Backup Worker

[English](./README.en.md) | **简体中文**

零服务器的 GitHub 仓库自动备份方案。仓库 push 时由 GitHub Webhook 自动触发，把代码快照存入 R2、备份记录写入 D1；自带中英文管理面板，可手动备份、全量备份组织、下载与删除备份，并提供灾备锁定、自动巡检与补备、故障通知等可靠性能力。

## 功能

- **自动备份**：仓库 push 时由 GitHub Webhook 自动触发（HMAC-SHA256 签名校验）。
- **管理面板**：中英文即时切换；日志按仓库、作者/组织筛选，支持下载、删除、重试。
- **手动备份单库**：填写 `owner/repo` 即可，分支留空自动识别默认分支；已有最新备份时会提示是否强制重备。
- **全量备份组织**：自动跳过已备份最新代码的仓库，单次处理数量可调，完成后汇总成功 / 失败 / 跳过数量。
- **多 Token 绑定**：可为不同账号 / 组织绑定各自的 Token，适配跨账号、跨组织备份。
- **灾备锁定（WORM）**：备份可设置锁定天数（0–30），锁定期内禁止删除，自动清理也会跳过。
- **自动巡检与补备**：一键扫描全部备份记录，发现 R2 文件丢失会自动重试备份，并清理无效记录。
- **故障通知（双通道）**：主渠道支持钉钉 / Server酱 / Slack / Discord / 飞书，选「自定义」可对接任意 Webhook（包括自建转发 Worker、n8n 等）；另设独立的「灾备通知邮箱」作为第二通道，两路相互独立，都配置时同时发送，让通知本身也有一份备份。均支持一键测试。
- **空间熔断保护**：R2 占用超过上限时先自动清理冗余旧备份，仍不足则暂停备份并在页面告警。

## 管理面板效果

![管理面板（中文）](admin_web_CH.png)

## 前置条件

- Cloudflare 账号（免费额度即可；如需更大存储或更长执行时间，可升级付费计划）
- Node.js 18+
- （可选）GitHub Fine-grained Token：**仅在需要备份私有仓库、或避免单小时 API 限流时才需要配置**。只备份公开仓库无需 Token。

## 部署步骤

### 1. 克隆项目到本地

```bash
git clone https://github.com/ycscg-org/github-backup-worker.git
cd github-backup-worker
```

### 2. 登录 Wrangler

```bash
npx wrangler login
```

### 3. 创建 Cloudflare 资源

```bash
npx wrangler r2 bucket create github-backup-bucket
npx wrangler d1 create github-backup-db
npx wrangler kv namespace create bakgit-status-kv
```

- `d1 create` 会输出 `database_id`，下一步填入 `wrangler.toml`。
- `kv namespace create` 会输出 KV 的 `id`，下一步填入 `wrangler.toml`。

> 如果你使用非默认名称创建资源，请以命令实际输出的名称与 ID 为准，下一步要逐项对应。

### 4. 修改配置文件（⚠️ 最重要的一步）

打开根目录的 `wrangler.toml`，把域名与各项资源 ID 换成你自己账号下的资源（仓库中已填作者自用的示例值）。注释里已写明运行时版本、默认入口与自定义域名的取舍，完整模板如下：

```toml
name = "github-backup-worker"
main = "src/index.js"

# 运行时行为版本：决定 Cloudflare Workers 采用哪套运行时语义。
# 升级此项等于一次运行时升级，请单独提交并回归测试备份、下载、通知、面板四项功能。
compatibility_date = "2026-11-30"

# 开启灾备通知邮箱的发送能力（发件地址在管理面板中填写）
# EMAIL 是绑定名（对应代码中的 env.EMAIL），不是邮箱地址，请勿修改。
[[send_email]]
name = "EMAIL"

# ────────────────默认访问入口设置 ────────────────
# 此处已加注释，没有显式声明 workers_dev 和 preview_urls 设置，
# 无自定义域名的用户首次部署会自动获得默认免费的 *.workers.dev 地址。
#workers_dev = true
#preview_urls = false

# ──────────────── 自定义域名设置 ────────────────
# 方式：Custom Domain，部署时由 Cloudflare 自动为该 Worker 创建
# 代理（橙色云）DNS 记录并签发证书，不需要先去 DNS 里手动添加记录。
# 前置条件：你的自定义主域名已托管在 Cloudflare 账号。
# 注意：若你没有自定义域名、或只想通过 Cloudflare 提供的默认免费 *.workers.dev
# 地址访问（中国大陆网络下常无法访问，境外正常），把下面三行注释掉即可。
[[routes]]
pattern = "fkgit.ai99cn.com"   # 替换为你的自定义域名，否则会报错
custom_domain = true

# 静态资源目录：目录内文件随部署一起上传，命中时由边缘直接返回、不执行 Worker；
# 缓存时长在 public/_headers 中配置（logo 已设为 1 年）。
[assets]
directory = "./public"
binding = "ASSETS"

# 绑定 D1 数据库：控制台 D1 → 你的数据库页面可看到 Database ID
[[d1_databases]]
binding = "DB"
database_name = "github-backup-db"
database_id = "66666f4a-d0f9-486d-8541-137199dd8468"   # 替换为你的 D1 Database ID

# 绑定 R2 存储桶：填写你创建的桶名
[[r2_buckets]]
binding = "BUCKET"
bucket_name = "github-backup-bucket"   # 替换为你在第 3 步创建的桶名

# 绑定 KV 命名空间：控制台 Workers & Pages → KV 可看到 Namespace ID
[[kv_namespaces]]
binding = "KV"
id = "7109ce428e324caa821c8bd2722a236b"   # 替换为你自己创建的 KV 命名空间 ID

```

逐项说明（三个绑定名 `DB`、`BUCKET`、`KV` 都必须保持原样，改了代码会取不到）：

- **`database_id`**：执行 `npx wrangler d1 list`，复制 `github-backup-db` 的 UUID 填入。
- **`bucket_name`**：执行 `npx wrangler r2 bucket list`，填入你创建的桶名。
- **`id`（KV）**：填入 `kv namespace create` 输出的 ID。
- **`routes`（自定义域名）**：把 `pattern` 改成你自己的「子域名 + 主域名」（Custom Domain 写法**不带 `/*`**），部署时 Cloudflare 会自动创建并托管该主机名的代理 DNS 记录、签发证书，无需在控制台手动绑定。若该主机名上已有旧的 A / AAAA / CNAME 记录，或 Worker → Settings → Domains & Routes 里留有同名路由，需先删除，否则部署报 `already has externally managed DNS records`（code 100117）。没有自定义域名就注释掉这三行，用 `*.workers.dev` 地址访问。
- **`[assets]`（静态资源）**：仓库已附带 `public/` 目录（含页面 logo 与 `_headers`），保持默认即可。目录内文件随部署上传，命中时由边缘直接返回、不执行 Worker，缓存时长由 `_headers` 控制（logo 为 1 年）。**缺少 `public/` 目录会导致部署报错**；若不需要静态 logo，可连同本段一起删除。

> Secret 与各组织的 Token 都在第 6 步配置，本文件不需要 `[vars]`。

### 5. 初始化 D1 表结构

```bash
npx wrangler d1 execute github-backup-db --remote --file=./init.sql
```

`init.sql` 会创建两张表并建立索引：

- `backups`：备份记录（`repo_name`、`branch`、`file_name`、`file_size`、`status`、`error_msg`、`created_at`）。
- `settings`：面板设置（键值存储，新增键无需改表结构）。

### 6. 设置 Secret

本项目**只需两个必填 Secret**：`WEBHOOK_SECRET` 和 `ADMIN_PASSWORD`。均通过 `wrangler secret put` 逐条写入，执行后终端提示 `Enter a secret value:`，粘贴内容回车即可（输入过程不回显）；重复执行同名命令会覆盖旧值。

#### 6.1 设置 WEBHOOK_SECRET（必填）

`WEBHOOK_SECRET` 用于校验 GitHub Webhook 的 HMAC-SHA256 签名，需要一串足够随机的字符串：

```bash
# 方式一：openssl（macOS/Linux 自带）
openssl rand -hex 32

# 方式二：Node.js（已装 Node 时可用）
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

复制输出，写入 Secret（务必与第 8 步 Webhook 配置中的 Secret 一致）：

```bash
npx wrangler secret put WEBHOOK_SECRET
```

#### 6.2 设置 ADMIN_PASSWORD（必填）

`ADMIN_PASSWORD` 是管理面板登录密码，自定义为任意不易猜到的字符串（建议含大小写字母、数字，长度 12 位以上）。

```bash
npx wrangler secret put ADMIN_PASSWORD
```

#### 6.3（可选）为要备份的账号 / 组织绑定 Token

只备份公开仓库可跳过本节，Worker 会以游客身份拉取代码。需要备份**私有仓库**或使用**「全量备份组织」**时，才需要为对应的账号 / 组织绑定 Token。

**第一步：生成 Fine-grained Token**

1. 登录 GitHub，右上角头像 → **Settings** → 左侧栏底部 **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**。
2. 填写 **Token name**（如 `github-backup-worker`），设置 **Expiration**（建议 90 天）。
3. **Resource owner**：选择要备份的账号或组织。**一个 Token 只能绑定一个 owner**，要备份多个账号 / 组织就分别生成多个 Token。
4. **Repository access**：选 **All repositories**，或 **Only select repositories** 只授权要备份的仓库。
5. **Permissions** → **Repository permissions**：把 **Contents** 设为 **Read-only**（读取代码所必需）；**Metadata** 会随之一并授予，无需手动勾选（列出组织仓库也依赖它）。
6. 点击底部 **Generate token**，页面显示一串以 `github_pat_` 开头的 Token，**只显示一次，请立即复制保存**。
7. 若 **Resource owner** 选的是组织、且该组织要求审批 Fine-grained Token，Token 会先处于待批准状态，需组织管理员批准后才能访问该组织的私有仓库。

**第二步：写入 Secret**

用任意名字把 Token 写进 Secret（命名只能含大写字母、数字、下划线）：

```bash
npx wrangler secret put GITHUB_TOKEN_USER_A     # 粘贴上一步生成的 github_pat_xxx
```

**第三步：在管理面板绑定**

打开管理面板的「GitHub Token 绑定配置」，一行一条填写「账号 / 组织名 = Secret 键名」，点「保存绑定配置」生效：

```text
ycscg-org = GITHUB_TOKEN_USER_A
other-org = GITHUB_TOKEN_ORG_A
```

- 绑定关系保存在 D1 中，**不写进 `wrangler.toml`**；保存时会校验对应的 Secret 确实存在。
- 未绑定的账号 / 组织以游客身份访问，只能备份公开仓库。
- 注意：**「全量备份组织」要求该组织已绑定 Token**，未绑定会被拒绝，以避免误输组织名导致大量无效备份。

### 7. 部署

```bash
npx wrangler deploy
```

部署后得到 `https://github-backup-worker.<你的子域>.workers.dev`。自定义域名已在 `wrangler.toml` 的 `[[routes]]`（`custom_domain = true`）中声明，部署时会自动创建该主机名的代理 DNS 记录并签发证书，无需在控制台手动绑定；换域名只改这一处，重新 `deploy` 即可。

> **中国大陆网络环境下 `*.workers.dev` 可能无法访问**（DNS 污染或连接被阻断），请改用自定义域名访问；该地址在境外可正常打开。第 8 步 Webhook 的 Payload URL 也建议统一填自定义域名，避免日后排查混乱。

### 8. 配置 GitHub Webhook

有两种方式：

**方式 A：仓库级配置（适合少量仓库）**

目标仓库 → Settings → Webhooks → Add webhook：

- **Payload URL**：`https://<你的Worker地址>/webhook`
- **Content type**：`application/json`
- **Secret**：与 `WEBHOOK_SECRET` 一致
- **Events**：Just the push event

**方式 B：组织级配置（推荐，适合多仓库批量备份）**

多个仓库建议集中到一个 GitHub Organization 下，然后配置组织级 Webhook：

1. 进入 Organization 页面 → Settings → Webhooks → Add webhook。
2. 填写相同的 Payload URL、Content type 和 Secret。
3. 触发事件选择 Just the push event 并保存。

配置完成后，该组织下所有仓库（含将来新建的）在 push 时都会自动触发备份，无需逐个设置。

## 使用管理面板

访问 Worker 根路径，输入 `ADMIN_PASSWORD` 登录即可。右上角可切换中英文。

- **手动备份单库**：填 `owner/repo`，分支可留空；提交后按钮显示实际使用的分支，完成时弹窗提示结果并自动刷新日志。
- **自动巡检与补备**：点击「自动巡检与补备」，扫描全部记录；发现 R2 文件丢失时自动重试备份，无法补备的无效记录会被清理，结束后汇总数量。
- **全量备份组织**：填组织名并设置「单次最多备份」数量（默认 10，范围 1–100），系统只补齐有更新的仓库，完成后汇总结果；该组织需已在绑定配置中配置 Token。
- **系统设置**：
  - 「R2 最大可用空间」：可用于备份的空间上限（GB），默认 8。多个 Worker 共用同一 R2 桶时，请扣除其他项目占用。
  - 「每个仓库/分支最多保留备份」：每个（仓库、分支）保留的成功备份条数，默认 5。调低并保存时，会先弹窗提示将删除的数量，确认后后台批量删除（同时删 R2 文件与 D1 记录）。
  - 「空间不足时最少保留备份」：空间不足触发自动清理时，每个（仓库、分支）至少保留的份数，默认等于「最多保留」值。等于上限时不会自动删除任何备份（宁可熔断），调小后才允许删到该数量。
  - 「失败记录最多保留」：每个（仓库、分支）保留的失败记录条数，默认 10，范围 0–100；设为 0 会清空全部历史失败记录。
  - 「灾备锁定天数」：备份文件锁定天数，0 表示不锁，最大 30。锁定期内的备份无法删除，也不会被自动清理。
  - 「故障通知」：备份失败时的通知渠道，下拉选择后填写目标并点「测试」验证（点「测试」会先自动保存当前设置），留空则不通知。支持的渠道：
    - **钉钉**：目标填机器人的 `access_token`（地址 `access_token=` 后面的部分）。
    - **Server酱 / PushPlus**：目标填 SendKey。
    - **Slack / Discord / 飞书**：目标填完整 Webhook URL。
    - **自定义**：填完整 URL 与 Content-Type，body 模板支持 `{{message}}`、`{{title}}` 占位符；可用于对接自建转发 Worker、n8n / Make / Zapier、其它邮件服务 API 等。
  - 「灾备通知邮箱」：与主渠道相互独立的第二通道，用来给故障通知本身做备份。含独立的启用开关、发件地址、收件地址，以及独立的「测试」「保存」按钮，这两个按钮只作用于邮箱设置，不会牵动系统设置区。主渠道与灾备邮箱各自判断：都配置则同时发送，只配置其中一个就只发那一个。配置方法见下方「启用灾备通知邮箱」。
- **日志列表**：失败记录置顶显示；成功记录可「下载」或「删除」，失败记录可「重试」或「删除」。

## Secret 一览

| 名称 | 必填 | 说明 |
|---|---|---|
| `WEBHOOK_SECRET` | 是 | Webhook HMAC 签名校验密钥 |
| `ADMIN_PASSWORD` | 是 | 管理面板登录密码 |
| 自定义名称（如 `GITHUB_TOKEN_USER_A`） | 否 | 为指定账号 / 组织绑定的专用 Token，需在面板「绑定配置」中引用 |

- 组织与 Token 的绑定关系保存在管理面板（D1 的 `settings` 表），不写在 `wrangler.toml` 中。

### 启用灾备通知邮箱（可选）

「灾备通知邮箱」是独立于主渠道的第二通道，需额外做两步配置（仅用钉钉/Slack/Server酱等 Webhook 渠道可跳过）：

1. **确认 `wrangler.toml` 中已有发信绑定**（仓库默认已包含，无需改动；`name = "EMAIL"` 是绑定名，对应代码里的 `env.EMAIL`，不是发件地址）：

   ```toml
   [[send_email]]
   name = "EMAIL"
   ```

2. **在 Cloudflare 后台接入「电子邮件发送」服务**：

   - 进入 **计算（Compute）→ 电子邮件服务（Email Service）→ 电子邮件发送（Email Sending）**，点「接入域名」，从本账号已托管的域名中选一个并确认。Cloudflare 会自动在 `cf-bounce.你的域名` 子域写入退信 MX、SPF 与 DKIM 记录（通常 5–15 分钟生效，最长 24 小时）。
   - 发信与收信是两项独立服务：这一步只管发信，与收信用的「电子邮件路由（Email Routing）」互不影响，不需要为收信开启任何东西。
   - 在 **电子邮件路由（Email Routing）→ 目标地址（Destination addresses）** 中添加你要收信的邮箱（QQ、163、Gmail 均可），Cloudflare 会发一封验证邮件，点邮件里的链接完成验证。已验证地址为账号级共享，最多 200 个，验证一次长期有效。

   > 若你部署的 Worker 版本**已经带上了** `send_email` 绑定，接入发信域名后**无需再次部署**即可发信；只有绑定是这次新加的，才需要执行一次 `npx wrangler deploy`。

3. **面板配置**：在管理面板的「灾备通知邮箱」区勾选启用，发件地址填该域名下的任意地址（如 `alert@yourdomain.com`，无需在 Cloudflare 额外创建此邮箱），收件地址填你已验证的目标邮箱（多个用逗号分隔），点「测试」验证或点「保存」生效。

**免费计划限制**：Workers Free 只能发往账号内已验证的目标地址，免费且不计配额；要发给任意未验证地址需升级 Workers Paid。

## 已知限制

- 只处理 `refs/heads/*` 的 push 事件，不处理 tag、分支删除等；只有被推送过的分支才会产生备份。
- 无定时全量备份（仅 Webhook 触发；如需定时，需自行实现 `scheduled` 处理器）。
- Worker 单次请求有 CPU 时长上限，超大仓库可能超时。
- 备份是 GitHub 提供的 tarball 快照，非完整 Git 仓库（无 `.git` 历史，也没有 tag）。
- tarball 快照不含 Git LFS 的实体文件（只留下 LFS 指针文本）与子模块内容（子模块目录为空），这两类数据需另行备份。

## 免费额度与安全加固

部署后各操作的 Cloudflare 免费额度消耗测算、各项额度触顶门槛，以及防止额度被滥用的 WAF 速率限制建议，详见 [资源消耗测算与安全加固](RESOURCE-LIMITS.md)。

## License

MIT
