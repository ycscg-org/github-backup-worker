# GitHub Backup Worker

**English** | [简体中文](./README.md)

A serverless automatic backup solution for GitHub repositories. Each push triggers a GitHub Webhook, which stores a code snapshot in R2 and writes a backup record to D1. It ships with a bilingual admin panel for manual backups, full-organization backups, download and deletion, plus reliability features such as WORM disaster-recovery locking, automated audit and re-backup, and failure notifications.

## Features

- **Automatic backup**: triggered by a GitHub Webhook on push (HMAC-SHA256 signature verification).
- **Admin panel**: instant Chinese / English switching; logs filterable by repository and by author/organization, with download, delete, and retry.
- **Manual single-repo backup**: just fill in `owner/repo`; leave the branch empty to auto-detect the default branch. If the latest backup already exists, you are asked whether to force a re-backup.
- **Full-organization backup**: automatically skips repositories already backed up at the latest code; the per-run batch size is configurable, and a summary of succeeded / failed / skipped is shown at the end.
- **Multi-token binding**: bind a separate token to each account / organization, covering cross-account and cross-organization backups.
- **WORM lock (disaster recovery)**: each backup can be locked for 0–30 days; locked backups cannot be deleted and are skipped by automatic cleanup.
- **Automated audit and re-backup**: one click scans all backup records; if an R2 file is missing it re-runs the backup automatically and prunes invalid records.
- **Failure notifications (dual-channel)**: the primary channel supports DingTalk, ServerChan/PushPlus, Slack, Discord, and Feishu, and **Custom** targets any Webhook (including a self-hosted relay Worker, n8n, etc.). A separate **Backup Email** channel serves as an independent second path, so notifications have a backup of their own — if both are configured, alerts are sent to both. One-click test available for each.
- **Storage circuit breaker**: when R2 usage exceeds the limit, redundant old backups are cleaned automatically first; if still insufficient, backups are paused and a warning is shown on the page.

## Admin Panel Preview

![Admin panel (English)](admin_web_EN.png)

## Prerequisites

- A Cloudflare account (the free tier is enough; upgrade to a paid plan for more storage or longer execution time)
- Node.js 18+
- (Optional) A GitHub Fine-grained Token: **needed only when you want to back up private repositories or avoid the hourly API rate limit**. Backing up public repositories only requires no token.

## Deployment Steps

### 1. Clone the project locally

```bash
git clone https://github.com/ycscg-org/github-backup-worker.git
cd github-backup-worker
```

### 2. Log in to Wrangler

```bash
npx wrangler login
```

### 3. Create the Cloudflare resources

```bash
npx wrangler r2 bucket create github-backup-bucket
npx wrangler d1 create github-backup-db
npx wrangler kv namespace create bakgit-status-kv
```

- `d1 create` prints a `database_id`; fill it into `wrangler.toml` in the next step.
- `kv namespace create` prints the KV `id`; fill it into `wrangler.toml` in the next step.

> If you create the resources under non-default names, use the names and IDs actually printed by the commands — the next step maps them one by one.

### 4. Edit the configuration file (⚠️ the most important step)

