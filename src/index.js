// GitHub Backup Worker v2.24 i18n版
import { dict } from './i18n.js';

/**
 * 后端翻译错误码为可读中文文本（告警通知使用）
 * 格式：errKey 或 errKey|param1|param2
 */
function translateError(raw) {
  if (!raw || typeof raw !== 'string') return String(raw);
  // 非错误码前缀的原始消息（如 Validation failed: xxx），原样返回
  if (!raw.startsWith('err')) return raw;
  const parts = raw.split('|');
  const key = parts[0];
  const params = parts.slice(1);
  const template = (dict.zh && dict.zh[key + 'Msg']) || (dict.zh && dict.zh[key]);
  if (!template) return raw;
  let text = template;
  // 按占位符位置替换：第一个参数替换 {repo} 或 {branch} 等
  const placeholders = ['repo', 'branch', 'org', 'status', 'msg', 'count', 'total', 'details', 'secretKey', 'line', 'content'];
  params.forEach((val, i) => {
    if (i < placeholders.length) {
      text = text.replace(new RegExp(`\\{${placeholders[i]}\\}`, 'g'), val);
    }
  });
  return text;
} 
const WORKER_VERSION = '2.24'; 
var BACKUP_RETAIN_COUNT_DEFAULT = 5;
var BACKUP_MIN_RETAIN_COUNT_DEFAULT = 5;
var BACKUP_FAILED_RETAIN_COUNT_DEFAULT = 10; 

// 支持的通知渠道（保存时据此校验，新增渠道只需在此追加）
var ALERT_CHANNELS = ['dingtalk','slack','discord','feishu','serverchan','custom'];

// ---------- 工具 ----------
// 按用户显式选择的通知渠道构造请求；不再隐式按域名猜平台
// channel: dingtalk | slack | discord | feishu | serverchan | custom
// target: 对 dingtalk 填 access_token；对 slack/discord/feishu/custom 填完整 Webhook URL；对 serverchan 填 SendKey
// customTemplate: 仅 custom 时使用，格式 "Content-Type\n{{body模板含{{message}}}}",如 "application/json\n{"content":"{{message}}"}"
function buildAlertPayload(channel, target, customTemplate, message, title) {
  let contentType = 'text/plain';
  let payload = message;
  let url;

  const esc = (s) => JSON.stringify(s); // JSON 字符串转义辅助

  switch (channel) {
    case 'dingtalk':
      url = `https://oapi.dingtalk.com/robot/send?access_token=${encodeURIComponent(target)}`;
      contentType = 'application/json';
      payload = JSON.stringify({ msgtype: 'text', text: { content: message } });
      break;

    case 'slack':
      url = target; // 完整 Webhook URL
      contentType = 'application/json';
      payload = JSON.stringify({ text: message });
      break;

    case 'discord':
      url = target;
      contentType = 'application/json';
      payload = JSON.stringify({ content: message });
      break;

    case 'feishu':
      url = target;
      contentType = 'application/json';
      payload = JSON.stringify({ msg_type: 'text', content: { text: message } });
      break;

    case 'serverchan':
      url = `https://sctapi.ftqq.com/${encodeURIComponent(target)}.send`;
      contentType = 'application/x-www-form-urlencoded';
      payload = `title=${encodeURIComponent(title)}&desp=${encodeURIComponent(message)}`;
      break;

    case 'custom':
    default:
      url = target;
      if (customTemplate && customTemplate.includes('\n')) {
        const idx = customTemplate.indexOf('\n');
        contentType = customTemplate.slice(0, idx).trim() || 'application/json';
        let tpl = customTemplate.slice(idx + 1);
        payload = tpl.replace(/\{\{message\}\}/g, JSON.stringify(message).slice(1, -1))
                     .replace(/\{\{title\}\}/g, JSON.stringify(title).slice(1, -1));
      } else if (customTemplate && customTemplate.trim()) {
        // 只填了 Content-Type，没填 body 模板 → 纯文本 body
        contentType = customTemplate.trim();
        payload = message;
      } else {
        contentType = 'text/plain';
        payload = message;
      }
      break;
  }

  return { url, contentType, payload };
}

// 统一发送入口：邮件走 Cloudflare Email 绑定(env.EMAIL)，其余渠道走 HTTP fetch
// emailFrom: 仅 email 渠道使用，必须是本 Cloudflare 账号域名下的发件地址
async function sendAlertNotification(env, channel, target, customTemplate, message, title) {
  const { url, contentType, payload } = buildAlertPayload(channel, target, customTemplate, message, title);
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': contentType }, body: payload });
  return { ok: res.ok, status: res.status, text: res.statusText };
}

// 灾备邮箱独立发送函数，与主渠道逻辑分离
async function sendBackupEmail(env, from, to, message, title) {
  if (!env.EMAIL) throw new Error('EMAIL_NOT_BOUND');
  const fromTrim = (from || '').trim();
  if (!fromTrim) throw new Error('EMAIL_FROM_MISSING');
  const toList = (to || '').split(/[,;\s]+/).map(s => s.trim()).filter(Boolean);
  if (toList.length === 0) throw new Error('EMAIL_TO_MISSING');
  await env.EMAIL.send({ from: fromTrim, to: toList, subject: title, text: message });
  return { ok: true, status: 200, text: 'sent' };
}

// 从数据库读取已保存的主渠道告警配置。测试发送与真实告警共用此函数，
// 保证两者使用同一份"已保存设置"，不受前端表单临时状态影响。
async function getAlertConfig(env) {
  const chRow = await env.DB.prepare("SELECT value FROM settings WHERE key = 'alert_channel'").first();
  const tgtRow = await env.DB.prepare("SELECT value FROM settings WHERE key = 'alert_webhook'").first();
  const tplRow = await env.DB.prepare("SELECT value FROM settings WHERE key = 'alert_template'").first();
  return {
    channel: (chRow && chRow.value) ? chRow.value : 'dingtalk',
    target: (tgtRow && tgtRow.value) ? tgtRow.value.trim() : '',
    template: (tplRow && tplRow.value) ? tplRow.value : ''
  };
}

// 从数据库读取灾备邮箱配置，独立于主渠道
async function getBackupEmailConfig(env) {
  const enabledRow = await env.DB.prepare("SELECT value FROM settings WHERE key = 'alert_email_enabled'").first();
  const fromRow = await env.DB.prepare("SELECT value FROM settings WHERE key = 'alert_email_from'").first();
  const toRow = await env.DB.prepare("SELECT value FROM settings WHERE key = 'alert_email_to'").first();
  return {
    enabled: (enabledRow && enabledRow.value) === 'true',
    from: (fromRow && fromRow.value) ? fromRow.value.trim() : '',
    to: (toRow && toRow.value) ? toRow.value.trim() : ''
  };
}

async function getGithubToken(env, owner) {
  try {
    const setting = await env.DB.prepare("SELECT value FROM settings WHERE key = 'org_token_map'").first();
    if (setting && setting.value) {
      const map = JSON.parse(setting.value);
      const secretKey = map[owner.toLowerCase()];
      if (secretKey && env[secretKey]) {
        return env[secretKey];
      }
    }
  } catch (e) {
    console.error("读取组织Token映射失败:", e);
  }
  
  // 如果全局 GITHUB_TOKEN 没设置，返回空字符串，交给请求头处理
  return env.GITHUB_TOKEN || "";
}

// 只查组织绑定映射，不回退全局 Token。用于"全量备份组织"的准入校验
async function getOrgBoundSecretKey(env, owner) {
  try {
    const setting = await env.DB.prepare("SELECT value FROM settings WHERE key = 'org_token_map'").first();
    if (setting && setting.value) {
      const map = JSON.parse(setting.value);
      const secretKey = map[owner.toLowerCase()];
      if (secretKey) return secretKey;
    }
  } catch (e) {
    console.error("读取组织Token映射失败:", e);
  }
  return null;
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const enc = new TextEncoder();
  const ab = enc.encode(a), bb = enc.encode(b);
  let diff = ab.length ^ bb.length;
  const len = Math.max(ab.length, bb.length);
  for (let i = 0; i < len; i++) {
    diff |= (ab[i] || 0) ^ (bb[i] || 0);
  }
  return diff === 0;
}

async function getRetainCount(env) {
  try {
    const setting = await env.DB.prepare("SELECT value FROM settings WHERE key = 'backup_retain_count'").first();
    if (setting && setting.value) {
      const val = parseInt(setting.value, 10);
      if (Number.isFinite(val) && val >= 1) return val;
    }
  } catch (e) {
    console.warn("读取保留数量设置失败，使用默认值:", e);
  }
  return BACKUP_RETAIN_COUNT_DEFAULT;
}

async function getWormLockDays(env) {
  try {
    const setting = await env.DB.prepare("SELECT value FROM settings WHERE key = 'worm_lock_days'").first();
    if (setting && setting.value !== undefined) {
      const val = parseInt(setting.value, 10);
      if (Number.isFinite(val) && val >= 0) return val;
    }
  } catch (e) {}
  return 0; 
}

async function getMinRetainCount(env) {
  let m = BACKUP_MIN_RETAIN_COUNT_DEFAULT;
  try {
    const setting = await env.DB.prepare("SELECT value FROM settings WHERE key = 'backup_min_retain_count'").first();
    if (setting && setting.value !== undefined) {
      const val = parseInt(setting.value, 10);
      if (Number.isFinite(val) && val >= 1) m = val;
    }
  } catch (e) {
    console.warn("读取最少保留数量设置失败，使用默认值 5:", e);
  }
  const n = await getRetainCount(env);
  return m > n ? n : m; 
}

async function getFailedRetainCount(env) {
  try {
    const setting = await env.DB.prepare("SELECT value FROM settings WHERE key = 'backup_failed_retain_count'").first();
    if (setting && setting.value !== undefined) {
      const val = parseInt(setting.value, 10);
      if (Number.isFinite(val) && val >= 0) return val;
    }
  } catch (e) {
    console.warn("读取失败记录保留数量设置失败，使用默认值:", e);
  }
  return BACKUP_FAILED_RETAIN_COUNT_DEFAULT;
}

