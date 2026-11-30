-- GitHub Backup Worker 数据库结构
-- 包含表：backups（备份记录）、settings（系统配置）
-- 本文件用于从零初始化 D1（本地 dev 或全新环境）
--
-- 用法：npx wrangler d1 execute <database_name> --remote --file=./init.sql
--      本地开发：npx wrangler d1 execute <database_name> --local --file=./init.sql

CREATE TABLE IF NOT EXISTS backups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  repo_name TEXT NOT NULL,
  branch TEXT NOT NULL,
  file_name TEXT NOT NULL,
  status TEXT NOT NULL,              -- 'done' | 'error'（历史数据可能为 'success' / 'failed'，查询已兼容）
  error_msg TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,  -- 程序写入时统一使用 ISO-8601 格式（new Date().toISOString()）
  file_size INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

-- 1) cleanupOldBackups：WHERE repo_name=? AND branch=? AND status=? ORDER BY created_at DESC
CREATE INDEX IF NOT EXISTS idx_backups_repo_branch_status_created
  ON backups(repo_name, branch, status, created_at DESC);

-- 2) 下载/删除归属校验：WHERE file_name=? AND status='success'
CREATE INDEX IF NOT EXISTS idx_backups_file_name
  ON backups(file_name);

-- 3) /api/logs 列表：ORDER BY created_at DESC LIMIT 50
CREATE INDEX IF NOT EXISTS idx_backups_created
  ON backups(created_at DESC);