Open `wrangler.toml` in the root directory and replace the domain and resource IDs with your own resources (the committed file already contains the author's own values as examples). The comments spell out the trade-offs for the runtime version, the default endpoint, and the custom domain. The full template is below:

```toml
name = "github-backup-worker"
main = "src/index.js"

# Runtime behavior version: selects which set of Cloudflare Workers runtime semantics applies.
# Upgrading this is a runtime upgrade: commit it on its own and re-test all four features —
# backup, download, notifications, and the admin panel.
compatibility_date = "2026-11-30"

# Enable outbound email for the backup email channel (the sender address is set in the admin panel).
# EMAIL is the binding name (i.e. env.EMAIL in code), not an email address — leave it as is.
[[send_email]]
name = "EMAIL"

# ──────────────── Default access endpoint ────────────────
# Both settings are commented out here: with neither workers_dev nor
# preview_urls declared, users who have no custom domain automatically get the free default
# *.workers.dev address on their first deploy.
#workers_dev = true
#preview_urls = false

# ──────────────── Custom domain ────────────────
# Method: Custom Domain. On deploy, Cloudflare automatically creates the proxied
# (orange-cloud) DNS record for this Worker and issues the certificate — no manual DNS record
# is needed. Prerequisite: your custom apex domain is already hosted in your Cloudflare account.
# Note: if you have no custom domain, or you only want to use the free default *.workers.dev
# address (often unreachable from mainland China, fine outside), comment out the three lines below.
[[routes]]
pattern = "fkgit.ai99cn.com"   # replace with your custom domain, otherwise the deploy will fail
custom_domain = true

# Static assets: files in this directory are uploaded with each deploy and served directly
# from the edge when matched, without invoking the Worker. The cache duration is configured
# in public/_headers (logo: 1 year).
[assets]
directory = "./public"
binding = "ASSETS"

# Bind the D1 database: the Database ID is shown on your database page under D1 in the dashboard.
[[d1_databases]]
binding = "DB"
database_name = "github-backup-db"
database_id = "66666f4a-d0f9-486d-8541-137199dd8468"   # replace with your D1 Database ID

# Bind the R2 bucket: enter the bucket name you created.
[[r2_buckets]]
binding = "BUCKET"
bucket_name = "github-backup-bucket"   # replace with the bucket name you created in step 3

# Bind the KV namespace: the Namespace ID is shown under Workers & Pages → KV in the dashboard.
[[kv_namespaces]]
binding = "KV"
id = "7109ce428ea324caa821c8bd2722a236b"   # replace with the KV Namespace ID you created

```

Item by item (all three binding names `DB`, `BUCKET`, and `KV` must be kept as-is, or the code cannot find them):

- **`database_id`**: run `npx wrangler d1 list` and copy the UUID of `github-backup-db`.
- **`bucket_name`**: run `npx wrangler r2 bucket list` and use the bucket name you created.
- **`id` (KV)**: use the ID printed by `kv namespace create`.
- **`routes` (custom domain)**: change `pattern` to your own "subdomain + root domain" (the Custom Domain form **has no `/*`**). On deploy, Cloudflare automatically creates and manages the proxied DNS record for that hostname and issues the certificate — no manual binding in the dashboard. If the hostname already has an old A / AAAA / CNAME record, or a same-named route under Worker → Settings → Domains & Routes, delete it first, or deployment fails with `already has externally managed DNS records` (code 100117). If you have no custom domain, comment out these three lines and use the `*.workers.dev` address.
- **`[assets]` (static assets)**: the repo ships with a `public/` directory (the page logo plus `_headers`) — keep the default. Files in it are uploaded with each deploy and served directly from the edge when matched, without invoking the Worker; the cache duration is controlled by `_headers` (logo: 1 year). **A missing `public/` directory makes the deploy fail**; if you do not want the static logo, delete this block together with the directory.

> Secrets and per-organization tokens are configured in step 6; this file needs no `[vars]`.

### 5. Initialize the D1 schema

```bash
npx wrangler d1 execute github-backup-db --remote --file=./init.sql
```

`init.sql` creates two tables and their indexes:

- `backups`: backup records (`repo_name`, `branch`, `file_name`, `file_size`, `status`, `error_msg`, `created_at`).
- `settings`: panel settings (key-value store; adding new keys needs no schema change).

### 6. Set the Secrets

This project needs only **two required Secrets**: `WEBHOOK_SECRET` and `ADMIN_PASSWORD`. Each is written with `wrangler secret put`; the terminal prompts `Enter a secret value:`, paste the value and press Enter (the input is not echoed). Running the same command again overwrites the old value.

#### 6.1 Set WEBHOOK_SECRET (required)

`WEBHOOK_SECRET` verifies the HMAC-SHA256 signature of GitHub Webhooks and needs a sufficiently random string:

```bash
# Option 1: openssl (ships with macOS/Linux)
openssl rand -hex 32

# Option 2: Node.js (available when Node is installed)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Copy the output and write it into the Secret (it must match the Secret in the step 8 Webhook configuration):

```bash
npx wrangler secret put WEBHOOK_SECRET
```

#### 6.2 Set ADMIN_PASSWORD (required)

`ADMIN_PASSWORD` is the admin panel login password. Choose any hard-to-guess string (mixed case plus digits, 12+ characters recommended).

```bash
npx wrangler secret put ADMIN_PASSWORD
```

#### 6.3 (Optional) Bind a Token to the accounts / organizations you want to back up

Skip this section if you only back up public repositories — the Worker will fetch code as an anonymous visitor. A Token is needed only for backing up **private repositories** or using **"Full-organization backup"**, bound to the corresponding account / organization.

**Step 1: Generate a Fine-grained Token**

1. Log in to GitHub → avatar in the top-right → **Settings** → **Developer settings** at the bottom of the left sidebar → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
2. Fill in a **Token name** (e.g. `github-backup-worker`) and set an **Expiration** (90 days recommended).
3. **Resource owner**: choose the account or organization to back up. **A Token can bind only one owner**, so generate a separate Token for each account / organization.
4. **Repository access**: choose **All repositories**, or **Only select repositories** to authorize just the repositories to back up.
5. **Permissions** → **Repository permissions**: set **Contents** to **Read-only** (required to read code); **Metadata** is granted along with it and needs no manual selection (listing organization repositories also relies on it).
6. Click **Generate token** at the bottom. The page shows a Token starting with `github_pat_`; **it is shown only once, so copy and save it immediately**.
7. If **Resource owner** is an organization that requires approval for Fine-grained Tokens, the Token first sits in a pending state and needs an organization administrator's approval before it can access that organization's private repositories.

**Step 2: Write it into a Secret**

Store the Token under any name (the name may contain only uppercase letters, digits, and underscores):

```bash
npx wrangler secret put GITHUB_TOKEN_USER_A     # paste the github_pat_xxx generated above
```

**Step 3: Bind it in the admin panel**

Open "GitHub Token Binding Config" in the admin panel and fill in one line per binding as "account / organization = Secret key name", then click "Save Bindings" to apply:

```text
ycscg-org = GITHUB_TOKEN_USER_A
other-org = GITHUB_TOKEN_ORG_A
```

- Bindings are stored in D1 and **are not written into `wrangler.toml`**; saving verifies that the referenced Secret actually exists.
- Unbound accounts / organizations are accessed as an anonymous visitor and can back up public repositories only.
- Note: **"Full-organization backup" requires the organization to have a Token bound** — an unbound organization is rejected, to avoid a mistyped organization name producing a flood of invalid backups.

### 7. Deploy

```bash
npx wrangler deploy
```

After deployment you get `https://github-backup-worker.<your-subdomain>.workers.dev`. The custom domain is already declared in `wrangler.toml` (`[[routes]]` with `custom_domain = true`); Cloudflare creates the proxied DNS record and certificate during deploy, with no manual binding in the dashboard. To switch domains, change that one line and `deploy` again.

> **On mainland China networks, `*.workers.dev` may be unreachable** (DNS pollution or blocked connections); use your custom domain instead. The address opens normally from outside mainland China. For the Webhook Payload URL in step 8, using the custom domain is also recommended.

### 8. Configure the GitHub Webhook

Two options:

**Option A: Repository-level configuration (good for a few repositories)**

Target repository → Settings → Webhooks → Add webhook:

- **Payload URL**: `https://<your Worker address>/webhook`
- **Content type**: `application/json`
- **Secret**: the same as `WEBHOOK_SECRET`
- **Events**: Just the push event

**Option B: Organization-level configuration (recommended for many repositories)**

For multiple repositories, gather them under one GitHub Organization and configure an organization-level Webhook:

1. Go to the Organization page → Settings → Webhooks → Add webhook.
2. Fill in the same Payload URL, Content type, and Secret.
3. Choose Just the push event as the trigger and save.

Once configured, every repository in the organization (including ones created later) triggers a backup automatically on push — no per-repository setup needed.

## Using the Admin Panel

Visit the Worker root path and log in with `ADMIN_PASSWORD`. The top-right corner switches between Chinese and English.

- **Manual single-repo backup**: enter `owner/repo`; the branch may be left empty. After submitting, the button shows the branch actually used, and a dialog reports the result and refreshes the log automatically.
- **Automated audit and re-backup**: click "Automated Audit & Re-backup" to scan all records; if an R2 file is missing it re-runs the backup automatically, invalid records that cannot be recovered are pruned, and a count summary is shown at the end.
- **Full-organization backup**: enter the organization name and set the "max backups per run" count (default 10, range 1–100); the system only fills in repositories that have updates and summarizes the result. The organization must already have a Token configured in the binding config.
- **System settings**:
  - "R2 max available space": the storage cap available for backups (GB), default 8. If several Workers share one R2 bucket, subtract what the other projects use.
  - "Max backups kept per repo/branch": the number of successful backups kept per (repository, branch), default 5. When you lower it and save, a dialog first shows how many will be deleted; after confirmation they are deleted in the background (removing both the R2 files and the D1 records).
  - "Minimum backups kept when space is low": the number kept per (repository, branch) at least, when low space triggers automatic cleanup; defaults to the "max backups kept" value. When it equals the cap, no backup is deleted automatically (it would rather trip the breaker); only after lowering it are deletions down to that count allowed.
  - "Max failed records kept": the number of failed records kept per (repository, branch), default 10, range 0–100. Setting it to 0 clears all historical failed records.
  - "WORM lock days": how many days backup files are locked; 0 means unlocked, maximum 30. Backups within the lock period cannot be deleted and are skipped by automatic cleanup.
  - **Failure notification**: the channel used to notify about backup failures. Pick a channel from the dropdown, fill in the target, and click **Test** to verify (clicking **Test** saves the current settings first). Leave empty to disable. Supported channels:
    - **DingTalk**: put only the `access_token` part (the string after `access_token=` in the webhook URL).
    - **ServerChan / PushPlus**: put your SendKey.
    - **Slack / Discord / Feishu**: put the full Webhook URL.
    - **Custom**: provide a full URL, a Content-Type, and a body template with `{{message}}` / `{{title}}` placeholders; this works with self-hosted relay Workers, n8n / Make / Zapier, third-party mail APIs, etc.
  - **Backup Email**: an independent second channel that backs up the notifications themselves. It has its own enable switch, sender address, and recipient address, plus its own **Test** and **Save** buttons that affect only the email settings and never touch the System Settings area. The main channel and the backup email are evaluated independently: if both are configured, alerts go to both; if only one is configured, only that one is used. See "Enabling backup email notifications" below.
- **Log list**: failed records are pinned to the top; successful records can be "Downloaded" or "Deleted", failed records can be "Retried" or "Deleted".

## Secret Overview

| Name | Required | Description |
|---|---|---|
| `WEBHOOK_SECRET` | Yes | Webhook HMAC signature verification key |
| `ADMIN_PASSWORD` | Yes | Admin panel login password |
| Custom name (e.g. `GITHUB_TOKEN_USER_A`) | No | A dedicated Token bound to a specific account / organization, referenced in the panel's "Binding Config" |

- The binding between organizations and Tokens is stored in the admin panel (the D1 `settings` table), not in `wrangler.toml`.

### Enabling backup email notifications (optional)

The **Backup Email** channel is a second path independent of the main channel and requires two extra steps (skip this if you only use Webhook channels such as DingTalk / Slack / ServerChan):

1. **Confirm the send_email binding in `wrangler.toml`** (already included by default — no change needed; `name = "EMAIL"` is the binding identifier, i.e. `env.EMAIL` in code, not the sender address):

   ```toml
   [[send_email]]
   name = "EMAIL"
   ```

2. **Onboard the domain for Email Sending in the Cloudflare dashboard**:

   - Go to **Compute > Email Service > Email Sending**, click **Onboard Domain**, and pick a domain already managed in your account. Cloudflare automatically adds bounce MX, SPF, and DKIM records under the `cf-bounce.your-domain` subdomain (usually effective within 5–15 minutes, up to 24 hours).
   - Sending and receiving are separate services: this step only covers outbound mail and is independent of Email Routing (inbound). You do not need to enable anything for receiving.
   - Under **Email Routing > Destination addresses**, add each mailbox you want to receive notifications at (QQ, 163, Gmail, etc.). Cloudflare sends a verification email; click the link inside to verify. Verified addresses are shared at the account level, up to 200 total, and remain valid once verified.

   > If the Worker version you deployed **already includes** the `send_email` binding, no redeploy is needed after onboarding the sending domain; only a newly added binding requires running `npx wrangler deploy` once.

3. **Configure in the panel**: in the **Backup Email** section of the admin panel, tick the enable switch, set the sender address to any address under your domain (e.g. `alert@yourdomain.com` — you do not need to create this mailbox separately in Cloudflare), and set recipients to one or more of your verified addresses (separated by commas). Click **Test** to verify or **Save** to apply.

**Free-plan restriction**: Workers Free can only send to destination addresses verified under your account, for free and with no per-month cap; sending to arbitrary unverified addresses requires Workers Paid.

## Known Limitations

- Only `refs/heads/*` push events are handled; tags, branch deletions, etc. are not. Only branches that have been pushed produce backups.
- No scheduled full backup (Webhook-triggered only; implement a `scheduled` handler yourself if you need one).
- A single Worker request has a CPU time limit, so very large repositories may time out.
- Backups are tarball snapshots provided by GitHub, not full Git repositories (no `.git` history and no tags).
- The tarball snapshot does not include Git LFS objects (only the LFS pointer text is kept) or submodule contents (submodule directories are empty); back these up separately.

## Free Tier and Security Hardening

For the Cloudflare free-tier consumption of each operation after deployment, the thresholds at which each quota is hit, and WAF rate-limiting suggestions to prevent quota abuse, see [Resource Consumption Estimates and Security Hardening](RESOURCE-LIMITS.en.md).

## License

MIT