function getSessionToken(request) {
  const cookie = request.headers.get("Cookie") || "";
  const m = cookie.match(/(?:^|;\s*)session=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

function isAuthed(request, env) {
  const token = getSessionToken(request);
  if (!token) return false;
  return timingSafeEqual(token, env.ADMIN_PASSWORD);
}

function sessionCookie(value, maxAge = 86400) {
  return `session=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}

function isValidBackupFileName(name) {
  if (typeof name !== "string" || name.length > 255) return false;
  if (name.includes("..")) return false;
  return /^[A-Za-z0-9._-]+\.tar\.gz$/.test(name);
}

async function parseJson(request) {
  try { return await request.json(); } catch { return null; }
}

// ---------- 入口 ----------
var index_default = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === "/webhook" && request.method === "POST") return await handleWebhook(request, env, ctx);
    if (pathname === "/login" && request.method === "POST") return await handleLogin(request, env);
    if (pathname === "/logout" && request.method === "POST") {
      return new Response(null, {
        status: 204,
        headers: { "Set-Cookie": "session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0" }
      });
    }
    if (pathname === "/" || pathname === "/admin") return await handleAdminUI(request, env);
    if (pathname === "/api/logs" && request.method === "GET") return await handleGetLogs(request, env);
    if (pathname === "/api/backup/download" && request.method === "GET") return await handleDownloadBackup(request, env);
    if (pathname === "/api/backup/delete" && request.method === "DELETE") return await handleDeleteBackup(request, env);
    if (pathname === "/api/backup/trigger" && request.method === "POST") return await handleTriggerBackup(request, env, ctx);
    if (pathname === "/api/backup/trigger-status" && request.method === "GET") return await handleTriggerStatus(request, env);
    if (pathname === "/api/backup/sync-org" && request.method === "POST") return await handleSyncOrg(request, env, ctx);
    if (pathname === "/api/backup/sync-status" && request.method === "GET") return await handleSyncStatus(request, env);
    if (pathname === "/api/backup/cleanup-count" && request.method === "POST") return await handleCountCleanup(request, env);
    if (pathname === "/api/backup/cleanup" && request.method === "POST") return await handleCleanupBackups(request, env, ctx);
    if (pathname === "/api/backup/cleanup-status" && request.method === "GET") return await handleCleanupStatus(request, env);
    if (pathname === "/api/settings" && request.method === "GET") return await handleGetSettings(request, env);
    if (pathname === "/api/settings" && request.method === "POST") return await handleSaveSettings(request, env);
    if (pathname === "/api/settings/check-space" && request.method === "POST") return await handleCheckSpace(request, env);
    if (pathname === "/api/backup/audit" && request.method === "POST") return await handleAuditBackups(request, env);
    if (pathname === "/api/settings/test-webhook" && request.method === "POST") {
      return await handleTestWebhook(request, env);
    }
    if (pathname === "/api/settings/test-backup-email" && request.method === "POST") {
      return await handleTestBackupEmail(request, env);
    }
    if (pathname === "/api/settings/check-secret" && request.method === "POST") {
      return await handleCheckSecret(request, env);
    }
    return new Response("Not Found", { status: 404 });
  }
};

// ---------- 登录 ----------
async function handleLogin(request, env) {
  const body = await parseJson(request);
  if (!body || typeof body.password !== "string") {
    return Response.json({ success: false, errorCode: 'errMissingPassword' }, { status: 400 });
  }
  if (!env.ADMIN_PASSWORD || !timingSafeEqual(body.password, env.ADMIN_PASSWORD)) {
    return Response.json({ success: false, errorCode: 'errPasswordWrong' }, { status: 401 });
  }
  return new Response(JSON.stringify({ success: true }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Set-Cookie": sessionCookie(env.ADMIN_PASSWORD)
    }
  });
}

// ---------- Webhook ----------
async function handleWebhook(request, env, ctx) {
  const event = request.headers.get("X-GitHub-Event");
  if (event && event !== "push") return new Response("Ignored event", { status: 200 });

  const raw = await request.text();
  const sigHeader = request.headers.get("X-Hub-Signature-256") || "";
  if (!env.WEBHOOK_SECRET || !sigHeader.startsWith("sha256=")) return new Response("Missing signature", { status: 401 });
  
  const expected = await hmacSha256Hex(env.WEBHOOK_SECRET, raw);
  if (!timingSafeEqual(sigHeader.slice(7), expected)) return new Response("Invalid signature", { status: 401 });

  let body;
  try { body = JSON.parse(raw); } catch { return new Response("Invalid JSON", { status: 400 }); }

  if (body.deleted || !body.ref || !body.ref.startsWith("refs/heads/")) return new Response("Ignored", { status: 200 });
  if (!body.repository || !body.repository.name || !body.repository.owner) return new Response("Missing repo info", { status: 400 });

  const branch = body.ref.slice("refs/heads/".length);
  const repoName = body.repository.name;
  const owner = body.repository.owner.login;

  ctx.waitUntil(performBackup(env, owner, repoName, branch, ""));
  return new Response("Backup triggered", { status: 200 });
}

async function hmacSha256Hex(secret, data) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, "0")).join("");
}

// ---------- 主渠道 Webhook 测试 ----------
async function handleTestWebhook(request, env) {
  if (!isAuthed(request, env)) return Response.json({ success: false, errorCode: "errUnauthorized" }, { status: 401 });
  try {
    // 测试与真实告警使用同一份"已保存"设置：统一从数据库读取，不依赖前端表单状态
    const { channel: alertChannel, target: alertTarget, template: alertTemplate } = await getAlertConfig(env);
    
    if (!alertTarget) {
      return Response.json({ success: false, errorCode: "errInvalidWebhook" }, { status: 400 });
    }
    // 完整 URL 类型校验 http 开头；钉钉填 access_token 不带 http、serverchan 填 sendkey 也不带
    if (["slack","discord","feishu","custom"].includes(alertChannel) && !alertTarget.startsWith("http")) {
      return Response.json({ success: false, errorCode: "errInvalidWebhook" }, { status: 400 });
    }

    const testMsg = "✅ This is a test message from GitHub Backup Worker. / 这是一条来自 GitHub Backup Worker 的测试消息。";
    const testTitle = "✅ Test / 测试成功";
    const sendResult = await sendAlertNotification(env, alertChannel, alertTarget, alertTemplate, testMsg, testTitle);

    if (sendResult.ok) {
      return Response.json({ success: true });
    } else {
      return Response.json({ success: false, errorCode: "errWebhookFailed", params: { status: sendResult.status, text: sendResult.text } }, { status: 500 });
    }
  } catch (e) {
    return Response.json({ success: false, errorCode: "errWebhookNetwork", params: { msg: e.message } }, { status: 500 });
  }
}

// ---------- 灾备邮箱测试 ----------
async function handleTestBackupEmail(request, env) {
  if (!isAuthed(request, env)) return Response.json({ success: false, errorCode: "errUnauthorized" }, { status: 401 });
  try {
    const { enabled, from, to } = await getBackupEmailConfig(env);
    if (!enabled) return Response.json({ success: false, errorCode: "errBackupEmailDisabled" }, { status: 400 });
    if (!from) return Response.json({ success: false, errorCode: "errMissingEmailFrom" }, { status: 400 });
    if (!to) return Response.json({ success: false, errorCode: "errMissingEmailTo" }, { status: 400 });
    if (!from.includes('@')) return Response.json({ success: false, errorCode: "errInvalidEmailFrom" }, { status: 400 });
    if (!to.includes('@')) return Response.json({ success: false, errorCode: "errInvalidEmailTo" }, { status: 400 });

    const testMsg = "✅ This is a backup email test from GitHub Backup Worker. / 这是一条来自 GitHub Backup Worker 的灾备邮箱测试消息。";
    const testTitle = "✅ Backup Email Test / 灾备邮箱测试成功";
    const sendResult = await sendBackupEmail(env, from, to, testMsg, testTitle);
    if (sendResult.ok) return Response.json({ success: true });
    return Response.json({ success: false, errorCode: "errEmailSendFailed", params: { status: sendResult.status, text: sendResult.text } }, { status: 500 });
  } catch (e) {
    return Response.json({ success: false, errorCode: "errEmailNetwork", params: { msg: e.message } }, { status: 500 });
  }
}

async function handleCheckSecret(request, env) {
  if (!isAuthed(request, env)) return Response.json({ success: false, errorCode: "errUnauthorized" }, { status: 401 });
  try {
    const body = await parseJson(request);
    const secretKey = body.secretKey;
    if (!secretKey) return Response.json({ success: false, errorCode: "errMissingSecretKey" }, { status: 400 });
    
    // 检查环境变量中是否真的有这个键
    if (env[secretKey] !== undefined && env[secretKey] !== "") {
      return Response.json({ success: true });
    } else {
      return Response.json({ success: false, errorCode: "errSecretNotFound" }, { status: 404 });
    }
  } catch (e) {
    return Response.json({ success: false, message: e.message }, { status: 500 });
  }
}

// ---------- 状态查询 ----------
async function handleTriggerStatus(request, env) {
  if (!isAuthed(request, env)) return Response.json({ status: "error", errorCode: "errUnauthorized" }, { status: 401 });
  if (!env.KV) return Response.json({ status: "error", errorCode: "errKvNotBound" }, { status: 500 });
  
  const result = await env.KV.get('manual_backup_result');
  if (!result) return Response.json({ status: 'pending' });
  
  const parsed = JSON.parse(result);
  if (parsed.status === 'done' || parsed.status === 'error') await env.KV.delete('manual_backup_result');
  return Response.json(parsed);
}

async function handleSyncStatus(request, env) {
  if (!isAuthed(request, env)) return Response.json({ status: "error", errorCode: "errUnauthorized" }, { status: 401 });
  if (!env.KV) return Response.json({ status: "error", errorCode: "errKvNotBound" }, { status: 500 });
  
  const result = await env.KV.get('sync_result');
  if (!result) return Response.json({ status: 'pending' });
  
  const parsed = JSON.parse(result);
  if (parsed.status === 'done' || parsed.status === 'error') await env.KV.delete('sync_result');
  return Response.json(parsed);
}

async function handleCleanupStatus(request, env) {
  if (!isAuthed(request, env)) return Response.json({ status: "error", errorCode: "errUnauthorized" }, { status: 401 });
  if (!env.KV) return Response.json({ status: "error", errorCode: "errKvNotBoundCleanup" }, { status: 500 });
  
  const result = await env.KV.get('cleanup_result');
  if (!result) return Response.json({ status: 'pending' });
  
  const parsed = JSON.parse(result);
  if (parsed.status === 'done' || parsed.status === 'error') await env.KV.delete('cleanup_result');
  return Response.json(parsed);
}

// ---------- 巡检 ----------
async function handleAuditBackups(request, env) {
  if (!isAuthed(request, env)) return Response.json({ success: false, errorCode: "errUnauthorized" }, { status: 401 });
  try {
    const { results } = await env.DB.prepare("SELECT id, repo_name, branch, file_name, created_at FROM backups WHERE status IN ('done','success')").all();
    let missingCount = 0; let recoveredCount = 0; let deletedCount = 0;

    for (const row of results) {
      const file = await env.BUCKET.head(row.file_name);
      if (!file) {
        missingCount++;
        const latestBackup = await env.DB.prepare(
          "SELECT id, file_name FROM backups WHERE repo_name = ? AND branch = ? AND status IN ('done','success') AND id != ? ORDER BY created_at DESC LIMIT 1"
        ).bind(row.repo_name, row.branch, row.id).first();

        let safeToDelete = false;
        if (latestBackup) {
          const latestFile = await env.BUCKET.head(latestBackup.file_name);
          if (latestFile) safeToDelete = true;
        }

        if (!safeToDelete) {
          const [owner, repoName] = row.repo_name.split('/');
          try {
            const backupResult = await performBackup(env, owner, repoName, row.branch, "");
            if (backupResult.status === 'done') {
              recoveredCount++;
              safeToDelete = true; 
            } else {
              // 👇 补备失败时，把具体的错误信息记录下来
              console.warn(`[巡检] 补备失败 ${row.repo_name}: ${backupResult.message}`);
            }
          } catch (e) {
            console.error(`[巡检] 补备异常: ${row.repo_name}`, e);
          }
        }

        if (safeToDelete) {
          await env.DB.prepare("DELETE FROM backups WHERE id = ?").bind(row.id).run();
          deletedCount++;
        }
      }
    }
    return Response.json({ success: true, errorCode: "auditComplete", params: { missing: missingCount, recovered: recoveredCount, deleted: deletedCount } });
  } catch (e) {
    return Response.json({ success: false, message: e.message }, { status: 500 });
  }
}

// ---------- 手动备份 ----------
async function handleTriggerBackup(request, env, ctx) {
  if (!isAuthed(request, env)) return Response.json({ success: false, errorCode: "errUnauthorized" }, { status: 401 });
  try {
    const body = await parseJson(request);
    const repoFullName = (body.repo || "").trim();
    const branch = (body.branch || "").trim();
    const force = body.force === true;

    if (!repoFullName || !repoFullName.includes("/")) {
      return Response.json({ success: false, errorCode: "errRepoFormat" }, { status: 400 });
    }

    const [owner, repoName] = repoFullName.split("/");
    if (!owner || !repoName) {
      return Response.json({ success: false, errorCode: "errRepoFormat" }, { status: 400 });
    }

    // 前置拦截：先带 Token 查，如果没权限，以游客身份再查一次
    let repoRes = await fetch(`https://api.github.com/repos/${owner}/${repoName}`, {
      headers: {
        "Authorization": `token ${await getGithubToken(env, owner)}`,
        "Accept": "application/vnd.github.v3+json",
        "User-Agent": "github-backup-worker-cloudflare"
      }
    });

    if (repoRes.status === 404 || repoRes.status === 401) {
      repoRes = await fetch(`https://api.github.com/repos/${owner}/${repoName}`, {
        headers: {
          "Accept": "application/vnd.github.v3+json",
          "User-Agent": "github-backup-worker-cloudflare"
        }
      });
    }

    if (repoRes.status === 404) {
      return Response.json({ 
        success: false, 
        errorCode: 'errRepoNotFoundMsg', 
        params: { repo: `${owner}/${repoName}` } 
      }, { status: 404 });
    }
    // 如果不是 404，哪怕是 401 (Token过期)、403 (限流)、500 (GitHub宕机)，都往下放行！
    // 让 performBackup 去处理并落库。

    let actualBranch = branch || "main";
    if (repoRes.ok) {
      // 如果能拿到返回，顺便解析一下真实的默认分支，这是最精确的
      const repoInfo = await repoRes.json();
      actualBranch = branch || repoInfo.default_branch;
      
      // 如果不需要强制备份，检查一下是否有最新的，有就弹窗让用户确认
      if (!force) {
        const existing = await env.DB.prepare(
          "SELECT created_at FROM backups WHERE repo_name = ? AND status IN ('done','success') ORDER BY created_at DESC LIMIT 1"
        ).bind(`${owner}/${repoName}`).first();

        if (existing) {
          const lastBackupTime = new Date(existing.created_at).getTime();
          const repoPushedAt = new Date(repoInfo.pushed_at).getTime();
          if (lastBackupTime >= repoPushedAt) {
            return Response.json({ 
              success: true, 
              needConfirm: true, 
              actualRepo: `${owner}/${repoName}`,
              actualBranch: actualBranch
            });
          }
        }
      }
    }

    if (env.KV) {
      await env.KV.delete('manual_backup_result');
      await env.KV.put('manual_backup_result', JSON.stringify({ status: 'pending' }), { expirationTtl: 300 });
    }

    ctx.waitUntil((async () => {
      try {
        // 交给内部去处理 401，内部 catch 会写入 D1
        const result = await performBackup(env, owner, repoName, actualBranch, "");
        if (env.KV) {
          await env.KV.put('manual_backup_result', JSON.stringify({
            status: result.status,
            repo: result.repo,
            branch: result.branch,
            fileName: result.fileName,
            fileSize: result.fileSize,
            message: result.message
          }), { expirationTtl: 300 });
        }
      } catch (e) {
        console.error("手动备份失败:", e);
        if (env.KV) {
          await env.KV.put('manual_backup_result', JSON.stringify({ status: 'error', message: e.message }), { expirationTtl: 300 });
        }
      }
    })());

    return Response.json({ success: true, branch: actualBranch, kv: !!env.KV });
  } catch (e) {
    return Response.json({ success: false, message: e.message }, { status: 500 });
  }
}

// ---------- 组织全量备份 ----------
async function handleSyncOrg(request, env, ctx) {
  if (!isAuthed(request, env)) return Response.json({ success: false, errorCode: "errUnauthorized" }, { status: 401 });
  try {
    const body = await parseJson(request);
    const orgName = (body.org || "").trim();
    const limit = parseInt(body.limit, 10) || 10; 

    if (!orgName) return Response.json({ success: false, errorCode: "errInputOrgName" }, { status: 400 });

    // 👇 组织全量备份准入：必须有该组织的绑定记录，不回退全局 Token
    const boundSecretKey = await getOrgBoundSecretKey(env, orgName);
    if (!boundSecretKey) {
      return Response.json({ 
        success: false, 
        errorCode: "errOrgBackupRequiresToken" 
      }, { status: 403 });
    }

    const token = env[boundSecretKey] || "";
    if (!token) {
      // 绑定存在但环境变量里没有这个 Secret（可能被删了），也不能继续
      return Response.json({ success: false, errorCode: "errSecretNotFound" }, { status: 400 });
    }

    const checkRes = await fetch(`https://api.github.com/orgs/${orgName}/repos?per_page=1`, {
      headers: { "Authorization": `token ${token}`, "Accept": "application/vnd.github.v3+json", "User-Agent": "github-backup-worker-cloudflare" }
    });

    if (checkRes.status === 404) return Response.json({ success: false, errorCode: 'errOrgNotFoundMsg', params: { org: orgName } }, { status: 404 });
    if (!checkRes.ok && checkRes.status !== 403) return Response.json({ success: false, message: `GitHub API error: ${checkRes.status}` }, { status: 500 });
    const scopesHeader = checkRes.headers.get('x-oauth-scopes');
    const hasRepoScope = !scopesHeader ? true : scopesHeader.split(',').map(s => s.trim()).includes('repo');

    if (env.KV) {
      await env.KV.delete('sync_result');
      await env.KV.put('sync_result', JSON.stringify({ status: 'pending' }), { expirationTtl: 300 });
    }

    ctx.waitUntil(performOrgSync(env, orgName, limit, hasRepoScope));
    return Response.json({ success: true, message: `Task submitted for ${orgName}` });
  } catch (e) {
    return Response.json({ success: false, message: e.message }, { status: 500 });
  }
}

async function performOrgSync(env, orgName, limit, hasRepoScope = true) {
  let successCount = 0; let failedCount = 0; let skipped = 0;
  try {
    if ((await env.DB.prepare("SELECT value FROM settings WHERE key = 'backup_paused'").first())?.value === 'true') throw new Error("errTaskTerminated");

    const boundSecretKey = await getOrgBoundSecretKey(env, orgName);
    if (!boundSecretKey) throw new Error("errOrgBackupRequiresToken");
    const orgToken = env[boundSecretKey] || "";
    if (!orgToken) throw new Error("errSecretNotFound");

    const res = await fetch(`https://api.github.com/orgs/${orgName}/repos?per_page=100&sort=updated`, {
      headers: { "Authorization": `token ${orgToken}`, "Accept": "application/vnd.github.v3+json", "User-Agent": "github-backup-worker-cloudflare" }
    });

    if (!res.ok) throw new Error(`errOrgFetchFailed|${res.status}|${res.statusText}`);
    const repos = await res.json();

    for (const repo of repos) {
      if ((await env.DB.prepare("SELECT value FROM settings WHERE key = 'backup_paused'").first())?.value === 'true') throw new Error("errTaskAborted");
      if (successCount + failedCount >= limit) break;

      const existing = await env.DB.prepare("SELECT created_at FROM backups WHERE repo_name = ? AND status IN ('done','success') ORDER BY created_at DESC LIMIT 1").bind(repo.full_name).first();
      if (existing) {
        const lastBackupTime = new Date(existing.created_at).getTime();
        const repoPushedAt = new Date(repo.pushed_at).getTime();
        if (lastBackupTime >= repoPushedAt) { skipped++; continue; }
      }

      try {
        const result = await performBackup(env, repo.owner.login, repo.name, repo.default_branch || "main", repo.clone_url, orgToken);
        if (result.status === 'done') successCount++; else failedCount++;
      } catch (e) { failedCount++; }
    }

    if ((await env.DB.prepare("SELECT value FROM settings WHERE key = 'backup_paused'").first())?.value === 'true') {
      if (env.KV) await env.KV.put('sync_result', JSON.stringify({ status: 'error', errorCode: 'errSyncAbortedMsg', params: { success: successCount, failed: failedCount } }), { expirationTtl: 300 });
      return;
    }

    // 👇 成功分支：warning 加在这里
    if (env.KV) await env.KV.put('sync_result', JSON.stringify({
      status: 'done',
      successCount, failedCount, skipped,
      total: successCount + failedCount,
      org: orgName,
      warning: hasRepoScope ? null : 'errTokenNoRepoScope'
    }), { expirationTtl: 300 });

  } catch (e) {
    console.error("全量备份组织失败:", e);

    let errCode = e.message;
    if (errCode.startsWith('errOrgFetchFailed|')) {
      const parts = errCode.split('|');
      errCode = `获取组织仓库列表失败: ${parts[1]} ${parts[2]}`;
    }

    try {
      await env.DB.prepare(
        "INSERT INTO backups (repo_name, branch, file_name, file_size, status, error_msg, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
      ).bind(`[组织全量] ${orgName}`, "-", "-", 0, "error", errCode, new Date().toISOString()).run();
    } catch (dbErr) {
      console.error("组织失败信息落库失败:", dbErr);
    }

    if (env.KV) {
      await env.KV.put('sync_result', JSON.stringify({ 
        status: 'error', 
        message: `备份任务失败：${errCode}，已成功备份 ${successCount} 个，失败 ${failedCount} 个`
      }), { expirationTtl: 300 });
    }
  }
}

// ---------- 统计待清理备份数量 ----------
async function handleCountCleanup(request, env) {
  if (!isAuthed(request, env)) return Response.json({ success: false, errorCode: "errUnauthorized" }, { status: 401 });
  try {
    const body = await parseJson(request);
    const newRetainCount = parseInt(body.backup_retain_count, 10);
    const newFailedRetainCount = parseInt(body.backup_failed_retain_count, 10);
    if (!Number.isFinite(newRetainCount) || newRetainCount < 1) return Response.json({ success: false, errorCode: "errValidRetain" }, { status: 400 });
    if (!Number.isFinite(newFailedRetainCount) || newFailedRetainCount < 0) return Response.json({ success: false, errorCode: "errValidFailedRetain" }, { status: 400 });

    const { results: successToDelete } = await env.DB.prepare(`WITH RankedBackups AS (SELECT id, file_name, ROW_NUMBER() OVER (PARTITION BY repo_name, branch ORDER BY created_at DESC) as rn FROM backups WHERE status IN ('done','success')) SELECT COUNT(*) as count FROM RankedBackups WHERE rn > ?`).bind(newRetainCount).all();
    
    let failedDeleteCount = 0;
    if (newFailedRetainCount === 0) {
      const { results: failedCount } = await env.DB.prepare(`SELECT COUNT(*) as count FROM backups WHERE status IN ('error','failed')`).all();
      failedDeleteCount = failedCount[0]?.count || 0;
    } else {
      const { results: failedToDelete } = await env.DB.prepare(`WITH RankedFailed AS (SELECT id, ROW_NUMBER() OVER (PARTITION BY repo_name, branch ORDER BY created_at DESC) as rn FROM backups WHERE status IN ('error','failed')) SELECT COUNT(*) as count FROM RankedFailed WHERE rn > ?`).bind(newFailedRetainCount).all();
      failedDeleteCount = failedToDelete[0]?.count || 0;
    }

    const successDeleteCount = successToDelete[0]?.count || 0;
    return Response.json({ success: true, successDeleteCount, failedDeleteCount, deleteCount: successDeleteCount + failedDeleteCount, willCleanup: (successDeleteCount + failedDeleteCount) > 0 });
  } catch (e) {
    return Response.json({ success: false, message: e.message }, { status: 500 });
  }
}

