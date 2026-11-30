# Resource Consumption Estimates and Security Hardening

**English** | [简体中文](./RESOURCE-LIMITS.md)

This document explains the actual resource consumption of this project under the **Cloudflare free tier**, along with WAF rate limiting recommendations to prevent quota abuse. All figures below were derived by tallying the actual calls in `src/index.js` (v2.24).

**Bottom line first**: normal personal use incurs no cost. Of the four quotas, the one that will be reached first is **KV writes (1000/day)**; the only item that can generate a bill is **R2 storage exceeding 10 GB**. Only three extreme scenarios trigger overage — frequent manual operations in the admin panel, setting the R2 space limit above 10 GB, and high-frequency hammering of the `/webhook` or `/admin` endpoints.

---

## 1. Resource Consumption per Operation

The table below estimates D1 row reads based on **~50 successful backup records in the table** (D1 bills by "rows scanned", and the capacity check aggregates the whole table — the larger the table, the higher this column).

| Operation | Worker requests | KV writes | KV deletes | D1 row reads | D1 row writes | R2 writes |
|---|---|---|---|---|---|---|
| Open / refresh admin panel | 4 | 0 | 0 | ~70 | 0 | 0 |
| Manual backup of a single repo (one run) | 2–4 | 2 | 2 | ~150 | 2+ | 1 |
| Full-org backup (10 repos) | 4–7 | 2 | 2 | ~1500 | 12+ | 10 |
| Save settings (including triggered cleanup) | 4–7 | 2 | 2 | ~200 | 8+ | 0 |
| Save binding config (K bindings) | K+1 | 0 | 0 | ~10 | 1 | 0 |
| Delete a single backup | 1 | 0 | 0 | ~3 | 1 | 0 |
| Automated audit and re-backup (new, see below) | 1 | 0 | 0 | 2N+2M | 0–M | 0–M |
| **Webhook auto-backup (one push)** | 1 | **0** | **0** | ~150 | 2+ | 1 |

A few notes:

- **Opening the admin panel is 4 requests**: the page itself once, `/api/settings` fetched twice (by `loadSettings` and `loadLogs`), and `/api/logs` once.
- **Manual backup, full-org backup, and saving settings all involve background tasks**; the front end polls status every second, and one of the KV "deletes" comes from clearing the key after the poll reads the final result.
- **The main source of D1 row reads is the capacity check**: before and after each backup, `SELECT SUM(file_size)` is run several times to aggregate the entire `backups` table. So **the more backup records, the higher this item** — independent of repository size.
- **The new "automated audit and re-backup"**: N = number of successful backup records, M = the subset whose objects are missing. It performs one R2 HEAD query (Class B operation) per record, and when an object is found missing, queries the fallback record once more, and if needed re-backs it up once and deletes the stale record. Overall cost scales linearly with **the total number of backup records**; with thousands of records a single audit becomes noticeably heavy, so run it occasionally rather than clicking it frequently.

The most important point: **the Webhook auto-backup path never touches KV** — no writes, no deletes. In a push-driven auto-backup setup, the most constrained KV write quota is never consumed.

---

## 2. Free Quotas and Overage Thresholds

| Resource | Free quota | Overage condition | Realistic likelihood |
|---|---|---|---|
| KV writes | 1000/day | ~500 panel backups/day | Low |
| KV deletes | 1000/day | ~500 panel backups/day | Low |
| KV reads | 100,000/day | ~30,000 panel operations/day | Very low |
| Worker requests | 100,000/day | ~20,000 manual backups, or 100,000 Webhook/day | Very low |
| D1 row reads | 5,000,000 rows/day | ~30,000 backups/day (~150 rows each per the table above) | Nearly impossible |
| D1 row writes | 100,000 rows/day | ~50,000 backups/day | Nearly impossible |
| R2 storage | 10 GB/month | See section 3 | **At risk** |
| R2 Class A operations | 1,000,000/month | ~1,000,000 successful backups/month | Nearly impossible |
| R2 Class B operations | 10,000,000/month | ~10,000,000 downloads/month | Nearly impossible |

KV **writes** and **deletes** are two separate 1000/day quotas, and each panel backup consumes 2 of each, so both top out at roughly the same point — about 500 operations. This is the first of the four lines to be reached.

> D1 bills by **rows scanned**, not rows returned. The capacity check's aggregate query scans the entire `backups` table, so the "number of backup records" is itself a cost factor; if D1 reads ever climb quickly, first check whether the backup retention count is set too high.
>
> The free tier also has three limits: **10ms CPU per invocation, at most 50 subrequests per request, and 128MB memory**. Fetching a large repository's tarball is pure I/O and consumes almost no CPU, so these limits are not easily triggered in normal backups; they only become bottlenecks for large operations such as "online restore in the panel" (a problem for the forthcoming Git bundle version).