// ---------- 执行批量清理 ----------
async function handleCleanupBackups(request, env, ctx) {
  if (!isAuthed(request, env)) return Response.json({ success: false, errorCode: "errUnauthorized" }, { status: 401 });
  try {
    const body = await parseJson(request);
    const newRetainCount = parseInt(body.backup_retain_count, 10);
    const newFailedRetainCount = parseInt(body.backup_failed_retain_count, 10);
    let newMinRetainCount = parseInt(body.backup_min_retain_count, 10);
    if (!Number.isFinite(newMinRetainCount) || newMinRetainCount < 1) newMinRetainCount = 1;
    if (newMinRetainCount > newRetainCount) newMinRetainCount = newRetainCount;
    
    if (!Number.isFinite(newRetainCount) || newRetainCount < 1) return Response.json({ success: false, errorCode: "errValidRetain" }, { status: 400 });
    if (!Number.isFinite(newFailedRetainCount) || newFailedRetainCount < 0) return Response.json({ success: false, errorCode: "errValidFailedRetain" }, { status: 400 });

    if (env.KV) {
      await env.KV.delete('cleanup_result');
      await env.KV.put('cleanup_result', JSON.stringify({ status: 'pending' }), { expirationTtl: 600 });
    }
    ctx.waitUntil(performCleanupBackups(env, newRetainCount, newFailedRetainCount, newMinRetainCount));
    return Response.json({ success: true, errorCode: "errCleanupSubmitted", kv: !!env.KV });
  } catch (e) {
    return Response.json({ success: false, message: e.message }, { status: 500 });
  }
}

async function performCleanupBackups(env, retainCount, failedRetainCount, minRetainCount) {
  let deletedSuccessCount = 0; let deletedFailedCount = 0; let failedCount = 0; let errorMsg = "";
  try {
    await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('backup_retain_count', ?)").bind(retainCount.toString()).run();
    await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('backup_min_retain_count', ?)").bind(minRetainCount.toString()).run(); 
    await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('backup_failed_retain_count', ?)").bind(failedRetainCount.toString()).run();

    const { results: successToDelete } = await env.DB.prepare(`WITH RankedBackups AS (SELECT id, file_name, file_size, created_at, ROW_NUMBER() OVER (PARTITION BY repo_name, branch ORDER BY created_at DESC) as rn FROM backups WHERE status IN ('done','success')) SELECT id, file_name, created_at FROM RankedBackups WHERE rn > ? ORDER BY rn ASC`).bind(retainCount).all();
    const lockDays = await getWormLockDays(env);

    for (const backup of successToDelete) {
      if (lockDays > 0) {
        const expiryTime = new Date(backup.created_at || Date.now()).getTime() + lockDays * 24 * 60 * 60 * 1000;
        if (Date.now() < expiryTime) continue;
      }
      try {
        await env.BUCKET.delete(backup.file_name);
        await env.DB.prepare("DELETE FROM backups WHERE id = ?").bind(backup.id).run();
        deletedSuccessCount++;
      } catch (e) {
        failedCount++;
      }
    }

    let failedToDelete = [];
    if (failedRetainCount === 0) {
      const { results } = await env.DB.prepare(`SELECT id FROM backups WHERE status IN ('error','failed') ORDER BY created_at ASC`).all();
      failedToDelete = results;
    } else {
      const { results } = await env.DB.prepare(`WITH RankedFailed AS (SELECT id, ROW_NUMBER() OVER (PARTITION BY repo_name, branch ORDER BY created_at DESC) as rn FROM backups WHERE status IN ('error','failed')) SELECT id FROM RankedFailed WHERE rn > ? ORDER BY rn ASC`).bind(failedRetainCount).all();
      failedToDelete = results;
    }

    for (const record of failedToDelete) {
      try {
        await env.DB.prepare("DELETE FROM backups WHERE id = ?").bind(record.id).run();
        deletedFailedCount++;
      } catch (e) { failedCount++; }
    }

    let resultMsg = `清理完成：成功删除 ${deletedSuccessCount + deletedFailedCount} 条记录`;
    if (env.KV) await env.KV.put('cleanup_result', JSON.stringify({ status: 'done', deletedCount: deletedSuccessCount + deletedFailedCount, deletedSuccessCount, deletedFailedCount, failedCount, message: resultMsg }), { expirationTtl: 300 });
  } catch (e) {
    errorMsg = e.message;
    if (env.KV) await env.KV.put('cleanup_result', JSON.stringify({ status: 'error', message: `清理失败：${errorMsg}，已成功删除 ${deletedSuccessCount + deletedFailedCount} 条记录` }), { expirationTtl: 300 });
  }
}

// ---------- 旧备份清理（单库触发） ----------
async function cleanupOldBackups(env, repoFullName, branch) {
  try {
    const retainCount = await getRetainCount(env);
    const { results: oldBackups } = await env.DB.prepare(`SELECT id, file_name, created_at FROM backups WHERE repo_name = ? AND branch = ? AND status IN ('done','success') ORDER BY created_at DESC LIMIT -1 OFFSET ?`).bind(repoFullName, branch, retainCount).all();
    const lockDays = await getWormLockDays(env);

    for (const backup of oldBackups) {
      if (lockDays > 0) {
        const expiryTime = new Date(backup.created_at || Date.now()).getTime() + lockDays * 24 * 60 * 60 * 1000;
        if (Date.now() < expiryTime) continue;
      }
      try {
        await env.BUCKET.delete(backup.file_name);
        await env.DB.prepare("DELETE FROM backups WHERE id = ?").bind(backup.id).run();
      } catch (e) {}
    }

    const failedRetainCount = await getFailedRetainCount(env);
    let failedRecordsToDelete = [];
    if (failedRetainCount === 0) {
      const { results } = await env.DB.prepare(`SELECT id FROM backups WHERE repo_name = ? AND branch = ? AND status IN ('error','failed') ORDER BY created_at ASC`).bind(repoFullName, branch).all();
      failedRecordsToDelete = results;
    } else {
      const { results } = await env.DB.prepare(`SELECT id FROM backups WHERE repo_name = ? AND branch = ? AND status IN ('error','failed') ORDER BY created_at DESC LIMIT -1 OFFSET ?`).bind(repoFullName, branch, failedRetainCount).all();
      failedRecordsToDelete = results;
    }
    
    for (const record of failedRecordsToDelete) {
      try { await env.DB.prepare("DELETE FROM backups WHERE id = ?").bind(record.id).run(); } catch (e) {}
    }
  } catch (e) {}
}

// ---------- 备份执行 ----------
async function performBackup(env, owner, repoName, branch, cloneUrl, tokenOverride) {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const fileName = `${owner}-${repoName}-${branch}-${timestamp}.tar.gz`;
  const repoFullName = `${owner}/${repoName}`;
  let status = "error"; let errorMsg = ""; let fileSize = 0;
  
  try {
    if (!env.BUCKET) throw new Error("R2 BUCKET binding is missing");

    const pauseCheck = await env.DB.prepare("SELECT value FROM settings WHERE key = 'backup_paused'").first();
    if (pauseCheck && pauseCheck.value === 'true') throw new Error("errBackupPaused");

    await checkAndCleanSpace(env, 1024 * 100);

    const token = (typeof tokenOverride === 'string') ? tokenOverride : await getGithubToken(env, owner);
    let commitSha = "unknown";
    let isPrivate = false;
    let tokenValid = false;

    // ===== 第一步：预检 Token 有效性（GET /user 是唯一稳定返回 401 的时机）=====
    if (token) {
      try {
        const userRes = await fetch('https://api.github.com/user', {
          headers: { "Authorization": `token ${token}`, "Accept": "application/vnd.github.v3+json", "User-Agent": "github-backup-worker-cloudflare" }
        });
        if (userRes.status === 401) {
          throw new Error("errTokenInvalidOrExpiredMsg");
        }
        if (userRes.ok) {
          tokenValid = true;
        }
      } catch (e) {
        // 如果已经抛出我们自己的错误码，直接透传
        if (typeof e.message === 'string' && e.message.startsWith('errTokenInvalidOrExpired')) {
          throw e;
        }
        // 网络错误不阻断主流程，交给后续请求判定
        console.warn('预检 /user 失败:', e.message);
      }

      // Token 有效时顺便检查是否带 repo scope（通过 X-OAuth-Scopes 响应头）
      try {
        // 用一个轻量接口顺便取 scope（commits 接口若有权限就能看到）
        const scopeCheck = await fetch(`https://api.github.com/repos/${owner}/${repoName}`, {
          headers: { "Authorization": `token ${token}`, "Accept": "application/vnd.github.v3+json", "User-Agent": "github-backup-worker-cloudflare" }
        });
        if (scopeCheck.ok) {
          const repoMeta = await scopeCheck.json();
          isPrivate = !!repoMeta.private;
          const scopes = scopeCheck.headers.get('X-OAuth-Scopes');
          if (isPrivate && scopes && !scopes.split(',').map(s => s.trim()).includes('repo')) {
            throw new Error("errTokenNoRepoScopeMsg");
          }
        } else if (scopeCheck.status === 403) {
          const remaining = scopeCheck.headers.get('X-RateLimit-Remaining');
          if (remaining === '0') {
            throw new Error("errGithubRateLimitMsg");
          }
        } else if (scopeCheck.status === 451) {
          throw new Error("errGithubBlockedMsg|" + repoFullName);
        } else if (scopeCheck.status === 404) {
          // Token 有效但仓库 404：要么真不存在，要么 Token 无访问权限（例如 fine-grained 未勾选该仓库）
          // 尝试游客身份访问确认是不是公开库
          const anonCheck = await fetch(`https://api.github.com/repos/${owner}/${repoName}`, {
            headers: { "Accept": "application/vnd.github.v3+json", "User-Agent": "github-backup-worker-cloudflare" }
          });
          if (anonCheck.ok) {
            // 公开库但带 Token 反而 404？一般不会发生，异常情况下走游客请求
            isPrivate = false;
          } else {
            throw new Error("errRepoAccessDenied|" + repoFullName);
          }
        }
      } catch (e) {
        if (typeof e.message === 'string' && (e.message.startsWith('errTokenNoRepoScope') || e.message.startsWith('errGithubRateLimit') || e.message.startsWith('errGithubBlocked') || e.message.startsWith('errRepoAccessDenied'))) {
          throw e;
        }
        console.warn('仓库预检失败:', e.message);
      }
    } else {
      // 无 Token：先尝试游客身份探测仓库
      try {
        const anonRepoCheck = await fetch(`https://api.github.com/repos/${owner}/${repoName}`, {
          headers: { "Accept": "application/vnd.github.v3+json", "User-Agent": "github-backup-worker-cloudflare" }
        });
        if (anonRepoCheck.status === 404) {
          // 先查分支能否访问，若仓库本身能访问是分支问题；这里 404 = 仓库确实不存在或私有
          // 没有 Token 无法区分私有库，但直接给出"未配置 Token"比"仓库不存在"更准确
          throw new Error("errNoGithubTokenMsg");
        }
        if (anonRepoCheck.status === 403) {
          const remaining = anonRepoCheck.headers.get('X-RateLimit-Remaining');
          if (remaining === '0') {
            throw new Error("errGithubRateLimitMsg");
          }
        }
        if (anonRepoCheck.status === 451) {
          throw new Error("errGithubBlockedMsg|" + repoFullName);
        }
        if (anonRepoCheck.ok) {
          const repoMeta = await anonRepoCheck.json();
          isPrivate = !!repoMeta.private;
          // 如果探测结果显示是私有库但又没有 Token，提示需要配置 Token
          if (isPrivate) {
            throw new Error("errNoGithubTokenMsg");
          }
        }
      } catch (e) {
        if (typeof e.message === 'string' && (e.message.startsWith('errNoGithubToken') || e.message.startsWith('errGithubRateLimit') || e.message.startsWith('errGithubBlocked'))) {
          throw e;
        }
        console.warn('无Token仓库探测失败:', e.message);
      }
    }

    // ===== 第二步：查询提交 SHA，顺带识别分支不存在 =====
    try {
      const commitHeaders = {
        "Accept": "application/vnd.github.v3+json",
        "User-Agent": "github-backup-worker-cloudflare"
      };
      if (token) commitHeaders["Authorization"] = `token ${token}`;
      const commitRes = await fetch(`https://api.github.com/repos/${owner}/${repoName}/commits/${branch}`, { headers: commitHeaders });
      if (commitRes.ok) {
        commitSha = (await commitRes.json()).sha || "unknown";
      } else if (commitRes.status === 422 || commitRes.status === 404) {
        // 422 = 分支不存在（GitHub 返回"Unprocessable Entity"：No commit found for SHA/branch）
        throw new Error(`errBranchNotFoundMsg|${repoFullName}|${branch}`);
      } else if (commitRes.status === 401 && token) {
        throw new Error("errTokenInvalidOrExpiredMsg");
      } else if (commitRes.status === 403) {
        const remaining = commitRes.headers.get('X-RateLimit-Remaining');
        if (remaining === '0') {
          throw new Error("errGithubRateLimitMsg");
        }
      }
    } catch (e) {
      if (typeof e.message === 'string' && (e.message.startsWith('errBranchNotFound') || e.message.startsWith('errTokenInvalid') || e.message.startsWith('errGithubRateLimit'))) {
        throw e;
      }
      console.warn('获取 commit 失败，继续:', e.message);
    }

    // ===== 第三步：下载 tarball =====
    const tarballUrl = `https://api.github.com/repos/${owner}/${repoName}/tarball/refs/heads/${branch}`;
    const requestHeaders = {
      "Accept": "application/vnd.github.v3+json",
      "User-Agent": "github-backup-worker-cloudflare"
    };
    if (token) {
      requestHeaders["Authorization"] = `token ${token}`;
    }

    let response = await fetch(tarballUrl, { headers: requestHeaders });

    // 仅在"已确认是公开库"时才降级为游客重试，避免无意义请求掩盖真实错误
    if (!response.ok && tokenValid && !isPrivate && (response.status === 404 || response.status === 401)) {
      response = await fetch(tarballUrl, {
        headers: {
          "Accept": "application/vnd.github.v3+json",
          "User-Agent": "github-backup-worker-cloudflare"
        }
      });
    }

    // 精准错误分类
    if (!response.ok) {
      if (response.status === 401) {
        throw new Error("errTokenInvalidOrExpiredMsg");
      }
      if (response.status === 403) {
        const remaining = response.headers.get('X-RateLimit-Remaining');
        if (remaining === '0') {
          throw new Error("errGithubRateLimitMsg");
        }
        throw new Error("errRepoAccessDenied|" + repoFullName);
      }
      if (response.status === 404) {
        // 走到这里说明前面 commits 接口可能没被走到（网络异常兜底），再次尝试判断分支
        throw new Error(`errBranchNotFoundMsg|${repoFullName}|${branch}`);
      }
      if (response.status === 451) {
        throw new Error("errGithubBlockedMsg|" + repoFullName);
      }
      if (response.status === 429) {
        throw new Error("errGithubRateLimitMsg");
      }
      throw new Error(`errGithubApi|${response.status}`);
    }

    const lengthHeader = response.headers.get("Content-Length");
    const contentLength = lengthHeader ? Number(lengthHeader) : NaN;

    if (Number.isFinite(contentLength) && contentLength > 0) {
      await checkAndCleanSpace(env, contentLength);
    }

    const lockDays = await getWormLockDays(env);
    let objectLock = undefined;
    if (lockDays > 0) {
      const lockDate = new Date(); lockDate.setDate(lockDate.getDate() + lockDays);
      objectLock = { retainUntilDate: lockDate.toISOString(), mode: "COMPLIANCE" };
    }

    if (Number.isFinite(contentLength) && contentLength > 0) {
      const { readable, writable } = new FixedLengthStream(contentLength);
      const piping = response.body.pipeTo(writable);
      await env.BUCKET.put(fileName, readable, {
        httpMetadata: { contentType: "application/gzip" },
        customMetadata: { "repo": repoFullName, "branch": branch, "backup_time": new Date().toISOString(), "commit_sha": commitSha, "format": "tarball", "source_url": `https://github.com/${repoFullName}` },
        objectLock: objectLock 
      });
      await piping;
      fileSize = contentLength;
    } else {
      const buf = await response.arrayBuffer();
      fileSize = buf.byteLength;
      await checkAndCleanSpace(env, fileSize);
      await env.BUCKET.put(fileName, new Uint8Array(buf), {
        httpMetadata: { contentType: "application/gzip" },
        customMetadata: { "repo": repoFullName, "branch": branch, "backup_time": new Date().toISOString(), "commit_sha": commitSha, "format": "tarball", "source_url": `https://github.com/${repoFullName}` },
        objectLock: objectLock 
      });
    }

    try {
      if (fileSize <= 0) throw new Error("File size is 0");
      const checkObj = await env.BUCKET.get(fileName, { range: { offset: 0, length: 2 } });
      if (!checkObj) throw new Error("Cannot read back from R2");
      const bytes = new Uint8Array(await checkObj.arrayBuffer());
      if (bytes[0] !== 31 || bytes[1] !== 139) throw new Error("Invalid gzip header format");
      status = "done";
      errorMsg = "errBackupSuccessMsg";
    } catch (verifyError) {
      throw new Error(`Validation failed: ${verifyError.message}`);
    }

  } catch (e) {
    status = "error"; 
    errorMsg = e.message;
    
    // 发送失败通知：主渠道和灾备邮箱独立判断，都配置就都发送
    try {
      const readableError = translateError(errorMsg);
      const msg = `🚨 [GitHub 灾备告警]\n仓库：${repoFullName}\n分支：${branch}\n错误：${readableError}`;
      const title = "🚨 GitHub灾备告警";
      
      // 1. 主渠道发送（钉钉/Server酱/Slack/Discord/飞书/自定义）
      try {
        const { channel, target, template: tpl } = await getAlertConfig(env);
        const canSendMain = !!target && (["slack","discord","feishu","custom"].includes(channel) ? target.startsWith('http') : true);
        if (canSendMain) {
          await sendAlertNotification(env, channel, target, tpl, msg, title);
        } else {
          console.warn("[main alert skipped] incomplete main notification config, channel=" + channel + " hasTarget=" + !!target);
        }
      } catch (mainAlertError) {
        console.error("发送主渠道告警失败，不影响备份主流程:", mainAlertError);
      }
      
      // 2. 灾备邮箱发送（独立配置，与主渠道互不影响）
      try {
        const { enabled: emailEnabled, from: emailFrom, to: emailTo } = await getBackupEmailConfig(env);
        const canSendEmail = emailEnabled && emailFrom && emailFrom.includes('@') && emailTo && emailTo.includes('@');
        if (canSendEmail) {
          await sendBackupEmail(env, emailFrom, emailTo, msg, title);
        } else {
          console.warn("[backup email skipped] incomplete backup email config, enabled=" + emailEnabled + " hasFrom=" + !!emailFrom + " hasTo=" + !!emailTo);
        }
      } catch (emailAlertError) {
        console.error("发送灾备邮箱告警失败，不影响备份主流程:", emailAlertError);
      }
    } catch (alertError) {
      console.error("告警发送整体异常，不影响备份主流程:", alertError);
    }
  } finally {
    try {
      if (env.DB) {
        await env.DB.prepare("INSERT INTO backups (repo_name, branch, file_name, file_size, status, error_msg, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(repoFullName, branch, fileName, fileSize, status, errorMsg, new Date().toISOString()).run();
        await cleanupOldBackups(env, repoFullName, branch);
      }
    } catch (dbError) {
      if (!errorMsg) errorMsg = dbError.message; status = "error";
    }
  }

  return { status, repo: repoFullName, branch, fileName, fileSize, message: errorMsg };
}

async function checkAndCleanSpace(env, incomingSize = 0) {
  const setting = await env.DB.prepare("SELECT value FROM settings WHERE key = 'r2_max_gb'").first();
  const maxGB = parseFloat(setting ? setting.value : "8");
  const maxBytes = maxGB * 1024 * 1024 * 1024;
  
  const { total } = await env.DB.prepare("SELECT SUM(file_size) as total FROM backups WHERE status IN ('done','success')").first();
  let currentSize = total || 0;

  if (currentSize + incomingSize <= maxBytes) {
    const pauseCheck = await env.DB.prepare("SELECT value FROM settings WHERE key = 'backup_paused'").first();
    if (pauseCheck && pauseCheck.value === 'true') await env.DB.prepare("UPDATE settings SET value = 'false' WHERE key = 'backup_paused'").run();
    return;
  }

  const pauseState = await env.DB.prepare("SELECT value FROM settings WHERE key = 'backup_paused'").first();
  if (pauseState && pauseState.value === 'true') throw new Error("errBackupPaused");

  const minRetain = await getMinRetainCount(env);
  const retainN = await getRetainCount(env);
  
  if (minRetain >= retainN) {
    await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('backup_paused', 'true')").run();
    throw new Error("errBackupSpaceFull");
  }

  const { results: redundantBackups } = await env.DB.prepare(`WITH RankedBackups AS (SELECT id, file_name, file_size, created_at, ROW_NUMBER() OVER (PARTITION BY repo_name, branch ORDER BY created_at DESC) as rn FROM backups WHERE status IN ('done','success')) SELECT id, file_name, file_size, created_at FROM RankedBackups WHERE rn > ? ORDER BY id ASC`).bind(minRetain).all();
  const lockDays = await getWormLockDays(env);

  for (const backup of redundantBackups) {
    if (currentSize + incomingSize <= maxBytes) break; 
    if (lockDays > 0) {
      const expiryTime = new Date(backup.created_at || Date.now()).getTime() + lockDays * 24 * 60 * 60 * 1000;
      if (Date.now() < expiryTime) continue;
    }
    try {
      await env.BUCKET.delete(backup.file_name);
      await env.DB.prepare("DELETE FROM backups WHERE id = ?").bind(backup.id).run();
      currentSize -= backup.file_size;
    } catch (e) {}
  }

  if (currentSize + incomingSize > maxBytes) {
    try { await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('backup_paused', 'true')").run(); } catch (e) {}
    throw new Error("errBackupSpaceFull"); 
  }
}

// ---------- 管理 UI ----------
async function handleAdminUI(request, env) {
  if (!isAuthed(request, env)) return new Response(loginPageHtml(dict), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }, status: 200 });
  return new Response(adminPageHtml(dict), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }, status: 200 });
}

function loginPageHtml(dict) {
  return `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title data-i18n="headerTitle">GitHub Backup Worker on Cloudflare</title>
<link rel="icon" type="image/png" href="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAfCAYAAACGVs+MAAAHOklEQVRIS5VXbY9V1RV+9ss5594710GGqIyMFgYFydhAG0wlMZpaZQyNtfWr6Qebpj+gSb/1FzTxSz8Z/wAmTdNqGBuJ0LcQYhsaHLQwwAwJZBQdZsaIM8y95+y9mmftcy4DA0pXZu5522ftZ631rJdj8H9K2Rfh0RjAWADCP/4YvfCZ5ck9yz0trsooMXJTA2MFEtPGxvIaiAGwTpHwT68JMMu/Hcw3Luj3K5FoYJ3RTanU2rSJiKD8t0MBwAoQfyAIgciMAiVi43hl4TO+eWe56wO6mptYBxAETNSj9Z/D/GuUl8lSD0gFLI+8jvt678PunYFFGxCnemIUOGvg7gLijjfLMgjEJneL1C6m2QbRrCKc2IIYDbwR9HoVjC8An6PzzFKyXkSPkXFr9ESDLN8IYsONSK+TVtFAEFRBszmMoDzVRVatQkNO15MLtSLpAPheAi1BYBg6LqrfpWSZu2XPWy5oOZFTGqvVkiDJlZ7nAdY5RhoxBhiysNZC0LSWooD0Zg0CoqTl9XpODE7U7XqDLkskCyHAOZe8UfOhkaQzbdiA1aMlsHqtpia3jmpIuiBJQWP0xgBAvxeFyqy1TDs4Z1GFPp55/Tg+nn8AQ5nHK89avPXbJyGBmZG8wvUK7vg0kHtIrGCKFkwogaEO4sR2RIKL1JmMYUplRQqF/jTWM96MexUE979wCu1WV2luo6DkE0XvMCzLuHJ0/4BgQMRc4bECgGqj6gH6TFFEtOCx5+pXkE1t3Ya2RwnI89oNoSJt+QrzVzD0ozPIvAULXd9mcMuXmc2I3UcAG3SpiYLlY7tBotPdFwqHCgYFPCojCCaoLuogqb212LVSKTHpDYbKOWtMCFFClchGV26aPA2fdWDh8Nk7Y8jzAiJBbTFGMHV8ET9/YxGLRx6H0CP0ggPmikwtnphdgowNQ4iSxcsafJKTsh4Tc4soR9uw1iuILHMt01Q7AggS8OhPL6knLry9A90u8SdJ5bUuSPQAfbeuVpxrFchhsWt2EdW2zoDMzNOzLU8fYOK9DxCePwBray4YgSn7UVOPhNry3BTykV264Oo7O9PG64qJCtMKyYWpLSW52MrgjMfOj+cRxjffBLdwHefHHtJAPLG2Buh7qc5QTAhJDTcaOTiNrD2E1lALlw+P6YJURyLmrjoUOVBK6gekbRaARx9gLXCYzQuU9DmbFyoEGGTKAKCAw+Mzc4g7til/yirC+/TMhJKVL7W3kclP0Bnqwucelw5vS7yoi8v9B8+hlbfQY00ITCn+Z7g2tV3BX2y1VEsGgzVUcHCgXtrpYNE3EXtu9NUia5waZhkCZgDdT2gPTZ5G1t0MJ4LLf9qhCJtYDR/6LwqbQ5yFqWh1rsAWjuxArAJmOh4OHk9cWkZ4uK3kbCrwXLuDUiqyAuMrqzDW67s00FRVlCauAREP/+QCnMsx/+dHYCXXeGl6qlNZmyNe/OUHOPPFOGzewWd/ZHwtzhUWOTwem1tAHB3WWA8kCs63maAWO/u91NrrOcJw2NA40yUO2HpoBjYrICHg0yM7U1+3FoadUBKI0UNnIbnHyrUrWDn5vIZgpsUcsNgzew1h7L5UhusGZK8HnH+wDRsjxnuVPqMuVlFy4DcC+V1TlNl4tr0ypxsLOXD9HOb//mPGCn/4x9f49RufolL3O3z+7hiczVGWERc7uY5mE9NfAmNDynpa/s89j2Fk4QocMvXA9rVV7VJce7MSliIsHFoLQtBhY8vLlyDWIDMR/V6ZClHm4R3Q6wcsH9kN6282mfOFRzTsCxXWrEcrCirNfoZPtByPf72CYJF6QgCywtYAQgoDJR0TmMPvLeBXv/8SLU/SRKxGizd/4fHaz0Z1HdOvATDbssoS8plqjWOuAtF67J6/BmzmsMA8sYPakjcAKBzBtHAw7Zg+zqo3GCd12KDosAM6VcJq18SZ101nHFijjYdcYH9nBb3ZPZvBZACA6UhX8ZetOGiDTIp4j0RUQtK6dWMX9XM/Xq8X3bi5pR2Ya3WHWwbVAQBKM4jSe7GeZLTk0nVSVy62UgBf2VUMcc7jAEovrBs+0jp6kiU+ZSQ5RhDUSdfrotsBUDQU3ESHDZIy1tNNXdujhhZ7j6ZmM/0iA13nNUFwqGksX9esmnPvb/1W2ACAUlZR2NOf/stWhHIZnQcNTj7dZ5jIIez9m8NHz5Xasvd9mOP0gR76UuGp99v4cHIJT02N4MTLX2BYNg90EsTtAyllw41GAr+GlHAGVSix/2QXpw7cwP6/djF18Cy29r+jMd13zOE/LwR8/1iGj364hmg5sFoE6WPfu5sQCofpl5bQyoo77nXHm41wVCNydq6zSyfw6qlnsbpicfFQn9+AdToZfPeox5nJGzAm0/eUpBqW9LXEglOr3CB3fbBeyjKyB2mOJ2IyI3jOMp1GLJboJiMSv/GNn2SNfOuC26X5OiYQTbX6k41Huv5ePkjXy/8AkHLsBWhkqrgAAAAQZGVCRzVGNzkzNEQwMkFEQzE3ODRn8nQJAAAAAElFTkSuQmCC">
</head>

<body style="font-family:sans-serif;display:flex;justify-content:center;align-items:center;height:100vh;background:#f0f2f5;">
  <div style="background:#fff;padding:2rem;border-radius:8px;box-shadow:0 2px 10px rgba(0,0,0,.1);position:relative;">
    <div style="position:absolute;top:1rem;right:1rem;display:flex;gap:4px;" class="lang-switcher">
      <button id="langZh" onclick="setLang('zh')" data-i18n="zh" data-lang-btn="zh" style="padding:4px 10px;border:1px solid #ccc;border-radius:4px;cursor:pointer;"></button>
      <button id="langEn" onclick="setLang('en')" data-i18n="en" data-lang-btn="en" style="padding:4px 10px;border:1px solid #ccc;border-radius:4px;cursor:pointer;"></button>
    </div>
    <img src="/logo.png" alt="GBW" style="width: 40px; height: 40px; border-radius: 50%; box-shadow: 0 0 0 1px #e1e4e8; display: block; margin: 0 0 12px;" />
    <h2 id="loginTitle" data-i18n="loginTitle"></h2>
    <input id="pw" type="password" data-i18n-placeholder="passwordPlaceholder" style="padding:8px;margin-right:8px;border:1px solid #ccc;border-radius:4px;" />
    <button onclick="login()" id="loginBtn" data-i18n="loginBtn" style="padding:8px 16px;background:#007bff;color:#fff;border:none;border-radius:4px;cursor:pointer;"></button>
    <p id="msg" style="color:red;min-height:1em;"></p>
  </div>
  <script>
    const dict = ${JSON.stringify(dict)};
    let currentLang = 'zh';
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('backup_manager_lang');
      if (saved && dict[saved]) currentLang = saved;
    }
    function t(key, params) {
      params = params || {};
      let text = (dict[currentLang] && dict[currentLang][key]) || dict.zh[key] || key;
      Object.keys(params).forEach(k => { text = text.split('{' + k + '}').join(params[k]); });
      return text;
    }
    function setLang(lang) {
      if (!dict[lang]) return;
      currentLang = lang;
      if (typeof localStorage !== 'undefined') localStorage.setItem('backup_manager_lang', lang);
      if (typeof window.applyLoginLang === 'function') window.applyLoginLang();
    }
    function getLang() { return currentLang; }

    function applyLoginLang() {
      const lang = getLang();
      document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
      document.title = t('headerTitle');
      // 统一遍历所有带data-i18n的元素
      document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (key === 'zh' || key === 'en') return; // 跳过语言按钮自己，统一处理高亮
        if (el.tagName === 'TITLE') {
          document.title = t(key);
          return;
        }
        
        if (key === 'pageTitle') {
          el.textContent = t(key) + ' v' + WORKER_VERSION;
          return;
        }
        el.textContent = t(key);
      });
      // 统一遍历所有带data-i18n-placeholder的元素
      document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        const key = el.getAttribute('data-i18n-placeholder');
        el.placeholder = t(key);
      });
      // 语言按钮文字和高亮统一处理
      const langMap = { zh: '中文', en: 'English' };
      document.querySelectorAll('[data-lang-btn]').forEach(btn => {
        const btnLang = btn.getAttribute('data-lang-btn');
        btn.textContent = langMap[btnLang] || btnLang;
        if (btnLang === lang) {
          btn.style.background = '#007bff';
          btn.style.color = '#fff';
        } else {
          btn.style.background = '#fff';
          btn.style.color = '#333';
        }
      });
    }
    window.applyLoginLang = applyLoginLang;

    async function login() {
      const pw = document.getElementById('pw').value;
      const res = await fetch('/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pw })
      });
      if (res.ok) { location.reload(); }
      else { document.getElementById('msg').textContent = t('wrongPassword'); }
    }
    document.getElementById('pw').addEventListener('keydown', e => { if (e.key === 'Enter') login(); });
    applyLoginLang();
  <\/script>
</body></html>`;
}