---

## 3. R2 Storage Capacity Estimates

R2 free storage is 10 GB/month, and usage is determined by **data volume** rather than operation count. The formula:

```text
Space used ≈ repositories × branches × retained copies per repo × average archive size
```

Estimated with **5 retained copies per repo and an 8 GB cap** (the panel defaults), the number of (repositories × branches) needed to fill the cap:

| Average archive size | Capacity (repos × branches) |
|---|---|
| 10 MB | ~163 |
| 20 MB | ~82 |
| 50 MB | ~33 |
| 100 MB | ~16 |
| 200 MB | ~8 |

Three things behind this:

- Archive size refers to the actual compressed tarball size; pure-code repositories are commonly a few MB to a few tens of MB, while repositories with large binary files are significantly larger.
- **The retention count is a multiplier**: raising the default 5 to 10 halves the number of repositories that fit in the same space.
- **Disaster-recovery locking (`worm_lock_days`)** makes locked objects undeletable during the lock period — even a triggered cleanup cannot remove them before expiry. So with locking enabled, actual usage exceeds the "retained copies × archive size" estimate; the longer the lock period, the more space must be reserved.
- **Multiple branches each count as a separate copy**: backups are stored per "repository × branch", so a repository with 3 backed-up branches occupies 3 copies.

---

## 4. WAF Rate Limiting Recommendations

### 4.1 Specification Constraints of Free-Tier Rate Limiting

| Item | Free tier |
|---|---|
| Number of rules | Usually only **1** (multiple rules require Pro) |
| Counting dimension | **By client IP** |
| Request period | Minimum **10 seconds** |
| Action | Mainly Block |

Counting by IP is a hard limitation on the free tier: each IP is counted separately, so **changing IP bypasses it**, and distributed abuse is outside this rule's protection.

### 4.2 What Threshold to Set

When a single IP keeps hammering and sits right at the threshold edge, the allowed volume = threshold ÷ period in seconds × 86400:

| Threshold (per 10s) | Worst-case daily allowance per IP | vs. 100,000/day |
|---|---|---|
| 20 | 172,800 | 73% over |
| 15 | 129,600 | 30% over |
| **10 (recommended)** | 86,400 | 14% spare |
| 5 | 43,200 | 57% spare |

- Only a threshold **≤ 10** ensures a single IP cannot, even at worst, fit within the 100,000/day quota.
- Normal backup operations (opening the panel is ~4 requests, one backup is ~2–4) are far below this line and won't be caught by mistake.
- Requests blocked by rate limiting are returned at the edge, **not forwarded to the Worker and not consuming request quota** — which is exactly the value of this rule.

### 4.3 Mitigation Duration Matters More Than the Threshold

- Once triggered, the IP is blocked for a period (Mitigation timeout / Action Duration). **Set this as long as possible** (the longest available option, e.g. 1 hour); while blocked, all requests from that IP are not counted.
- If the mitigation duration is only 10 seconds, it amounts to letting a batch through every 20 seconds, and the actual allowed volume approaches the worst-case values in the table above; set it to 1 hour and, after one trigger, an hour of abuse from the same IP is voided, keeping actual consumption far below the theoretical value.
- If none of the available options is long, prioritize lowering the threshold to 5–10.

### 4.4 Rule Syntax and Recommended Values

To protect only the backup domain itself, match by host:

```text
(lower(http.host) eq "fkgit.ai99cn.com")
```

To protect only the admin panel and Webhook without affecting other paths, switch to path matching:

```text
(http.request.uri.path eq "/admin") or (http.request.uri.path eq "/webhook")
```

Each approach has trade-offs: by host covers the whole site, by path protects only the key endpoints — on the free tier you can only choose one.

---

## 5. Three Practices to Guarantee Zero Cost

- **Keep the R2 cap at 8 GB**: 8 is the default; do not raise it, and the storage line will never be crossed.
- **Prefer Webhook auto-triggered backups**: this path consumes zero KV, saving the most constrained write quota entirely.
- **Add access control to `/webhook` and `/admin`**: use Cloudflare's rate limiting rules to block abnormally frequent requests, preventing malicious consumption of Worker request count.

> Note that if a rate limiting rule also covers a domain serving other normal traffic, a threshold of 10 requests/10 seconds may harm legitimate users; limiting it to the pure backup domain, or switching to path matching, is safer. Also, IP-based counting on the free tier cannot stop distributed abuse, but the likelihood of a targeted attack on a personal project is very low, and combined with the 8 GB R2 cap it is sufficiently safe.