function adminPageHtml(dict) {
  return `<!DOCTYPE html>
<!-- v${WORKER_VERSION} -->
<html lang="zh-CN"><head><meta charset="UTF-8"><title data-i18n="headerTitle">GitHub Backup Worker on Cloudflare</title>
<link rel="icon" type="image/png" href="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAfCAYAAACGVs+MAAAHOklEQVRIS5VXbY9V1RV+9ss5594710GGqIyMFgYFydhAG0wlMZpaZQyNtfWr6Qebpj+gSb/1FzTxSz8Z/wAmTdNqGBuJ0LcQYhsaHLQwwAwJZBQdZsaIM8y95+y9mmftcy4DA0pXZu5522ftZ631rJdj8H9K2Rfh0RjAWADCP/4YvfCZ5ck9yz0trsooMXJTA2MFEtPGxvIaiAGwTpHwT68JMMu/Hcw3Luj3K5FoYJ3RTanU2rSJiKD8t0MBwAoQfyAIgciMAiVi43hl4TO+eWe56wO6mptYBxAETNSj9Z/D/GuUl8lSD0gFLI+8jvt678PunYFFGxCnemIUOGvg7gLijjfLMgjEJneL1C6m2QbRrCKc2IIYDbwR9HoVjC8An6PzzFKyXkSPkXFr9ESDLN8IYsONSK+TVtFAEFRBszmMoDzVRVatQkNO15MLtSLpAPheAi1BYBg6LqrfpWSZu2XPWy5oOZFTGqvVkiDJlZ7nAdY5RhoxBhiysNZC0LSWooD0Zg0CoqTl9XpODE7U7XqDLkskCyHAOZe8UfOhkaQzbdiA1aMlsHqtpia3jmpIuiBJQWP0xgBAvxeFyqy1TDs4Z1GFPp55/Tg+nn8AQ5nHK89avPXbJyGBmZG8wvUK7vg0kHtIrGCKFkwogaEO4sR2RIKL1JmMYUplRQqF/jTWM96MexUE979wCu1WV2luo6DkE0XvMCzLuHJ0/4BgQMRc4bECgGqj6gH6TFFEtOCx5+pXkE1t3Ya2RwnI89oNoSJt+QrzVzD0ozPIvAULXd9mcMuXmc2I3UcAG3SpiYLlY7tBotPdFwqHCgYFPCojCCaoLuogqb212LVSKTHpDYbKOWtMCFFClchGV26aPA2fdWDh8Nk7Y8jzAiJBbTFGMHV8ET9/YxGLRx6H0CP0ggPmikwtnphdgowNQ4iSxcsafJKTsh4Tc4soR9uw1iuILHMt01Q7AggS8OhPL6knLry9A90u8SdJ5bUuSPQAfbeuVpxrFchhsWt2EdW2zoDMzNOzLU8fYOK9DxCePwBray4YgSn7UVOPhNry3BTykV264Oo7O9PG64qJCtMKyYWpLSW52MrgjMfOj+cRxjffBLdwHefHHtJAPLG2Buh7qc5QTAhJDTcaOTiNrD2E1lALlw+P6YJURyLmrjoUOVBK6gekbRaARx9gLXCYzQuU9DmbFyoEGGTKAKCAw+Mzc4g7til/yirC+/TMhJKVL7W3kclP0Bnqwucelw5vS7yoi8v9B8+hlbfQY00ITCn+Z7g2tV3BX2y1VEsGgzVUcHCgXtrpYNE3EXtu9NUia5waZhkCZgDdT2gPTZ5G1t0MJ4LLf9qhCJtYDR/6LwqbQ5yFqWh1rsAWjuxArAJmOh4OHk9cWkZ4uK3kbCrwXLuDUiqyAuMrqzDW67s00FRVlCauAREP/+QCnMsx/+dHYCXXeGl6qlNZmyNe/OUHOPPFOGzewWd/ZHwtzhUWOTwem1tAHB3WWA8kCs63maAWO/u91NrrOcJw2NA40yUO2HpoBjYrICHg0yM7U1+3FoadUBKI0UNnIbnHyrUrWDn5vIZgpsUcsNgzew1h7L5UhusGZK8HnH+wDRsjxnuVPqMuVlFy4DcC+V1TlNl4tr0ypxsLOXD9HOb//mPGCn/4x9f49RufolL3O3z+7hiczVGWERc7uY5mE9NfAmNDynpa/s89j2Fk4QocMvXA9rVV7VJce7MSliIsHFoLQtBhY8vLlyDWIDMR/V6ZClHm4R3Q6wcsH9kN6282mfOFRzTsCxXWrEcrCirNfoZPtByPf72CYJF6QgCywtYAQgoDJR0TmMPvLeBXv/8SLU/SRKxGizd/4fHaz0Z1HdOvATDbssoS8plqjWOuAtF67J6/BmzmsMA8sYPakjcAKBzBtHAw7Zg+zqo3GCd12KDosAM6VcJq18SZ101nHFijjYdcYH9nBb3ZPZvBZACA6UhX8ZetOGiDTIp4j0RUQtK6dWMX9XM/Xq8X3bi5pR2Ya3WHWwbVAQBKM4jSe7GeZLTk0nVSVy62UgBf2VUMcc7jAEovrBs+0jp6kiU+ZSQ5RhDUSdfrotsBUDQU3ESHDZIy1tNNXdujhhZ7j6ZmM/0iA13nNUFwqGksX9esmnPvb/1W2ACAUlZR2NOf/stWhHIZnQcNTj7dZ5jIIez9m8NHz5Xasvd9mOP0gR76UuGp99v4cHIJT02N4MTLX2BYNg90EsTtAyllw41GAr+GlHAGVSix/2QXpw7cwP6/djF18Cy29r+jMd13zOE/LwR8/1iGj364hmg5sFoE6WPfu5sQCofpl5bQyoo77nXHm41wVCNydq6zSyfw6qlnsbpicfFQn9+AdToZfPeox5nJGzAm0/eUpBqW9LXEglOr3CB3fbBeyjKyB2mOJ2IyI3jOMp1GLJboJiMSv/GNn2SNfOuC26X5OiYQTbX6k41Huv5ePkjXy/8AkHLsBWhkqrgAAAAQZGVCRzVGNzkzNEQwMkFEQzE3ODRn8nQJAAAAAElFTkSuQmCC">
</head>

<style>
  body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;padding:20px;background:#f6f8fa;}
  .container{max-width:1200px;margin:0 auto;background:#fff;padding:20px;border-radius:8px;box-shadow:0 1px 3px rgba(0,0,0,.1);}
  h1{color:#24292e;}
  table{width:100%;border-collapse:collapse;margin-top:20px;table-layout:fixed;}
  th,td{padding:12px;text-align:left;border-bottom:1px solid #e1e4e8;word-break:break-all;}
  th{background:#f6f8fa;font-weight:600;}
  .status-success{color:#28a745;font-weight:bold;}
  .status-failed{color:#d73a49;font-weight:bold;}
  .refresh-btn{background:#007bff;color:#fff;border:none;padding:8px 16px;border-radius:4px;cursor:pointer;}
  .btn{padding:4px 10px;border:none;border-radius:4px;cursor:pointer;font-size:14px;color:#fff;text-decoration:none;display:inline-block;margin-right:6px;}
  .btn-download{background:#28a745;}
  .btn-delete{background:#d73a49;}
  .btn-retry{background:#007bff;margin-right:6px;}
  .btn:disabled{opacity:.6;cursor:not-allowed;}
  .col-time{width:130px;}.col-repo{width:120px;}.col-branch{width:90px;}.col-size{width:80px;}.col-status{width:70px;}.col-action{width:120px;}
  .col-file{width: 250px; word-break: break-all;}
  .col-msg{width: 150px; word-break: break-all;}
  .setting-item{margin-right: 16px;}
</style></head>
<body>
<div class="container">
  <!-- 顶部标题栏 -->
  <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e1e4e8; padding-bottom: 12px; margin-bottom: 20px;">
    
    <!-- 左侧：标题 -->
    <div style="flex: 1; display: flex; align-items: center; gap: 12px;">
      <img src="/logo.png" alt="GBW" style="width: 40px; height: 40px; border-radius: 50%; box-shadow: 0 0 0 1px #e1e4e8; display: block; flex-shrink: 0;" />
      <h1 style="margin: 0; font-size: 24px; color: #24292e;" data-i18n="headerTitle">GitHub Backup Worker on Cloudflare</h1>
    </div>
    
    <!-- 中间：GBW 字符和版本号 -->
    <div style="display: flex; align-items: center; gap: 10px;">
      <div style="font-size: 22px; font-weight: 900; letter-spacing: 1px; font-family: -apple-system, sans-serif;">
        <span style="color: #007bff;">G</span><span style="color: #d73a49;">B</span><span style="color: #28a745;">W</span>
      </div>
      <span style="background: #e1e4e8; color: #586069; padding: 4px 10px; border-radius: 12px; font-size: 13px; font-weight: 600;">v${WORKER_VERSION}</span>
    </div>
    
    <!-- 右侧：语言切换 -->
    <div style="flex: 1; display: flex; justify-content: flex-end;">
      <div style="display:flex; gap:4px;" class="lang-switcher">
        <button id="langZh" onclick="setLang('zh')" data-lang-btn="zh" style="padding:4px 10px;border:1px solid #ccc;border-radius:4px;cursor:pointer;"></button>
        <button id="langEn" onclick="setLang('en')" data-lang-btn="en" style="padding:4px 10px;border:1px solid #ccc;border-radius:4px;cursor:pointer;"></button>
      </div>
    </div>
  </div>

  <div id="pauseWarning" style="margin-bottom: 20px; padding: 15px; background: #ffebe9; border: 1px solid #ff8182; border-radius: 6px; color: #d73a49; display: none; justify-content: space-between; align-items: center;">
    <strong id="pauseWarningText" data-i18n="pauseWarning"></strong>
    <button id="resumeBtn" onclick="resumeBackups()" data-i18n="resumeBackup" style="padding: 6px 16px; background: #d73a49; color: #fff; border: none; border-radius: 4px; cursor: pointer;"></button>
  </div>

  <div style="margin-top: 20px; padding: 12px; background: #f6f8fa; border: 1px solid #e1e4e8; border-radius: 6px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
    <strong id="manualBackupTitle" data-i18n="manualBackupTitle"></strong>
    <input id="manualRepo" type="text" data-i18n-placeholder="manualRepoPlaceholder" style="padding: 6px 12px; border: 1px solid #ccc; border-radius: 4px; width: 300px;" />
    <input id="manualBranch" type="text" data-i18n-placeholder="manualBranchPlaceholder" style="padding: 6px 12px; border: 1px solid #ccc; border-radius: 4px; width: 220px;" />
    <button id="startBackupBtn" onclick="triggerManualBackup()" data-i18n="startBackup" style="padding: 6px 16px; background: #007bff; color: #fff; border: none; border-radius: 4px; cursor: pointer;"></button>
    <button class="refresh-btn" onclick="auditBackups()" style="background:#d73a49; margin-right:8px;" data-i18n="auditLogs"></button>
    <button class="refresh-btn" id="refreshBtn" onclick="loadLogs()" data-i18n="refreshLogs" style="margin-left:auto;"></button>
    <button class="refresh-btn" id="logoutBtn" style="background:#6c757d;" onclick="logout()" data-i18n="logout"></button>
  </div>
  
  <div style="margin-top: 16px; padding: 12px; background: #fff8c5; border: 1px solid #d4a72c; border-radius: 6px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
    <strong id="fullBackupTitle" data-i18n="fullBackupTitle"></strong>
    <input id="syncOrgName" type="text" data-i18n-placeholder="orgPlaceholder" style="padding: 6px 12px; border: 1px solid #ccc; border-radius: 4px; width: 180px;" />
    <label style="font-size: 14px; display:flex; align-items:center; gap:4px;" class="setting-item">
      <span id="maxPerRunLabel" data-i18n="maxPerRun"></span>
      <input id="syncLimit" type="number" value="10" min="1" max="100" style="padding: 6px; border: 1px solid #ccc; border-radius: 4px; width: 60px;" />
      <span id="unitLabel" data-i18n="unit"></span>
    </label>
    <button id="startFullBackupBtn" onclick="syncOrganization()" data-i18n="startFullBackup" style="padding: 6px 16px; background: #d73a49; color: #fff; border: none; border-radius: 4px; cursor: pointer;"></button>
    <span id="fullBackupHint" data-i18n="fullBackupHint" style="font-size: 12px; color: #666; width: 100%;"></span>
  </div>

  <!-- 系统设置区 -->
  <div style="margin-top: 16px; padding: 12px; background: #eef2f5; border: 1px solid #cbd5e1; border-radius: 6px; display: flex; flex-direction: column; gap: 10px;">
    
    <!-- 第一行：系统设置标题 + 前 4 个数字配置 -->
    <div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap;">
      <strong id="settingsTitle" data-i18n="settingsTitle" style="white-space: nowrap;"></strong>
      
      <label style="font-size: 13px; display:flex; align-items:center; gap:4px; white-space: nowrap;">
        <span id="r2MaxSpaceLabel" data-i18n="r2MaxSpace"></span>
        <input id="r2MaxGb" type="number" step="0.5" value="8" min="1" max="1000" style="padding: 4px 6px; border: 1px solid #ccc; border-radius: 4px; width: 50px;" />
        <span id="gbUnitLabel" data-i18n="gbUnit"></span>
      </label>
      
      <label style="font-size: 13px; display:flex; align-items:center; gap:4px; white-space: nowrap;">
        <span id="retainCountLabel" data-i18n="retainCount"></span>
        <input id="backupRetainCount" type="number" value="5" min="2" max="100" oninput="if(parseInt(this.value) < parseInt(document.getElementById('minRetainCount').value)) document.getElementById('minRetainCount').value = this.value;" style="padding: 4px 6px; border: 1px solid #ccc; border-radius: 4px; width: 50px;" />
        <span id="backupsUnitLabel" data-i18n="backupsUnit"></span>
      </label>
      
      <label style="font-size: 13px; display:flex; align-items:center; gap:4px; white-space: nowrap;">
        <span id="minRetainCountLabel" data-i18n="minRetainCount"></span>
        <input id="minRetainCount" type="number" value="5" min="2" max="100" style="padding: 4px 6px; border: 1px solid #ccc; border-radius: 4px; width: 50px;" oninput="syncMinRetain(this)" />
        <span id="minBackupsUnitLabel" data-i18n="backupsUnit"></span>
      </label>
      
      <label style="font-size: 13px; display:flex; align-items:center; gap:4px; white-space: nowrap;">
        <span id="failedRetainCountLabel" data-i18n="failedRetainCount"></span>
        <input id="failedRetainCount" type="number" value="10" min="0" max="100" style="padding: 4px 6px; border: 1px solid #ccc; border-radius: 4px; width: 50px;" />
        <span id="recordsUnitLabel" data-i18n="recordsUnit"></span>
      </label>
    </div>

    <!-- 第二行：灾备锁定天数 + Webhook 配置 + 测试/保存按钮 -->
    <div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap;">
      <label style="font-size: 13px; display:flex; align-items:center; gap:4px; white-space: nowrap;">
        <span id="lockDaysLabel" data-i18n="lockDays"></span>
        <input id="lockDays" type="number" value="0" min="0" max="30" style="padding: 4px 6px; border: 1px solid #ccc; border-radius: 4px; width: 50px;" />
        <span id="lockDaysUnitLabel" data-i18n="lockDaysUnit"></span>
      </label>

      <label style="font-size: 13px; display:flex; align-items:center; gap:4px; flex: 1; min-width: 460px;">
        <span id="alertWebhookLabel" data-i18n="alertWebhook" style="white-space: nowrap;"></span>
        <select id="alertChannel" onchange="toggleCustomTemplate()" style="padding: 4px 6px; border: 1px solid #ccc; border-radius: 4px;">
          <option value="dingtalk" data-i18n="channelDingtalk"></option>
          <option value="serverchan" data-i18n="channelServerchan"></option>
          <option value="slack" data-i18n="channelSlack"></option>
          <option value="discord" data-i18n="channelDiscord"></option>
          <option value="feishu" data-i18n="channelFeishu"></option>
          <option value="custom" data-i18n="channelCustom"></option>
        </select>
        <input id="alertWebhook" type="text" data-i18n-placeholder="alertWebhookPlaceholder" style="padding: 4px 6px; border: 1px solid #ccc; border-radius: 4px; flex: 1;" />
        <button type="button" onclick="testWebhook(this)" style="padding: 4px 10px; background: #6c757d; color: #fff; border: none; border-radius: 4px; cursor: pointer; white-space: nowrap;" data-i18n="testWebhook">测试</button>
        <button id="saveSettingsBtn" onclick="saveSettings()" data-i18n="save" style="padding: 4px 16px; background: #475569; color: #fff; border: none; border-radius: 4px; cursor: pointer; white-space: nowrap;">保存</button>
      </label>
    </div>

    <!-- 自定义模板区（仅 channel=custom 时显示） -->
    <div id="customTemplateRow" style="display:none; margin-top: 6px; width: 100%;">
      <span id="customTemplateHint" data-i18n="customTemplateHint" style="font-size: 12px; color: #666; display:block; margin-bottom:4px;"></span>
      <textarea id="alertTemplate" rows="2" data-i18n-placeholder="customTemplatePlaceholder" style="width: 100%; padding: 6px; border: 1px solid #ccc; border-radius: 4px; font-family: monospace; box-sizing: border-box;"></textarea>
    </div>

    <!-- 提示语（系统设置区下方、灾备通知邮箱上方） -->
    <span id="settingsHint" data-i18n="settingsHint" style="font-size: 12px; color: #666; width: 100%; line-height: 1.6;"></span>

    <!-- 灾备通知邮箱（独立设置，与主渠道互不影响） -->
    <div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid #e5e7eb; width: 100%;">
      <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
        <label style="font-size: 13px; display:flex; align-items:center; gap:4px; white-space: nowrap;">
          <input type="checkbox" id="alertEmailEnabled" />
          <span id="backupEmailTitle" data-i18n="backupEmailTitle" style="font-weight: 500;"></span>
        </label>
        <input id="alertEmailFrom" type="text" data-i18n-placeholder="emailFromPlaceholder" style="padding: 4px 6px; border: 1px solid #ccc; border-radius: 4px; width: 180px;" />
        <input id="alertEmailTo" type="text" data-i18n-placeholder="emailToPlaceholder" style="padding: 4px 6px; border: 1px solid #ccc; border-radius: 4px; flex: 1; min-width: 200px;" />
        <button type="button" onclick="testBackupEmail(this)" style="padding: 4px 10px; background: #6c757d; color: #fff; border: none; border-radius: 4px; cursor: pointer; white-space: nowrap;" data-i18n="test">测试</button>
        <button id="saveBackupEmailBtn" type="button" onclick="saveBackupEmail(this)" style="padding: 4px 10px; background: #475569; color: #fff; border: none; border-radius: 4px; cursor: pointer; white-space: nowrap;" data-i18n="save">保存</button>
      </div>
      <span id="backupEmailHint" data-i18n="backupEmailHint" style="font-size: 12px; color: #666; display:block; margin-top:4px;"></span>
    </div>

  </div>

  <!-- 多组织 Token 配置区 -->
  <div style="margin-top: 16px; padding: 12px; background: #f6f8fa; border: 1px solid #e1e4e8; border-radius: 6px;">
    <div style="margin-bottom: 8px; line-height: 1.6;">
      <strong id="orgTokenTitleLabel" data-i18n="orgTokenTitle"></strong>
      <span id="orgTokenHintLabel" data-i18n="orgTokenHint" style="font-size: 12px; color: #666; margin-left: 4px;"></span>
    </div>
    <div style="display: flex; align-items: flex-start; gap: 8px;">
      <textarea id="orgTokenMap" rows="2" data-i18n-placeholder="orgTokenPlaceholder" style="flex: 1; padding: 6px; border: 1px solid #ccc; border-radius: 4px; font-family: monospace; box-sizing: border-box;"></textarea>
      <button onclick="saveOrgTokenMap(this)" data-i18n="orgTokenSaveBtn" style="padding: 4px 12px; background: #475569; color: #fff; border: none; border-radius: 4px; cursor: pointer; white-space: nowrap;">保存绑定配置</button>
    </div>
  </div>

  <div style="margin-top: 24px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;">
    <div style="display: flex; align-items: center; gap: 8px;">
      <label for="repoFilter" id="filterRepoLabel" data-i18n="filterRepo" style="font-weight: 600; color: #24292e;"></label>
      <select id="repoFilter" onchange="renderTable()" style="padding: 6px 12px; border: 1px solid #ccc; border-radius: 4px; font-size: 14px;">
        <option value="" data-i18n="allRepos"></option>
      </select>
    </div>
    <div style="display: flex; align-items: center; gap: 8px;">
      <label for="ownerFilter" id="filterOwnerLabel" data-i18n="filterOwner" style="font-weight: 600; color: #24292e;"></label>
      <select id="ownerFilter" onchange="renderTable()" style="padding: 6px 12px; border: 1px solid #ccc; border-radius: 4px; font-size: 14px;">
        <option value="" data-i18n="allOwners"></option>
      </select>
    </div>
    <div style="display:flex; align-items:center; gap:8px;">
      <h1 id="pageTitle" style="margin: 0; font-size: 22px;"></h1>
    </div>
  </div>
  
  <div style="overflow-x: auto;">
    <table id="logTable">
      <thead><tr>
        <th class="col-time" data-i18n="tableTime"></th>
        <th class="col-repo" data-i18n="tableRepo"></th>
        <th class="col-branch" data-i18n="tableBranch"></th>
        <th class="col-file" data-i18n="tableFileName"></th>
        <th class="col-size" data-i18n="tableSize"></th>
        <th class="col-status" data-i18n="tableStatus"></th>
        <th class="col-msg" data-i18n="tableError"></th>
        <th class="col-action" data-i18n="tableAction"></th>
      </tr></thead>
      <tbody><tr><td colspan="8" data-i18n="loading"></td></tr></tbody>
    </table>
  </div>
<script>
    const dict = ${JSON.stringify(dict)};
    let currentLang = 'zh';
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('backup_manager_lang');
      if (saved && dict[saved]) currentLang = saved;
    }
    function t(key, params) {
      params = params || {};
      let text = (dict[currentLang] && dict[currentLang][key]) || dict.zh[key] || key;
      Object.keys(params).forEach(k => { text = text.split('{' + k + '}').join(params[k]); });
      return text;
    }
    function setLang(lang) {
      if (!dict[lang]) return;
      currentLang = lang;
      if (typeof localStorage !== 'undefined') localStorage.setItem('backup_manager_lang', lang);
      if (typeof window.applyLang === 'function') window.applyLang();
    }
    function getLang() { return currentLang; }

    let allLogs = [];
    let isPolling = false;

    function formatSize(bytes){ if(!bytes||bytes===0) return t('unknown'); const u=['B','KB','MB','GB']; const i=Math.floor(Math.log(bytes)/Math.log(1024)); return (bytes/Math.pow(1024,i)).toFixed(2)+' '+u[i]; }

    function applyLang() {
      const lang = getLang();
      document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
      document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (key === 'zh' || key === 'en') return;
        if (key === 'pageTitle') {
          el.textContent = t(key) + ' v' + ${WORKER_VERSION};
          return;
        }
        el.textContent = t(key);
      });
      document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        const key = el.getAttribute('data-i18n-placeholder');
        el.placeholder = t(key);
      });
      const langMap = { zh: '中文', en: 'English' };
      document.querySelectorAll('[data-lang-btn]').forEach(btn => {
        const btnLang = btn.getAttribute('data-lang-btn');
        btn.textContent = langMap[btnLang] || btnLang;
        if (btnLang === lang) {
          btn.style.background = '#007bff';
          btn.style.color = '#fff';
        } else {
          btn.style.background = '#fff';
          btn.style.color = '#333';
        }
      });
      const select = document.getElementById('repoFilter');
      const currentVal = select.value;
      select.innerHTML = '';
      const allOpt = document.createElement('option');
      allOpt.value = '';
      allOpt.textContent = t('allRepos');
      select.appendChild(allOpt);
      const repos = [...new Set(allLogs.map(l => l.repo_name).filter(Boolean))].sort();
      repos.forEach(repo => {
        const opt = document.createElement('option');
        opt.value = repo;
        opt.textContent = repo;
        select.appendChild(opt);
      });
      if (repos.includes(currentVal)) select.value = currentVal;

      const ownerSelect = document.getElementById('ownerFilter');
      const currentOwnerVal = ownerSelect.value;
      const owners = [...new Set(allLogs.map(l => {
        if (!l.repo_name) return null;
        return l.repo_name.split('/')[0];
      }).filter(Boolean))].sort();
      ownerSelect.innerHTML = '<option value="">' + t('allOwners') + '</option>';
      owners.forEach(owner => {
        const opt = document.createElement('option');
        opt.value = owner; opt.textContent = owner; ownerSelect.appendChild(opt);
      });
      if (owners.includes(currentOwnerVal)) ownerSelect.value = currentOwnerVal;
      if (typeof toggleCustomTemplate === 'function') toggleCustomTemplate();
      renderTable();

    }
    window.applyLang = applyLang;

    function syncMinRetain(el) {
      const n = parseInt(document.getElementById('backupRetainCount').value, 10) || 1;
      const m = parseInt(el.value, 10) || 1;
      if (m > n) el.value = n;
    }

    async function logout(){ await fetch('/logout',{method:'POST'}); location.reload(); }

    async function auditBackups() {
      if (!confirm(t('auditConfirm'))) return;
      const btns = document.querySelectorAll('.refresh-btn');
      btns.forEach(b => b.disabled = true);
      try {
        const res = await fetch('/api/backup/audit', { method: 'POST' });
        const result = await res.json();
        if (result.success) {
          const msg = result.errorCode ? t(result.errorCode, result.params || {}) : result.message;
          alert(msg);
          loadLogs();
        } else {
          alert(t('auditFailed') + (result.message || t('unknownError')));
        }
      } catch(e) { 
        alert(t('auditFailed') + e.message); 
      } finally {
        btns.forEach(b => b.disabled = false);
      }
    }

    function toggleCustomTemplate() {
      const ch = document.getElementById('alertChannel').value;
      const row = document.getElementById('customTemplateRow');
      const hintInput = document.getElementById('alertWebhook');
      const hintMap = {
        dingtalk: 'alertDingtalkHint',
        serverchan: 'alertServerchanHint',
        slack: 'alertSlackHint',
        discord: 'alertDiscordHint',
        feishu: 'alertFeishuHint',
        custom: 'alertCustomHint'
      };
      const placeholderMap = {
        dingtalk: 'alertPlaceholderDingtalk',
        serverchan: 'alertPlaceholderServerchan',
        slack: 'alertPlaceholderSlack',
        discord: 'alertPlaceholderDiscord',
        feishu: 'alertPlaceholderFeishu',
        custom: 'alertPlaceholderCustom'
      };
      row.style.display = ch === 'custom' ? 'block' : 'none';
      if (hintMap[ch]) hintInput.placeholder = t(hintMap[ch]);
      else hintInput.placeholder = t(placeholderMap[ch] || 'alertWebhookPlaceholder');
    }

    async function testWebhook(btn) {
      // 测试前先保存当前设置，保证测试用的是最新配置，同时避免"改了配置没保存就测试"的不一致
      await saveSettings(false);
      
      const originalText = btn.textContent;
      btn.disabled = true;
      btn.textContent = t('sending');
      try {
        // 测试接口现在从数据库读取已保存的配置，前端无需传参
        const res = await fetch('/api/settings/test-webhook', { method: 'POST' });
        const data = await res.json();
        if (data.success) {
          alert(t('webhookTestSuccess'));
        } else {
          const params = data.params || {};
          alert(t(data.errorCode || 'webhookTestFailed', params));
        }
      } catch(e) {
        alert(t('webhookTestFailed') + e.message);
      } finally {
        btn.disabled = false;
        btn.textContent = originalText;
      }
    }

    async function testBackupEmail(btn) {
      // 测试前先保存邮箱设置本身（独立于系统设置，不会触发系统设置按钮的状态变化）
      const saveResult = await persistBackupEmail();
      if (saveResult && saveResult.success === false) {
        alert(t('saveFailed') + (saveResult.message || ''));
        return;
      }
      
      const originalText = btn.textContent;
      btn.disabled = true;
      btn.textContent = t('sending');
      try {
        const res = await fetch('/api/settings/test-backup-email', { method: 'POST' });
        const data = await res.json();
        if (data.success) {
          alert(t('backupEmailTestSuccess'));
        } else {
          const params = data.params || {};
          alert(t(data.errorCode || 'backupEmailTestFailed', params));
        }
      } catch(e) {
        alert(t('backupEmailTestFailed') + e.message);
      } finally {
        btn.disabled = false;
        btn.textContent = originalText;
      }
    }

    // 静默提交灾备邮箱设置到后端，不改变任何按钮状态
    async function persistBackupEmail() {
      const alertEmailEnabledVal = document.getElementById('alertEmailEnabled').checked;
      const alertEmailFromVal = document.getElementById('alertEmailFrom').value.trim();
      const alertEmailToVal = document.getElementById('alertEmailTo').value.trim();
      try {
        const res = await fetch('/api/settings', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            alert_email_enabled: alertEmailEnabledVal,
            alert_email_from: alertEmailFromVal,
            alert_email_to: alertEmailToVal
          })
        });
        return await res.json();
      } catch(e) {
        return { success: false, message: e.message };
      }
    }

    // 灾备邮箱独立保存按钮：只保存邮箱设置，与系统设置互不影响
    async function saveBackupEmail(btn) {
      const btnEl = btn || document.getElementById('saveBackupEmailBtn');
      const originalText = btnEl.textContent;
      btnEl.disabled = true;
      btnEl.textContent = t('saving');
      try {
        const result = await persistBackupEmail();
        if (result.success) alert(t('backupEmailSaved'));
        else alert(t('saveFailed') + (result.message || ''));
      } catch(e) {
        alert(t('operationFailed') + e.message);
      } finally {
        btnEl.disabled = false;
        btnEl.textContent = originalText;
      }
    }

    async function deleteBackup(fileName, btn){
      if(!confirm(t('confirmDelete', {name: fileName}))) return;
      btn.disabled = true; btn.textContent = t('deleting');
      try {
        const res = await fetch('/api/backup/delete?file=' + encodeURIComponent(fileName), { method:'DELETE' });
        const result = await res.json();
        if (result.success) { alert(t('deleteSuccess')); loadLogs(); }
        else { 
          const errMsg = result.errorCode ? t(result.errorCode, result.params || {}) : (result.message || t('unknownError'));
          alert(t('deleteFailed') + errMsg); 
          btn.disabled = false; btn.textContent = t('delete'); 
        }
      } catch(e) { alert(t('deleteFailed') + e.message); btn.disabled = false; btn.textContent = t('delete'); }
    }

    async function loadLogs(){
      try {
        const setRes = await fetch('/api/settings');
        const setData = await setRes.json();
        const isPaused = setData.settings && setData.settings.backup_paused === 'true';
        document.getElementById('pauseWarning').style.display = isPaused ? 'flex' : 'none';
        document.getElementById('startBackupBtn').disabled = isPaused;
        document.getElementById('startFullBackupBtn').disabled = isPaused;
        const res = await fetch('/api/logs');
        if (res.status === 401) { location.reload(); return; }
        const data = await res.json();
        allLogs = data.logs || [];
        const select = document.getElementById('repoFilter');
        const currentVal = select.value;
        const repos = [...new Set(allLogs.map(l => l.repo_name).filter(Boolean))].sort();
        select.innerHTML = '<option value="">' + t('allRepos') + '</option>';
        repos.forEach(repo => {
          const opt = document.createElement('option');
          opt.value = repo; opt.textContent = repo; select.appendChild(opt);
        });
        if (repos.includes(currentVal)) select.value = currentVal;

        const ownerSelect = document.getElementById('ownerFilter');
        const currentOwnerVal = ownerSelect.value;
        const owners = [...new Set(allLogs.map(l => {
          if (!l.repo_name) return null;
          return l.repo_name.split('/')[0];
        }).filter(Boolean))].sort();
        
        ownerSelect.innerHTML = '<option value="">' + t('allOwners') + '</option>';
        owners.forEach(owner => {
          const opt = document.createElement('option');
          opt.value = owner; opt.textContent = owner; ownerSelect.appendChild(opt);
        });
        if (owners.includes(currentOwnerVal)) ownerSelect.value = currentOwnerVal;

        renderTable();
      } catch(e) {
        console.error(e);
        document.querySelector('#logTable tbody').innerHTML = '<tr><td colspan="8">' + t('loadLogsFailed') + '</td></tr>';
      }
    }

    // 数据库里当前已保存的绑定（用于保存前做差集提示）
    let savedOrgTokenMap = {};

    async function loadSettings() {
      try {
        const res = await fetch('/api/settings');
        if (res.status === 401) return;
        const data = await res.json();
        if (data.success) {
          if (data.settings.r2_max_gb) document.getElementById('r2MaxGb').value = data.settings.r2_max_gb;
          if (data.settings.backup_retain_count !== undefined) document.getElementById('backupRetainCount').value = data.settings.backup_retain_count;
          if (data.settings.backup_min_retain_count !== undefined) document.getElementById('minRetainCount').value = data.settings.backup_min_retain_count;
          if (data.settings.backup_failed_retain_count !== undefined) document.getElementById('failedRetainCount').value = data.settings.backup_failed_retain_count;
          if (data.settings.worm_lock_days !== undefined) document.getElementById('lockDays').value = data.settings.worm_lock_days;
          if (data.settings.alert_webhook !== undefined) document.getElementById('alertWebhook').value = data.settings.alert_webhook;
          if (data.settings.alert_channel !== undefined) {
            const ch = data.settings.alert_channel;
            const chSelect = document.getElementById('alertChannel');
            chSelect.value = ch;
            // 显式设置对应option的selected属性，避免浏览器默认选中第一个
            for (let i = 0; i < chSelect.options.length; i++) {
              chSelect.options[i].selected = (chSelect.options[i].value === ch);
            }
            // 若value仍未生效（浏览器渲染延迟），通过selectedIndex兜底
            if (chSelect.value !== ch) {
              for (let i = 0; i < chSelect.options.length; i++) {
                if (chSelect.options[i].value === ch) {
                  chSelect.selectedIndex = i;
                  break;
                }
              }
            }
          } else {
            document.getElementById('alertChannel').value = 'dingtalk';
          }
          if (data.settings.alert_template !== undefined) {
            document.getElementById('alertTemplate').value = data.settings.alert_template;
          }
          // 灾备邮箱配置回显
          if (data.settings.alert_email_enabled !== undefined) {
            document.getElementById('alertEmailEnabled').checked = data.settings.alert_email_enabled === 'true';
          }
          if (data.settings.alert_email_from !== undefined) {
            document.getElementById('alertEmailFrom').value = data.settings.alert_email_from;
          }
          if (data.settings.alert_email_to !== undefined) {
            document.getElementById('alertEmailTo').value = data.settings.alert_email_to;
          }
          // 下拉框渠道值设置完成后，再切换模板显示状态，确保UI匹配当前渠道
          toggleCustomTemplate();
          
          if (data.settings.org_token_map) {
            try {
              const map = JSON.parse(data.settings.org_token_map);
              const lines = Object.entries(map).map(([k, v]) => k + ' = ' + v).join('\\n');
              document.getElementById('orgTokenMap').value = lines;
              savedOrgTokenMap = map;
            } catch (e) {
              console.error("解析组织 Token 映射失败", e);
            }
          } else {
            savedOrgTokenMap = {};
          }
        }
      } catch(e) { 
        console.error(t('loadSettingsFailed'), e); 
      }
    }

    async function saveSettings() {
      const r2MaxGbVal = document.getElementById('r2MaxGb').value;
      const retainCountVal = document.getElementById('backupRetainCount').value;
      const failedRetainCountVal = document.getElementById('failedRetainCount').value;
      const minRetainValStr = document.getElementById('minRetainCount').value;
      const lockDaysVal = parseInt(document.getElementById('lockDays').value, 10) || 0;
      const alertWebhookVal = document.getElementById('alertWebhook').value.trim();
      const alertChannelVal = document.getElementById('alertChannel').value;
      const alertTemplateVal = document.getElementById('alertTemplate').value;
      const alertEmailEnabledVal = document.getElementById('alertEmailEnabled').checked;
      const alertEmailFromVal = document.getElementById('alertEmailFrom').value.trim();
      const alertEmailToVal = document.getElementById('alertEmailTo').value.trim();
      
      const newRetainCount = parseInt(retainCountVal, 10);
      const newFailedRetainCount = parseInt(failedRetainCountVal, 10);
      let newMinRetainCount = parseInt(minRetainValStr, 10); 
      
      if (!r2MaxGbVal || parseFloat(r2MaxGbVal) < 1) return alert(t('inputValidR2'));
      if (!Number.isFinite(newRetainCount) || newRetainCount < 1) return alert(t('inputValidRetain'));
      if (!Number.isFinite(newFailedRetainCount) || newFailedRetainCount < 0) return alert(t('inputValidFailedRetain'));
      if (!Number.isFinite(newMinRetainCount) || newMinRetainCount < 1) newMinRetainCount = 1;
      if (newMinRetainCount > newRetainCount) newMinRetainCount = newRetainCount;
      document.getElementById('minRetainCount').value = newMinRetainCount; 
      
      const btn = document.getElementById('saveSettingsBtn');
      const originalText = btn.textContent;
      btn.disabled = true;
      btn.textContent = t('saving');
      try {
        const countRes = await fetch('/api/backup/cleanup-count', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            backup_retain_count: newRetainCount, 
            backup_failed_retain_count: newFailedRetainCount 
          })
        });
        const countData = await countRes.json();
        if (!countData.success) throw new Error(countData.message || t('countCleanupFailed'));
        const successDeleteCount = countData.successDeleteCount;
        const failedDeleteCount = countData.failedDeleteCount;
        const totalDeleteCount = countData.deleteCount;
        if (totalDeleteCount > 0) {
          let confirmMsg = t('cleanupConfirmTitle');
          if (successDeleteCount > 0) confirmMsg += t('cleanupSuccessItem', {count: successDeleteCount});
          if (failedDeleteCount > 0) {
            if (newFailedRetainCount === 0) confirmMsg += t('cleanupFailedAllItem', {count: failedDeleteCount});
            else confirmMsg += t('cleanupFailedItem', {count: failedDeleteCount});
          }
          confirmMsg += t('cleanupConfirmEnd', {count: totalDeleteCount});
          if (!confirm(confirmMsg)) { btn.disabled = false; btn.textContent = originalText; return; }
          const cleanupRes = await fetch('/api/backup/cleanup', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
              backup_retain_count: newRetainCount, 
              backup_min_retain_count: newMinRetainCount, 
              backup_failed_retain_count: newFailedRetainCount 
            })
          });
          const cleanupResult = await cleanupRes.json();
          if (!cleanupResult.success) throw new Error(cleanupResult.message || t('submitCleanupFailed'));
          btn.textContent = t('cleaningUp');
          pollCleanupStatus(btn, originalText, parseFloat(r2MaxGbVal));
          return;
        }
        const saveRes = await fetch('/api/settings', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            r2_max_gb: parseFloat(r2MaxGbVal), 
            backup_retain_count: newRetainCount, 
            backup_min_retain_count: newMinRetainCount, 
            backup_failed_retain_count: newFailedRetainCount,
            worm_lock_days: lockDaysVal,
            alert_channel: alertChannelVal,
            alert_webhook: alertWebhookVal,
            alert_template: alertTemplateVal
          })
        });
        const saveResult = await saveRes.json();
        if (saveResult.success) { 
          await fetch('/api/settings/check-space', { method: 'POST' });
          alert(t('settingsSavedNoCleanup')); 
          loadLogs(); 
        }
        else alert(t('saveFailed') + saveResult.message);
      } catch(e) { alert(t('operationFailed') + e.message); }
      finally { btn.disabled = false; btn.textContent = originalText; }
    }

    async function saveOrgTokenMap(btn) {
      const text = document.getElementById('orgTokenMap').value.trim();
      const map = {};
      
      if (text) {
      const lines = text.split('\\n');
        
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line) continue;

          const parts = line.split('=');
          if (parts.length !== 2) {
            alert(t('errInvalidOrgMapFormat', { line: i + 1, content: line.replace(/\\n/g, ' ') }));
            return;
          }

          const org = parts[0].trim().toLowerCase();
          const secretKey = parts[1].trim();

          if (!org || !secretKey) {
            alert(t('errEmptyOrgOrKey', { line: i + 1, content: line }));
            return;
          }

          if (!/^[A-Z0-9_]+$/.test(secretKey)) {
            alert(t('errInvalidSecretKeyName', { line: i + 1, secretKey }));
            return;
          }

          map[org] = secretKey;
        }
      }
  
      // 保存前差集提示 + 清空确认
      const removedOrgs = Object.keys(savedOrgTokenMap).filter(o => !(o in map));
      if (removedOrgs.length > 0) {
        const removedList = removedOrgs.map(o => o + ' = ' + savedOrgTokenMap[o]).join('\\n');
        if (Object.keys(map).length === 0) {
          if (!confirm(t('confirmClearAllBindings', { list: removedList }))) return;
        } else {
          if (!confirm(t('confirmRemoveBindings', { list: removedList }))) return;
        }
      }

      const originalText = btn.textContent;
      btn.disabled = true;
      btn.textContent = t('checking');

      try {
        for (const secretKey of Object.values(map)) {
          const checkRes = await fetch('/api/settings/check-secret', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ secretKey })
          });
          const checkData = await checkRes.json();
          if (!checkData.success) {
            alert(t('errSecretNotFoundSaveFailed', { secretKey }));
            return;
          }
        }

        const res = await fetch('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ org_token_map: JSON.stringify(map) })
        });
        const result = await res.json();
        if (result.success) {
          savedOrgTokenMap = map;
          alert(t('orgTokenSaveSuccess'));
        } else {
          alert(t('saveFailed') + result.message);
        }
      } catch(e) { 
        alert(t('requestFailed') + e.message); 
      } finally {
        btn.disabled = false; 
        btn.textContent = originalText;
      }
    }

    async function pollCleanupStatus(btn, originalText, r2MaxGb) {
      let attempts = 0;
      const poll = async () => {
        try {
          attempts++;
          if (attempts > 60) {
            alert(t('cleanupTimeout')); btn.disabled = false; btn.textContent = originalText; loadLogs(); return;
          }
          const res = await fetch('/api/backup/cleanup-status');
          const data = await res.json();
          if (data.status === 'pending') {
            btn.textContent = t('cleaningUp') + ' (' + (attempts * 3) + 's)';
            setTimeout(poll, 3000);
          } else if (data.status === 'done') {
            await fetch('/api/settings', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ 
                r2_max_gb: r2MaxGb, 
                backup_retain_count: parseInt(document.getElementById('backupRetainCount').value, 10),
                backup_min_retain_count: parseInt(document.getElementById('minRetainCount').value, 10), 
                backup_failed_retain_count: parseInt(document.getElementById('failedRetainCount').value, 10),
                worm_lock_days: parseInt(document.getElementById('lockDays').value, 10),
                alert_channel: document.getElementById('alertChannel').value,
                alert_webhook: document.getElementById('alertWebhook').value.trim(),
                alert_template: document.getElementById('alertTemplate').value
              })
            });
            await fetch('/api/settings/check-space', { method: 'POST' });
            alert(t('settingsSaved') + data.message);
            btn.disabled = false; btn.textContent = originalText; loadLogs();
          } else if (data.status === 'error') {
            alert(t('cleanupFailed') + data.message);
            btn.disabled = false; btn.textContent = originalText; loadLogs();
          }
        } catch (e) { console.error(t('cleanupTimeout'), e); setTimeout(poll, 3000); }
      };
      poll();
    }

    async function resumeBackups() {
      if (!confirm(t('confirmResume'))) return;
      try {
        const res = await fetch('/api/settings', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ backup_paused: 'false' })
        });
        const result = await res.json();
        if (result.success) { alert(t('resumeSuccess')); location.reload(); }
        else alert(t('resumeFailed') + result.message);
      } catch (e) { alert(t('requestFailed') + e.message); }
    }

    async function triggerManualBackup() {
      const repo = document.getElementById('manualRepo').value.trim();
      const branch = document.getElementById('manualBranch').value.trim();
      if (!repo || !repo.includes('/')) { alert(t('inputValidRepo')); return; }
      const btn = document.getElementById('startBackupBtn');
      btn.disabled = true; btn.textContent = t('verifyingRepo');
      try {
        const res = await fetch('/api/backup/trigger', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ repo, branch })
        });
        const result = await res.json();
        if (result.success && result.needConfirm) {
          if (confirm(t('confirmForceBackup'))) {
            btn.textContent = t('backingUp') + '...';
            const forceRes = await fetch('/api/backup/trigger', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ repo: result.actualRepo || repo, branch: result.actualBranch || branch, force: true })
            });
            const forceResult = await forceRes.json();
            if (forceResult.success) {
              pollManualStatus(btn);
            } else {
              alert(t('submitFailed') + forceResult.message);
              btn.disabled = false; btn.textContent = t('startBackup');
            }
          } else {
            btn.disabled = false; btn.textContent = t('startBackup');
          }
          return;
        }
        if (result.success) {
          btn.textContent = t('backingUp') + ' (' + result.branch + ')...';
          pollManualStatus(btn);
        } else {
          const errMsg = result.errorCode ? t(result.errorCode, result.params || {}) : (result.message || t('unknownError'));
          alert(t('submitFailed') + errMsg);
          btn.disabled = false; btn.textContent = t('startBackup');
        }
      } catch (e) {
        alert(t('requestFailed') + e.message);
        btn.disabled = false; btn.textContent = t('startBackup');
      }
    }

    async function retryBackup(repo, branch, btn) {
      btn.disabled = true; btn.textContent = t('retrying');
      try {
        const res = await fetch('/api/backup/trigger', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ repo, branch })
        });
        const result = await res.json();
        if (result.success && result.needConfirm) {
          if (confirm(t('confirmForceBackup'))) {
            btn.textContent = t('retrying') + '...';
            const forceRes = await fetch('/api/backup/trigger', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ repo, branch, force: true })
            });
            const forceResult = await forceRes.json();
            if (forceResult.success) {
              pollRetryStatus(btn);
            } else {
              alert(t('submitFailed') + forceResult.message);
              btn.disabled = false; btn.textContent = t('retry');
            }
          } else {
            btn.disabled = false; btn.textContent = t('retry');
          }
          return;
        }
        if (result.success) {
          pollRetryStatus(btn);
        } else {
          const errMsg = result.errorCode ? t(result.errorCode, result.params || {}) : (result.message || t('unknownError'));
          alert(t('submitFailed') + errMsg);
          btn.disabled = false; btn.textContent = t('retry');
        }
      } catch (e) {
        alert(t('requestFailed') + e.message);
        btn.disabled = false; btn.textContent = t('retry');
      }
    }

    async function pollRetryStatus(btn) {
      let attempts = 0;
      const poll = async () => {
        try {
          attempts++;
          if (attempts > 60) {
            alert(t('backupTimeout')); btn.disabled = false; btn.textContent = t('retry'); loadLogs(); return;
          }
          const res = await fetch('/api/backup/trigger-status');
          const data = await res.json();
          if (data.status === 'pending') setTimeout(poll, 3000);
          else if (data.status === 'done') {
            alert(t('backupSuccess', {repo: data.repo, branch: data.branch, size: formatSize(data.fileSize)}));
            btn.disabled = false; btn.textContent = t('retry'); loadLogs();
          } else if (data.status === 'error') {
            alert(t('backupFailed') + data.message);
            btn.disabled = false; btn.textContent = t('retry'); loadLogs();
          }
        } catch (e) { console.error(t('backupTimeout'), e); setTimeout(poll, 3000); }
      };
      setTimeout(poll, 2000);
    }

    async function deleteBackupById(id, btn) {
      if (!confirm(t('confirmDelete', {name: '#' + id}))) return;
      btn.disabled = true; btn.textContent = t('deleting');
      try {
        const res = await fetch('/api/backup/delete?id=' + id, { method:'DELETE' });
        const result = await res.json();
        if (result.success) {
          alert(t('deleteSuccess'));
          loadLogs();
        } else {
          const errMsg = result.errorCode ? t(result.errorCode, result.params || {}) : (result.message || t('unknownError'));
          alert(t('deleteFailed') + errMsg);
          btn.disabled = false; btn.textContent = t('delete');
        }
      } catch (e) {
        alert(t('requestFailed') + e.message);
        btn.disabled = false; btn.textContent = t('delete');
      }
    }

    async function pollManualStatus(btn) {
      let attempts = 0;
      const poll = async () => {
        try {
          attempts++;
          if (attempts > 60) {
            alert(t('backupTimeout')); btn.disabled = false; btn.textContent = t('startBackup'); loadLogs(); return;
          }
          const res = await fetch('/api/backup/trigger-status');
          const data = await res.json();
          if (data.status === 'pending') setTimeout(poll, 3000);
          else if (data.status === 'done') {
            alert(t('backupSuccess', {repo: data.repo, branch: data.branch, size: formatSize(data.fileSize)}));
            document.getElementById('manualRepo').value = '';
            document.getElementById('manualBranch').value = '';
            btn.disabled = false; btn.textContent = t('startBackup'); loadLogs();
          } else if (data.status === 'error') {
            alert(t('backupFailed') + data.message);
            btn.disabled = false; btn.textContent = t('startBackup'); loadLogs();
          }
        } catch (e) { console.error(t('backupTimeout'), e); setTimeout(poll, 3000); }
      };
      setTimeout(poll, 2000);
    }

    async function syncOrganization() {
      const org = document.getElementById('syncOrgName').value.trim();
      const limit = document.getElementById('syncLimit').value || 10;
      if (!org) { alert(t('inputOrgName')); return; }
      if (!confirm(t('confirmFullBackup', {org: org, limit: limit}))) return;
      const btn = document.getElementById('startFullBackupBtn');
      const originalText = btn.textContent;
      btn.disabled = true;
      btn.textContent = t('runningInBackground');
      btn.setAttribute('data-poll-attempts', '0');
      isPolling = false;
      try {
        const res = await fetch('/api/backup/sync-org', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ org, limit: parseInt(limit, 10) })
        });
        const result = await res.json();
        if (result.success) {
          if (!isPolling) { isPolling = true; pollSyncStatus(btn, originalText); }
        } else {
          const errMsg = result.errorCode ? t(result.errorCode, result.params || {}) : (result.message || t('unknownError'));
          alert(t('submitFailed') + errMsg);
          btn.disabled = false; btn.textContent = originalText; loadLogs();
        }
      } catch (e) {
        alert(t('requestFailed') + e.message);
        btn.disabled = false; btn.textContent = originalText; loadLogs();
      }
    }

    async function pollSyncStatus(btn, originalText) {
      try {
        const res = await fetch('/api/backup/sync-status');
        const data = await res.json();
        if (data.status === 'pending') {
          const attempts = parseInt(btn.getAttribute('data-poll-attempts') || '0', 10);
          if (attempts >= 60) {
            isPolling = false; btn.disabled = false; btn.textContent = originalText;
            alert(t('fullBackupTimeout')); loadLogs(); return;
          }
          btn.setAttribute('data-poll-attempts', attempts + 1);
          setTimeout(() => pollSyncStatus(btn, originalText), 3000);
        } else if (data.status === 'done') {
          isPolling = false; btn.disabled = false; btn.textContent = originalText;
          let msg = t('fullBackupComplete', {success: data.successCount, failed: data.failedCount, skipped: data.skipped});
          if (data.warning) msg += '\\n\\n' + t(data.warning);
          alert(msg);
          loadLogs();
        } else if (data.status === 'error') {
          isPolling = false; btn.disabled = false; btn.textContent = originalText;
          let errMsg = data.message;
          if (data.errorCode) {
            if (data.params && data.params.msg) {
              const translatedMsg = t(data.params.msg);
              errMsg = t(data.errorCode, { msg: translatedMsg, success: data.params.success, failed: data.params.failed });
            } else {
              errMsg = t(data.errorCode, data.params || {});
            }
          }
          alert(t('fullBackupFailed') + errMsg); 
          loadLogs();
        }
      } catch (e) { console.error(t('fullBackupTimeout'), e); setTimeout(() => pollSyncStatus(btn, originalText), 3000); }
    }

    function renderTable(){
      const tbody = document.querySelector('#logTable tbody');
      tbody.innerHTML = '';
      
      const selectedRepo = document.getElementById('repoFilter').value;
      const selectedOwner = document.getElementById('ownerFilter').value;

      const filteredLogs = allLogs.filter(log => {
        if (!log.repo_name) return !selectedRepo && !selectedOwner;
        const [owner] = log.repo_name.split('/');
        const matchRepo = !selectedRepo || log.repo_name === selectedRepo;
        const matchOwner = !selectedOwner || owner === selectedOwner;
        return matchRepo && matchOwner;
      });

      // 失败记录永远置顶
      filteredLogs.sort((a, b) => {
        const isFailA = (a.status === 'error' || a.status === 'failed') ? 1 : 0;
        const isFailB = (b.status === 'error' || b.status === 'failed') ? 1 : 0;
        if (isFailA !== isFailB) return isFailB - isFailA; 
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });

      if (filteredLogs.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8">' + t('noRecords') + '</td></tr>';
        return;
      }

      const lang = getLang();
      filteredLogs.forEach(log => {
        const tr = document.createElement('tr');
        const isSuccess = log.status === 'done' || log.status === 'success';
        let statusText = isSuccess ? t('success') : ((log.status === 'error' || log.status === 'failed') ? t('failed') : t('unknownStatus'));
        const dateStr = log.created_at ? new Date(log.created_at).toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-US') : '-';
        let displayError = log.error_msg || '-';
        if (log.error_msg === 'errBackupSuccessMsg' || log.error_msg === '备份成功') {
          displayError = t('errBackupSuccessMsg');
        } else if (log.error_msg === 'errBackupSpaceFull' || log.error_msg.includes('空间依然不足')) {
          displayError = t('errBackupSpaceFull');
        } else if (log.error_msg === 'errBackupPaused' || log.error_msg.includes('已暂停所有备份功能')) {
          displayError = t('errBackupPaused');
        } else if (log.error_msg && log.error_msg.startsWith('errRepoNotFoundMsg')) {
          const repo = log.error_msg.split('|')[1] || '';
          displayError = t('errRepoNotFoundMsg', { repo });
        } else if (log.error_msg && log.error_msg.startsWith('errGithubApi')) {
          const status = log.error_msg.split('|')[1] || 'Unknown';
          displayError = t('errGithubApi', { status });
        } else if (log.error_msg === 'errGithubTokenExpired') {
          displayError = t('errGithubTokenExpired');
        } else if (log.error_msg === 'errNoGithubTokenMsg' || log.error_msg === 'errNoGithubToken') {
          displayError = t('errNoGithubTokenMsg');
        } else if (log.error_msg === 'errTokenInvalidOrExpiredMsg' || log.error_msg === 'errTokenInvalidOrExpired') {
          displayError = t('errTokenInvalidOrExpiredMsg');
        } else if (log.error_msg === 'errTokenNoRepoScopeMsg' || log.error_msg === 'errTokenNoRepoScope') {
          displayError = t('errTokenNoRepoScopeMsg');
        } else if (log.error_msg && log.error_msg.startsWith('errBranchNotFoundMsg')) {
          const parts = log.error_msg.split('|');
          displayError = t('errBranchNotFoundMsg', { repo: parts[1] || '', branch: parts[2] || '' });
        } else if (log.error_msg === 'errGithubRateLimitMsg' || log.error_msg === 'errGithubRateLimit') {
          displayError = t('errGithubRateLimitMsg');
        } else if (log.error_msg && log.error_msg.startsWith('errGithubBlockedMsg')) {
          const repo = log.error_msg.split('|')[1] || '';
          displayError = t('errGithubBlockedMsg', { repo });
        } else if (log.error_msg && log.error_msg.startsWith('errRepoAccessDenied')) {
          const repo = log.error_msg.split('|')[1] || '';
          displayError = t('errRepoAccessDenied', { repo });
        }

        const cells = [
          dateStr, log.repo_name || '-', log.branch || '-', log.file_name || '-',
          formatSize(log.file_size), statusText, displayError
        ];
        cells.forEach((v,i) => {
          const td = document.createElement('td');
          td.textContent = v;
          if (i === 5) td.className = isSuccess ? 'status-success' : 'status-failed';
          tr.appendChild(td);
        });
        const tdAction = document.createElement('td');
        if (log.repo_name) {
          if (isSuccess) {
            const a = document.createElement('a');
            a.href = '/api/backup/download?file=' + encodeURIComponent(log.file_name);
            a.className = 'btn btn-download'; a.textContent = t('download');
            tdAction.appendChild(a);
          } else {
            const retryBtn = document.createElement('button');
            retryBtn.className = 'btn btn-retry'; retryBtn.textContent = t('retry');
            retryBtn.onclick = () => retryBackup(log.repo_name, log.branch || '', retryBtn);
            tdAction.appendChild(retryBtn);
          }
          const b = document.createElement('button');
          b.className = 'btn btn-delete'; b.textContent = t('delete');
          if (log.file_name) {
            b.onclick = () => deleteBackup(log.file_name, b);
          } else {
            b.onclick = () => deleteBackupById(log.id, b);
          }
          tdAction.appendChild(b);
        } else tdAction.textContent = '-';
        tr.appendChild(tdAction);
        tbody.appendChild(tr);
      });
    }

    applyLang();
    loadSettings();
    loadLogs();
<\/script>
</body></html>`;
}

// ---------- API：日志 ----------
async function handleGetLogs(request, env) {
  if (!isAuthed(request, env)) return new Response("Unauthorized", { status: 401 });
  try {
    const { results } = await env.DB.prepare("SELECT * FROM backups ORDER BY created_at DESC LIMIT 50").all();
    return new Response(JSON.stringify({ logs: results }), { headers: { "Content-Type": "application/json" } });
  } catch (e) { return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { "Content-Type": "application/json" } }); }
}

async function handleGetSettings(request, env) {
  if (!isAuthed(request, env)) return Response.json({ success: false, errorCode: "errUnauthorized" }, { status: 401 });
  try {
    const { results } = await env.DB.prepare("SELECT key, value FROM settings").all();
    const settings = {};
    for (const row of results) settings[row.key] = row.value;
    if (!settings.backup_retain_count) settings.backup_retain_count = BACKUP_RETAIN_COUNT_DEFAULT.toString();
    if (settings.backup_min_retain_count === undefined) settings.backup_min_retain_count = BACKUP_MIN_RETAIN_COUNT_DEFAULT.toString();
    if (settings.backup_failed_retain_count === undefined) settings.backup_failed_retain_count = BACKUP_FAILED_RETAIN_COUNT_DEFAULT.toString();
    if (settings.alert_channel === undefined) settings.alert_channel = "dingtalk";
    if (settings.alert_webhook === undefined) settings.alert_webhook = "";
    if (settings.alert_template === undefined) settings.alert_template = "";
    if (settings.alert_email_enabled === undefined) settings.alert_email_enabled = "false";
    if (settings.alert_email_from === undefined) settings.alert_email_from = "";
    if (settings.alert_email_to === undefined) settings.alert_email_to = "";
    return Response.json({ success: true, settings });
  } catch (e) { return Response.json({ success: false, message: e.message }, { status: 500 }); }
}

async function handleSaveSettings(request, env) {
  if (!isAuthed(request, env)) return Response.json({ success: false, errorCode: "errUnauthorized" }, { status: 401 });
  try {
    const body = await parseJson(request);
    if (body.backup_paused === 'false') await env.DB.prepare("UPDATE settings SET value = 'false' WHERE key = 'backup_paused'").run();
    if (body.r2_max_gb !== undefined) await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('r2_max_gb', ?)").bind(body.r2_max_gb.toString()).run();
    
    let newN = null;
    if (body.backup_retain_count !== undefined) {
      newN = parseInt(body.backup_retain_count, 10);
      if (Number.isFinite(newN) && newN >= 1) await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('backup_retain_count', ?)").bind(newN.toString()).run();
      else newN = null;
    }
    if (newN === null) newN = await getRetainCount(env);

    if (body.backup_min_retain_count !== undefined) {
      let newM = parseInt(body.backup_min_retain_count, 10);
      if (!Number.isFinite(newM) || newM < 1) newM = 1;
      if (newM > newN) newM = newN;
      await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('backup_min_retain_count', ?)").bind(newM.toString()).run();
    }
    if (body.backup_failed_retain_count !== undefined) {
      const failedRetainCount = parseInt(body.backup_failed_retain_count, 10);
      if (Number.isFinite(failedRetainCount) && failedRetainCount >= 0) await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('backup_failed_retain_count', ?)").bind(failedRetainCount.toString()).run();
    }
    if (body.worm_lock_days !== undefined) {
      const lockDays = parseInt(body.worm_lock_days, 10);
      if (Number.isFinite(lockDays) && lockDays >= 0 && lockDays <= 30) await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('worm_lock_days', ?)").bind(lockDays.toString()).run();
    }    
    if (body.alert_webhook !== undefined) {
      await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('alert_webhook', ?)").bind(body.alert_webhook).run();
    }
    if (body.alert_channel !== undefined) {
      const ch = body.alert_channel.toString();
      const allowed = ALERT_CHANNELS;
      if (allowed.includes(ch)) {
        await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('alert_channel', ?)").bind(ch).run();
      }
    }
    if (body.alert_template !== undefined) {
      await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('alert_template', ?)").bind(body.alert_template.toString()).run();
    }
    // 灾备邮箱配置保存
    if (body.alert_email_enabled !== undefined) {
      const enabled = body.alert_email_enabled === true || body.alert_email_enabled === 'true' ? 'true' : 'false';
      await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('alert_email_enabled', ?)").bind(enabled).run();
    }
    if (body.alert_email_from !== undefined) {
      await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('alert_email_from', ?)").bind(body.alert_email_from.toString()).run();
    }
    if (body.alert_email_to !== undefined) {
      await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('alert_email_to', ?)").bind(body.alert_email_to.toString()).run();
    }
    if (body.org_token_map !== undefined) {
      try {
        const map = JSON.parse(body.org_token_map);
        for (const secretKey of Object.values(map)) {
          if (!env[secretKey]) {
            return Response.json({ 
              success: false, 
              errorCode: "errSecretNotFound", 
              params: { secretKey } 
            }, { status: 400 });
          }
        }
      } catch (e) {}
      
      await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('org_token_map', ?)").bind(body.org_token_map).run();
    }
    return Response.json({ success: true, errorCode: "errSettingsSaved" });
  } catch (e) { return Response.json({ success: false, message: e.message }, { status: 500 }); }
}

async function handleCheckSpace(request, env) {
  if (!isAuthed(request, env)) return Response.json({ success: false }, { status: 401 });
  try {
    await checkAndCleanSpace(env, 0);
    return Response.json({ success: true });
  } catch (e) { return Response.json({ success: true, stillPaused: true }); }
}

async function handleDownloadBackup(request, env) {
  if (!isAuthed(request, env)) return new Response("未授权访问", { status: 401 });
  const url = new URL(request.url);
  const fileName = url.searchParams.get("file");
  if (!fileName || !isValidBackupFileName(fileName)) return new Response("缺少文件参数或非法文件名", { status: 400 });
  if (!env.DB) return new Response("D1 DB not configured", { status: 500 });
  
  const row = await env.DB.prepare("SELECT file_name FROM backups WHERE file_name = ? AND status IN ('done','success') LIMIT 1").bind(fileName).first();
  if (!row) return new Response("备份记录不存在", { status: 404 });

  try {
    const backupFile = await env.BUCKET.get(fileName);
    if (!backupFile) return new Response("备份文件不存在，可能已被删除", { status: 404 });
    const asciiFallback = fileName.replace(/[^\x20-\x7E]/g, "_");
    const disposition = `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
    const headers = new Headers();
    headers.set("Content-Disposition", disposition);
    headers.set("Content-Type", backupFile.httpMetadata?.contentType || "application/gzip");
    headers.set("Content-Length", String(backupFile.size));
    return new Response(backupFile.body, { headers });
  } catch (e) { return new Response(`下载失败: ${e.message}`, { status: 500 }); }
}

async function handleDeleteBackup(request, env) {
  if (!isAuthed(request, env)) return Response.json({ success: false, errorCode: "errUnauthorized" }, { status: 401 });
  const url = new URL(request.url);
  const fileName = url.searchParams.get("file");
  const idParam = url.searchParams.get("id");
  if (!fileName && !idParam) return Response.json({ success: false, errorCode: "errMissingFileParam" }, { status: 400 });
  if (!env.DB) return Response.json({ success: false, errorCode: "errDbNotConfigured" }, { status: 500 });

  let row;
  if (idParam) {
    const id = parseInt(idParam, 10);
    row = await env.DB.prepare("SELECT id, file_name, status, created_at FROM backups WHERE id = ? LIMIT 1").bind(id).first();
  } else {
    row = await env.DB.prepare("SELECT id, file_name, status, created_at FROM backups WHERE file_name = ? LIMIT 1").bind(fileName).first();
  }
  if (!row) return Response.json({ success: false, errorCode: "errRecordNotFound" }, { status: 404 });

  if (row.status === 'done' || row.status === 'success') {
    const lockDays = await getWormLockDays(env);
    if (lockDays > 0) {
      const backupTime = new Date(row.created_at || Date.now()).getTime();
      const expiryTime = backupTime + lockDays * 24 * 60 * 60 * 1000;
      if (Date.now() < expiryTime) {
        return Response.json({ success: false, errorCode: "wormProtected", params: { days: Math.ceil((expiryTime - Date.now()) / (1000 * 60 * 60 * 24)) } }, { status: 403 });
      }
    }
  }

  try {
    if (row.file_name && (row.status === 'done' || row.status === 'success')) {
      try { await env.BUCKET.delete(row.file_name); } catch (r2Error) { console.warn(`R2 删除失败: ${row.file_name}`, r2Error); }
    }
    await env.DB.prepare("DELETE FROM backups WHERE id = ?").bind(row.id).run();
    return Response.json({ success: true, errorCode: "errDeleteSuccess" });
  } catch (e) { return Response.json({ success: false, message: e.message }, { status: 500 }); }
}

export default index_default;
