// i18n dictionary for GitHub Backup Worker
// 独立双语字典文件，方便后续添加新语言（如日语、法语等）
// 新增语言只需在 dict 中添加新的语言键，然后在 UI 中添加对应切换按钮即可

const dict = {
  zh: {
    // 登录页
    loginTitle: 'GitHub 备份管理',
    passwordPlaceholder: '管理员密码',
    loginBtn: '登录',
    wrongPassword: '密码错误',
    
    // 通用
    loading: '加载中...',
    unknown: '未知',
    success: '成功',
    failed: '失败',
    unknownStatus: '未知',
    download: '下载',
    delete: '删除',
    retry: '重试',
    retrying: '重试中...',
    deleting: '删除中...',
    save: '保存',
    saving: '保存中...',
    confirm: '确认',
    cancel: '取消',
    
    // 头部与按钮
    headerTitle: 'GitHub Backup Worker on Cloudflare',
    refreshLogs: '刷新日志',
    logout: '退出',
    startBackup: '开始备份',
    startFullBackup: '开始全量备份',
    resumeBackup: '恢复备份',
    auditLogs: '自动巡检与补备',
    auditConfirm: '巡检会扫描所有记录，若发现文件丢失将自动重试备份该仓库。耗时可能较长，是否继续？',
    auditRunning: '巡检与补备中，请稍候...',
    auditFailed: '巡检失败：',
    
    // 警告横幅
    pauseWarning: '⚠️ R2空间不足，备份无法保存，已暂停所有自动及手动备份功能。请到系统设置调整备份策略或手动"删除"一些旧备份，腾出空间后点击按钮恢复。',
    confirmResume: '确认要恢复备份功能吗？请确保您已经调大了最大可用空间或清理了历史记录。',
    resumeSuccess: '已解除熔断，请刷新页面。',
    resumeFailed: '恢复失败：',
    
    // 手动备份区
    manualBackupTitle: '手动备份单库：',
    manualRepoPlaceholder: 'owner/repo (如 ycscg-org/github-backup-worker)',
    manualBranchPlaceholder: '分支 (留空自动识别 main/master)',
    verifyingRepo: '校验仓库...',
    backingUp: '备份中',
    backupTimeout: '备份超时，已等待3分钟，请稍后刷新日志查看结果',
    backupSuccess: '备份成功！\n仓库：{repo}\n分支：{branch}\n文件大小：{size}',
    backupFailed: '备份失败：',
    confirmForceBackup: '该仓库代码已有最新备份，无需重复备份。\n\n是否强制再次备份？（会覆盖旧的备份记录并占用新的 R2 空间）',
    inputValidRepo: '请输入正确的仓库格式，例如：ycscg-org/github-backup-worker',
    submitFailed: '提交失败：',
    requestFailed: '请求失败：',
    
    // 全量备份区
    fullBackupTitle: '全量备份组织：',
    orgPlaceholder: '组织名 (如 ycscg-org)',
    maxPerRun: '单次最多备份：',
    unit: '个',
    fullBackupHint: '提示：程序会自动跳过已成功备份最新代码的仓库。如果遇到超大仓库导致超时，可把数量改为 1 并单独尝试。',
    inputOrgName: '请输入 GitHub 组织名称',
    confirmFullBackup: '确定要触发组织 "{org}" 的全量备份吗？将自动补齐未备份的仓库（本次最多处理 {limit} 个）。',
    runningInBackground: '后台执行中 (请稍候)...',
    fullBackupTimeout: '后台任务超时，可能因仓库过大导致 Worker 执行超时被中断。请稍后刷新日志查看。',
    fullBackupComplete: '备份完成！\n成功：{success} 个\n失败：{failed} 个\n跳过：{skipped} 个',
    fullBackupFailed: '备份任务失败：',
    
    // 系统设置区
    settingsTitle: '系统设置：',
    r2MaxSpace: '1.R2 最大可用空间：',
    gbUnit: 'GB',
    retainCount: '2.每个仓库/分支最多保留备份：',
    backupsUnit: '个',
    minRetainCount: '3.空间不足时最少保留备份：',
    recordsUnit: '条',
    failedRetainCount: '4.失败记录最多保留：',
    inputValidMinRetain: '最少保留数量必须大于等于1且不能超过最多保留数量',
    errValidMinRetain: '最少保留数量无效',
    lockDays: '灾备锁定天数（0为不锁）：',
    lockDaysUnit: '天',
    alertWebhook: '故障通知：',
    alertWebhookPlaceholder: '粘贴目标地址或密钥',
    settingsHint: '提示：1.请根据你的CF计划类型合理设置最大使用R2空间限制；2.调低成功备份最多保留数会自动删除超出数量的旧备份（不可恢复）；3.空间不足自动清理时，超出每仓库最少保留数的备份会被清理；4.失败记录设为0将删除所有历史失败记录，相当于一键清空失败日志；5.故障通知支持钉钉、Server酱、Slack、Discord、飞书，以及自定义格式（用于自建转发/其他平台）；下方另设独立灾备通知邮箱，实现双渠道冗余。',
    channelDingtalk: '钉钉',
    channelServerchan: 'Server酱/PushPlus',
    channelSlack: 'Slack',
    channelDiscord: 'Discord',
    channelFeishu: '飞书',
    channelCustom: '自定义',
    alertDingtalkHint: '仅填写 access_token（机器人地址中 access_token= 后面的部分）',
    alertServerchanHint: '仅填写 SendKey（sctapi.ftqq.com 后的 SendKey）',
    alertSlackHint: '粘贴 Slack Incoming Webhook 完整地址（https://hooks.slack.com/services/...）',
    alertDiscordHint: '粘贴 Discord Webhook 完整地址（https://discord.com/api/webhooks/...）',
    alertFeishuHint: '粘贴飞书自定义机器人完整地址',
    alertCustomHint: '粘贴完整 Webhook 地址，并在下方填写 Content-Type 与消息模板',
    alertPlaceholderDingtalk: '仅填钉钉机器人 access_token',
    alertPlaceholderServerchan: '仅填 Server酱 SendKey',
    alertPlaceholderSlack: '完整 Slack Webhook URL',
    alertPlaceholderDiscord: '完整 Discord Webhook URL',
    alertPlaceholderFeishu: '完整飞书机器人 Webhook URL',
    alertPlaceholderCustom: '完整 Webhook 地址',
    customTemplateHint: '第一行写 Content-Type（如 application/json 或 text/plain），第二行起写请求体，用 {{message}} 表示消息内容、{{title}} 表示标题。留空则以纯文本发送。',
    customTemplatePlaceholder: 'application/json\n{"content": "{{message}}"}',
    backupEmailTitle: '灾备通知邮箱（独立设置，与主渠道互不影响，双渠道同时配置则同时发送）',
    backupEmailHint: '发件地址填本 Cloudflare 账号下已接入「电子邮件发送」服务的域名中的地址（无需单独创建邮箱，直接填写即可）；收件地址必须是已验证的地址，多个用逗号分隔。接入路径：计算（Compute）→ 电子邮件服务 → 电子邮件发送 → 接入域名。',
    emailFromPlaceholder: '发件地址，如 alert@yourdomain.com',
    emailToPlaceholder: '收件地址，如 you@example.com，多个用逗号分隔',
    testBackupEmail: '测试邮箱',
    backupEmailTestSuccess: '✅ 灾备邮箱测试消息已发送，若您收到该消息，即表示配置正确。',
    backupEmailTestFailed: '❌ 灾备邮箱测试消息发送失败：',
    backupEmailSaved: '✅ 灾备邮箱设置已保存',
    errBackupEmailDisabled: '灾备邮箱未启用，请先勾选启用开关',
    errMissingEmailFrom: '请填写邮件发件地址',
    errMissingEmailTo: '请填写邮件收件地址',
    errInvalidEmailFrom: '发件地址格式不正确，请填写有效的邮箱地址',
    errInvalidEmailTo: '收件地址格式不正确，请填写有效的邮箱地址',
    errEmailSendFailed: '邮件发送失败：{status} {text}',
    errEmailNetwork: '邮件发送网络异常：{msg}',
    inputValidR2: '请输入有效的R2最大空间数值',
    inputValidRetain: '请输入有效的成功备份保留数量（≥1）',
    inputValidFailedRetain: '请输入有效的失败记录保留数量（≥0，0表示不保留任何失败记录）',
    countCleanupFailed: '统计待删除备份失败',
    submitCleanupFailed: '提交清理任务失败',
    cleaningUp: '清理中...',
    cleanupTaskSubmitted: '清理任务已提交，正在后台执行',
    cleanupTimeout: '清理任务超时，已等待3分钟，请稍后刷新日志查看结果',
    settingsSavedNoCleanup: '设置已更新，无需清理旧备份',
    saveFailed: '保存失败：',
    operationFailed: '操作失败：',
    settingsSaved: '设置已保存：',
    cleanupFailed: '清理失败：',
    test: '测试',
    testWebhook: '测试',
    testing: '测试中...',
    sending: '发送中...',
    inputValidWebhook: '请先输入有效的 Webhook 地址',
    errInvalidWebhook: '请填写有效的通知目标（完整 URL 或密钥）',
    errWebhookFailed: '请求失败：{status} {text}',
    errWebhookNetwork: '网络异常：{msg}',
    webhookTestSuccess: '✅ 测试消息已发送，若您收到该消息，即表示配置正确。',
    webhookTestFailed: '❌ 测试消息发送失败：',
    webhookTestMessage: '✅ 这是一条来自 GitHub Backup Worker 的测试消息。',
    orgTokenTitle: 'GitHub Token 绑定配置（可选）：',
    orgTokenHint: '备份公开仓库无需配置 Token；如需备份私有仓库或全量备份组织仓库，请先在终端使用 npx wrangler secret put <键名> 配置真实的 Token，然后在此处填写映射关系(一行一条)。格式：个人或组织名 = Secret键名（如 ycscg = GITHUB_TOKEN_USER_A）。',
    orgTokenPlaceholder: 'org-name = GITHUB_TOKEN_SECRET_NAME',
    orgTokenSaveBtn: '保存绑定配置',
    orgTokenSaveSuccess: '组织 Token 映射已保存成功！',
    errOrgBackupRequiresToken: '操作被拒绝：备份整个组织需要配置 GitHub Token。为防止误输组织名导致大量无效备份，系统拦截了无 Token 的组织备份。请先配置 Token 后重试。',
    errTokenNoRepoScope: '⚠️ 当前 Token 缺少 repo 权限，组织的私有仓库不会出现在备份列表中（公开仓库不受影响）。如需备份私有库，请使用具有 repo scope 的 Token。',

    // 清理确认弹窗
    cleanupConfirmTitle: '此操作将删除：\n',
    cleanupSuccessItem: '- {count} 个超出保留数量的成功备份（含R2文件）\n',
    cleanupFailedAllItem: '- {count} 条历史失败记录（清空所有失败日志）\n',
    cleanupFailedItem: '- {count} 条超出保留数量的失败记录\n',
    cleanupConfirmEnd: '合计 {count} 条记录，删除后不可恢复，是否继续？',
    
    // 筛选与标题
    filterRepo: '筛选仓库：',
    filterOwner: '筛选作者/组织：',
    allOwners: '全部作者/组织',
    allRepos: '全部仓库(失败记录置顶)',
    pageTitle: 'GitHub 备份管理',
    
    // 表格表头
    tableTime: '时间',
    tableRepo: '仓库',
    tableBranch: '分支',
    tableFileName: '文件名',
    tableSize: '大小',
    tableStatus: '状态',
    tableError: '信息',
    tableAction: '操作',
    noRecords: '暂无备份记录',
    loadLogsFailed: '加载日志失败',
    loadSettingsFailed: '加载设置失败',
    
    // 删除确认
    confirmDelete: '确定要删除记录「{name}」吗？此操作不可恢复！',
    deleteSuccess: '删除成功',
    deleteFailed: '删除失败：',
    unknownError: '未知错误',
    
    // 后端错误信息（精简后，只留需要的）
    errUnauthorized: '未授权访问',
    errKvNotBound: 'KV 未绑定',
    errKvNotBoundCleanup: 'KV 未绑定，无法查询清理进度',
    errRepoFormat: '仓库格式错误，请填写 owner/repo',
    errRepoNotFound: '仓库 "{repo}" 不存在，请检查拼写',
    errGithubApi: 'GitHub API 错误: {status}',
    errNoGithubToken: '未配置 GITHUB_TOKEN，访问私有仓库必须配置 Token',
    errTokenInvalidOrExpired: 'GITHUB_TOKEN 无效或已过期，请检查并重新配置',
    errBranchNotFound: '仓库 "{repo}" 的分支 "{branch}" 不存在，请检查分支名拼写',
    errGithubRateLimit: 'GitHub API 请求超限，请稍后重试（或配置有效 Token 提高限额）',
    errGithubBlocked: '仓库 "{repo}" 被 GitHub 屏蔽（DMCA/政策原因），无法访问',
    errInputOrgName: '请填写组织名称',
    errOrgNotFound: '组织 "{org}" 不存在，请检查拼写',
    errManualBackupFailed: '手动备份失败',
    errBackupPaused: '因R2空间不足导致备份失败。',
    errCleanupCountFailed: '统计待清理备份失败',
    errSubmitCleanupFailed: '提交清理任务失败',
    errValidRetain: '成功备份保留数量必须是大于等于1的正整数',
    errValidFailedRetain: '失败记录保留数量必须是大于等于0的整数',
    errBatchCleanupFailed: '批量清理备份失败',
    errCleanupFailedMsg: '清理失败：{msg}，已成功删除 {count} 条记录',
    errCleanupComplete: '清理完成：成功删除 {total} 条记录',
    errCleanupDetails: '（{details}）',
    errCleanupFailedItems: '，{count} 条删除失败',
    errMissingPassword: '缺少密码',
    errPasswordWrong: '密码错误',
    errSettingsSaved: '设置已保存',
    errMissingFileParam: '缺少文件参数',
    errInvalidFileName: '非法文件名',
    errBackupNotFound: '备份记录不存在',
    errBackupFileMissing: '备份文件不存在，可能已被删除',
    errDownloadFailed: '下载失败: {msg}',
    errRecordNotFound: '记录不存在',
    errDeleteSuccess: '删除成功',
    errBackupSuccessMsg: '备份成功',
    errBackupSpaceFull: '因R2空间不足导致备份失败',
    errRepoNotFoundMsg: '仓库 "{repo}" 不存在，请检查拼写',
    errNoGithubTokenMsg: '未配置 GITHUB_TOKEN，访问私有仓库必须配置 Token',
    errTokenInvalidOrExpiredMsg: 'GITHUB_TOKEN 无效或已过期，请检查并重新配置',
    errTokenNoRepoScopeMsg: '当前 Token 缺少 repo 权限，无法访问私有仓库',
    errBranchNotFoundMsg: '仓库 "{repo}" 的分支 "{branch}" 不存在，请检查分支名拼写',
    errGithubRateLimitMsg: 'GitHub API 请求超限，请稍后重试',
    errGithubBlockedMsg: '仓库 "{repo}" 被 GitHub 屏蔽（DMCA/政策原因），无法访问',
    errOrgNotFoundMsg: '组织 "{org}" 不存在，请检查拼写',
    checking: '校验中...',
    errMissingSecretKey: '缺少 Secret 键名',
    errSecretNotFound: '环境变量中未找到该 Secret',
    errSecretNotFoundSaveFailed: '保存失败：Cloudflare 环境中不存在 Secret「{secretKey}」。请先在终端执行 npx wrangler secret put {secretKey} 完成配置。',
    errInvalidOrgMapFormat: '格式错误：第 {line} 行缺少 "=" 号。\n当前内容：{content}\n正确格式应为：组织名 = SECRET键名',
    errEmptyOrgOrKey: '格式错误：第 {line} 行的组织名或键名为空。\n当前内容：{content}',
    errInvalidSecretKeyName: '格式错误：第 {line} 行的 Secret 键名「{secretKey}」不合法。只能包含大写字母、数字和下划线。',
    confirmRemoveBindings: '保存后将不再包含以下绑定，它们会被一并解除：\n{list}\n\n确定要继续保存吗？',
    confirmClearAllBindings: '保存内容为空，将解除以下全部绑定：\n{list}\n\n此操作不可撤销，确定要继续吗？',
    deleteBtn: '删除',
    errRepoAccessDenied: '仓库 "{repo}" 无权访问（可能是私有库且 Token 权限不足）',

    // 巡检及内部错误
    auditComplete: '巡检完成：共发现 {missing} 条幽灵记录。成功补备 {recovered} 个仓库，清理无效记录 {deleted} 条。',
    auditError: '巡检异常: {msg}',
    errBackupWithStats: '{msg}，已成功备份 {success} 个，失败 {failed} 个',
    errOrgFetchFailed: '获取组织仓库列表失败: {status} {text}',
    errTaskTerminated: '备份已被熔断，任务终止',
    errTaskAborted: '备份中途因 R2 存储空间不足被熔断',
    errFatal: '未知系统异常',
    errRepeatedBackup: '该仓库代码已有最新备份，无需重复备份。\n\n是否强制再次备份？',
    wormProtected: '灾备保护：该文件受 WORM 规则保护，距解锁还有 {days} 天，禁止删除。',
    ghostCleaned: '[巡检] 仓库 {repo} 已有更新的安全备份，直接清理幽灵记录',
  },
  
  en: {
    // Login page
    loginTitle: 'GitHub Backup Worker on Cloudflare',
    passwordPlaceholder: 'Admin Password',
    loginBtn: 'Login',
    wrongPassword: 'Incorrect password',
    
    // Common
    loading: 'Loading...',
    unknown: 'Unknown',
    success: 'Success',
    failed: 'Failed',
    unknownStatus: 'Unknown',
    download: 'Download',
    delete: 'Delete',
    retry: 'Retry',
    retrying: 'Retrying...',
    deleting: 'Deleting...',
    save: 'Save',
    saving: 'Saving...',
    confirm: 'Confirm',
    cancel: 'Cancel',
    
    // Header & Buttons
    headerTitle: 'GitHub Backup Worker on Cloudflare',
    refreshLogs: 'Refresh Logs',
    logout: 'Logout',
    startBackup: 'Start Backup',
    startFullBackup: 'Start Full Backup',
    resumeBackup: 'Resume Backups',
    auditLogs: 'Audit & Recover',
    auditConfirm: 'Audit will scan all records and retry backup for missing files. This may take a while. Continue?',
    auditRunning: 'Auditing and recovering, please wait...',
    auditFailed: 'Audit failed: ',
    
    // Pause warning banner
    pauseWarning: '⚠️ R2 storage is full, backups cannot be saved. All automatic and manual backup functions have been paused. Please adjust the backup strategy in System Settings or manually "Delete" some old backups. After freeing up space, click the button to resume.',
    confirmResume: 'Are you sure you want to resume backups? Please make sure you have increased the storage limit or cleaned up old backups.',
    resumeSuccess: 'Circuit breaker lifted. Please refresh the page.',
    resumeFailed: 'Resume failed: ',
    
    // Manual backup section
    manualBackupTitle: 'Manual Backup:',
    manualRepoPlaceholder: 'owner/repo (e.g. ycscg-org/github-backup-worker)',
    manualBranchPlaceholder: 'Branch (leave empty to auto-detect main/master)',
    verifyingRepo: 'Verifying repository...',
    backingUp: 'Backing up',
    backupTimeout: 'Backup timed out after 3 minutes. Please refresh logs later to check results.',
    backupSuccess: 'Backup successful!\nRepository: {repo}\nBranch: {branch}\nFile size: {size}',
    backupFailed: 'Backup failed: ',
confirmForceBackup: 'The latest backup for this repository already exists. Re-backup is not necessary.\n\nDo you want to force a new backup? (This will overwrite the old backup record and consume new R2 space.)',
    inputValidRepo: 'Please enter a valid repository in owner/repo format, e.g.: ycscg-org/github-backup-worker',
    submitFailed: 'Submit failed: ',
    requestFailed: 'Request failed: ',
    
    // Full backup section
    fullBackupTitle: 'Organization Full Backup:',
    orgPlaceholder: 'Organization name (e.g. ycscg-org)',
    maxPerRun: 'Max backups per run:',
    unit: '',
    fullBackupHint: 'Note: Repositories with the latest code already backed up will be automatically skipped. If you encounter timeout for very large repositories, set the count to 1 and try individually.',
    inputOrgName: 'Please enter GitHub organization name',
    confirmFullBackup: 'Are you sure you want to trigger a full backup for "{org}"? Up to {limit} unbacked repositories will be processed in this run.',
    runningInBackground: 'Running in background (please wait)...',
    fullBackupTimeout: 'Background task timed out, possibly interrupted by Worker execution limit due to large repositories. Please refresh logs later to check results.',
    fullBackupComplete: 'Backup complete!\nSuccess: {success}\nFailed: {failed}\nSkipped: {skipped}',
    fullBackupFailed: 'Backup task failed: ',
    
    // Settings section
    settingsTitle: 'System Settings:',
    r2MaxSpace: 'Max R2 Storage:',
    gbUnit: 'GB',
    retainCount: 'Max backups per repo/branch:',
    backupsUnit: '',
    minRetainCount: 'Min backups to keep when space full:',
    recordsUnit: '',
    failedRetainCount: 'Max failed records to keep:',
    inputValidMinRetain: 'Min retain count must be ≥ 1 and ≤ max retain count',
    errValidMinRetain: 'Invalid min retain count',
    lockDays: 'WORM Lock Days (0=off):',
    lockDaysUnit: 'days',
    alertWebhook: 'Failure Alerts (empty=off):',
    alertWebhookPlaceholder: 'Paste target URL or key',
    settingsHint: 'Note: 1. Set R2 storage limit according to your Cloudflare plan; 2. Lowering successful backup retention will automatically delete old backups beyond the new limit (irreversible); 3. When space runs out and automatic cleanup kicks in, backups beyond the configured minimum number to retain per repository will be deleted automatically; 4. Setting failed records to 0 will delete all historical failed logs, equivalent to clearing all failure logs; 5. Failure alerts support DingTalk, ServerChan, Slack, Discord, Feishu, plus a Custom mode for self-hosted relays or other platforms; a separate backup email channel is available below for dual-channel redundancy.',
    channelDingtalk: 'DingTalk',
    channelServerchan: 'ServerChan / PushPlus',
    channelSlack: 'Slack',
    channelDiscord: 'Discord',
    channelFeishu: 'Feishu (Lark)',
    channelCustom: 'Custom',
    alertDingtalkHint: 'Enter only the access_token (the value after access_token= in the bot URL)',
    alertServerchanHint: 'Enter only your SendKey',
    alertSlackHint: 'Paste the full Slack Incoming Webhook URL (https://hooks.slack.com/services/...)',
    alertDiscordHint: 'Paste the full Discord Webhook URL (https://discord.com/api/webhooks/...)',
    alertFeishuHint: 'Paste the full Feishu custom bot URL',
    alertCustomHint: 'Paste the full Webhook URL, then fill in Content-Type and body template below',
    alertPlaceholderDingtalk: 'DingTalk bot access_token only',
    alertPlaceholderServerchan: 'ServerChan SendKey only',
    alertPlaceholderSlack: 'Full Slack Webhook URL',
    alertPlaceholderDiscord: 'Full Discord Webhook URL',
    alertPlaceholderFeishu: 'Full Feishu bot Webhook URL',
    alertPlaceholderCustom: 'Full Webhook URL',
    customTemplateHint: 'First line is Content-Type (e.g. application/json or text/plain); the rest is the request body, with {{message}} replaced by the alert text and {{title}} by the title. Leave empty to send as plain text.',
    customTemplatePlaceholder: 'application/json\n{"content": "{{message}}"}',
    backupEmailTitle: 'Backup Email Channel (independent of the main channel; if both are configured, alerts are sent to both)',
    backupEmailHint: 'Sender address: an address on any domain of this Cloudflare account that is onboarded for Email Sending (you do not need to create this mailbox separately — just type it here). Recipient address must be verified; separate multiple addresses with commas. Onboarding path: Compute > Email Service > Email Sending > Onboard Domain.',
    emailFromPlaceholder: 'Sender address, e.g. alert@yourdomain.com',
    emailToPlaceholder: 'Recipient address, e.g. you@example.com, separate multiple with commas',
    testBackupEmail: 'Test Email',
    backupEmailTestSuccess: '✅ Backup email test message sent. If you received it, your configuration is correct.',
    backupEmailTestFailed: '❌ Backup email test failed: ',
    backupEmailSaved: '✅ Backup email settings saved',
    errBackupEmailDisabled: 'Backup email is not enabled, please check the enable switch first',
    errMissingEmailFrom: 'Please enter the sender email address',
    errMissingEmailTo: 'Please enter the recipient email address',
    errInvalidEmailFrom: 'Invalid sender email format',
    errInvalidEmailTo: 'Invalid recipient email format',
    errEmailSendFailed: 'Email send failed: {status} {text}',
    errEmailNetwork: 'Email network error: {msg}',
    inputValidR2: 'Please enter a valid R2 max storage value',
    inputValidRetain: 'Please enter a valid successful backup retention count (≥1)',
    inputValidFailedRetain: 'Please enter a valid failed record retention count (≥0, 0 means keep no failed records)',
    countCleanupFailed: 'Failed to count backups to delete',
    submitCleanupFailed: 'Failed to submit cleanup task',
    cleaningUp: 'Cleaning up...',
    cleanupTaskSubmitted: 'Cleanup task submitted, running in background',
    cleanupTimeout: 'Cleanup task timed out after 3 minutes. Please refresh logs later to check results.',
    settingsSavedNoCleanup: 'Settings updated, no old backups need to be cleaned up',
    saveFailed: 'Save failed: ',
    operationFailed: 'Operation failed: ',
    settingsSaved: 'Settings saved: ',
    cleanupFailed: 'Cleanup failed: ',
    test: 'Test',
    testWebhook: 'Test',
    testing: 'Testing...',
    sending: 'Sending...',
    inputValidWebhook: 'Please enter a valid Webhook URL first',
    errInvalidWebhook: 'Please enter a valid notification target (full URL or key)',
    errWebhookFailed: 'Request failed: {status} {text}',
    errWebhookNetwork: 'Network error: {msg}',
    webhookTestSuccess: '✅ Test message sent. If you received it, your configuration is correct.',
    webhookTestFailed: '❌ Test message failed: ',
    webhookTestMessage: '✅ This is a test message from GitHub Backup Worker.',
    orgTokenTitle: 'GitHub Token Bindings (Optional):',
    orgTokenHint: 'No token is required for public repositories. To back up private repos or Organization Full Backup, configure a real token in your terminal via `npx wrangler secret put <KEY_NAME>`, then map it here(one per line). Format: user-or-org-name = SECRET_KEY_NAME (e.g., ycscg = GITHUB_TOKEN_USER_A).',
    orgTokenPlaceholder: 'org-name = GITHUB_TOKEN_SECRET_NAME',
    orgTokenSaveBtn: 'Save Bindings',
    orgTokenSaveSuccess: 'Org token mappings saved successfully!',
    errOrgBackupRequiresToken: 'Action denied: Backing up an organization requires a GitHub Token. To prevent accidental backups from mistyped organization names, this operation was blocked. Please configure a token and try again.',
    errTokenNoRepoScope: '⚠️ Current token lacks "repo" scope. Private repositories of this organization will not appear in the backup list (public repos are unaffected). To back up private repos, use a token with "repo" scope.',
     
    // Cleanup confirmation dialog
    cleanupConfirmTitle: 'This operation will delete:\n',
    cleanupSuccessItem: '- {count} successful backups beyond retention limit (including R2 files)\n',
    cleanupFailedAllItem: '- {count} historical failed records (all failure logs will be cleared)\n',
    cleanupFailedItem: '- {count} failed records beyond retention limit\n',
    cleanupConfirmEnd: 'Total {count} records will be deleted. This action cannot be undone. Continue?',
    
    // Filter & title
    filterRepo: 'Filter repository:',
    filterOwner: 'Filter owner:',
    allOwners: 'All owners',
    allRepos: 'All repositories(‌Pin failed records‌)',
    pageTitle: 'GitHub Backup Management',
    
    // Table headers
    tableTime: 'Time',
    tableRepo: 'Repository',
    tableBranch: 'Branch',
    tableFileName: 'Filename',
    tableSize: 'Size',
    tableStatus: 'Status',
    tableError: 'Message',
    tableAction: 'Actions',
    noRecords: 'No backup records',
    loadLogsFailed: 'Failed to load logs',
    loadSettingsFailed: 'Failed to load settings',
    
    // Delete confirmation
    confirmDelete: 'Are you sure you want to delete record "{name}"? This action cannot be undone!',
    deleteSuccess: 'Deleted successfully',
    deleteFailed: 'Delete failed: ',
    unknownError: 'Unknown error',
    
    // Backend error messages (cleaned up)
    errUnauthorized: 'Unauthorized access',
    errKvNotBound: 'KV binding not configured',
    errKvNotBoundCleanup: 'KV binding not configured, cannot query cleanup progress',
    errRepoFormat: 'Invalid repository format, please use owner/repo',
    errRepoNotFound: 'Repository "{repo}" not found, please check spelling',
    errGithubApi: 'GitHub API error: {status}',
    errNoGithubToken: 'GITHUB_TOKEN is not configured; a token is required to access private repositories',
    errTokenInvalidOrExpired: 'GITHUB_TOKEN is invalid or expired, please check and reconfigure it',
    errBranchNotFound: 'Branch "{branch}" of repository "{repo}" does not exist, please check the branch name spelling',
    errGithubRateLimit: 'GitHub API rate limit exceeded, please retry later (or configure a valid token to raise the limit)',
    errGithubBlocked: 'Repository "{repo}" is blocked by GitHub (DMCA/policy), cannot access',
    errInputOrgName: 'Please enter organization name',
    errOrgNotFound: 'Organization "{org}" not found, please check spelling',
    errManualBackupFailed: 'Manual backup failed',
    errBackupPaused: 'Backup failed due to insufficient R2 space',
    errCleanupCountFailed: 'Failed to count backups to clean up',
    errSubmitCleanupFailed: 'Failed to submit cleanup task',
    errValidRetain: 'Successful backup retention must be a positive integer ≥1',
    errValidFailedRetain: 'Failed record retention must be an integer ≥0',
    errBatchCleanupFailed: 'Batch backup cleanup failed',
    errCleanupFailedMsg: 'Cleanup failed: {msg}, successfully deleted {count} records',
    errCleanupComplete: 'Cleanup complete: successfully deleted {total} records',
    errCleanupDetails: '({details})',
    errCleanupFailedItems: ', {count} items failed to delete',
    errMissingPassword: 'Missing password',
    errPasswordWrong: 'Incorrect password',
    errSettingsSaved: 'Settings saved',
    errMissingFileParam: 'Missing file parameter',
    errInvalidFileName: 'Invalid filename',
    errBackupNotFound: 'Backup record not found',
    errBackupFileMissing: 'Backup file not found, it may have been deleted',
    errDownloadFailed: 'Download failed: {msg}',
    errRecordNotFound: 'Record not found',
    errDeleteSuccess: 'Deleted successfully',
    errBackupSuccessMsg: 'Backup successful',
    errBackupSpaceFull: 'Backup failed due to insufficient R2 space',
    errRepoNotFoundMsg: 'Repository "{repo}" not found, please check spelling',
    errNoGithubTokenMsg: 'GITHUB_TOKEN is not configured; a token is required to access private repositories',
    errTokenInvalidOrExpiredMsg: 'GITHUB_TOKEN is invalid or expired, please check and reconfigure it',
    errTokenNoRepoScopeMsg: 'Current token lacks "repo" scope, cannot access private repositories',
    errBranchNotFoundMsg: 'Branch "{branch}" of repository "{repo}" does not exist, please check the branch name spelling',
    errGithubRateLimitMsg: 'GitHub API rate limit exceeded, please retry later',
    errGithubBlockedMsg: 'Repository "{repo}" is blocked by GitHub (DMCA/policy), cannot access',
    errOrgNotFoundMsg: 'Organization "{org}" not found, please check spelling',
    checking: 'Checking...',
    errMissingSecretKey: 'Missing secret key name',
    errSecretNotFound: 'Secret not found in environment',
    errSecretNotFoundSaveFailed: 'Save failed: Secret "{secretKey}" does not exist in Cloudflare. Please configure it first by running npx wrangler secret put {secretKey} in terminal.',
    errInvalidOrgMapFormat: 'Format error: Missing "=" on line {line}.\nContent: {content}\nCorrect format: org-name = SECRET_KEY',
    errEmptyOrgOrKey: 'Format error: Empty org-name or key-name on line {line}.\nContent: {content}',
    errInvalidSecretKeyName: 'Format error: Invalid Secret key "{secretKey}" on line {line}. Only uppercase letters, numbers, and underscores are allowed.',
    confirmRemoveBindings: 'Saving will remove the following bindings:\n{list}\n\nContinue saving?',
    confirmClearAllBindings: 'The list is empty, so ALL bindings will be removed:\n{list}\n\nThis cannot be undone. Continue?',
    deleteBtn: 'Delete',
    errRepoAccessDenied: 'Repository "{repo}" access denied (likely a private repo with insufficient token permissions)',
            
    // Audit & Internal
    auditComplete: 'Audit complete: found {missing} ghost records. Recovered {recovered} repos, cleaned {deleted} invalid records.',
    auditError: 'Audit error: {msg}',
    errBackupWithStats: '{msg}, {success} succeeded, {failed} failed',
    errOrgFetchFailed: 'Failed to fetch org repos: {status} {text}',
    errTaskTerminated: 'Backup paused by circuit breaker, task terminated',
    errTaskAborted: 'Backup aborted mid-way due to insufficient R2 storage space',
    errFatal: 'Fatal system error',
    errRepeatedBackup: 'The latest backup for this repository already exists.\n\nDo you want to force a new backup?',
    wormProtected: 'WORM Protection: File is locked, {days} days remaining, deletion forbidden.',
    ghostCleaned: '[Audit] Repo {repo} has a newer safe backup, cleaning ghost record',
  }
};

// 当前语言
let currentLang = 'zh';

// 尝试从浏览器localStorage读取语言（仅在浏览器环境下）
if (typeof localStorage !== 'undefined') {
  const saved = localStorage.getItem('backup_manager_lang');
  if (saved && dict[saved]) {
    currentLang = saved;
  }
}

/**
 * 获取翻译文本
 * @param {string} key 文本键名
 * @param {object} params 替换参数，如 {repo: 'a/b', count: 5}
 * @returns {string} 翻译后的文本
 */
function t(key, params = {}) {
  let text = (dict[currentLang] && dict[currentLang][key]) || dict.zh[key] || key;
  // 替换占位符
  Object.keys(params).forEach(k => {
    text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), params[k]);
  });
  return text;
}

/**
 * 切换语言
 * @param {string} lang 目标语言代码，如 'zh' / 'en'
 */
function setLang(lang) {
  if (!dict[lang]) return;
  currentLang = lang;
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('backup_manager_lang', lang);
  }
  // 如果是浏览器环境，触发页面重渲染（如果页面定义了applyLang函数）
  if (typeof window !== 'undefined' && typeof window.applyLang === 'function') {
    window.applyLang();
  }
}

/**
 * 获取当前语言代码
 * @returns {string}
 */
function getLang() {
  return currentLang;
}

/**
 * 获取所有支持的语言列表
 * @returns {object} {code: name}
 */
function getSupportedLangs() {
  return {
    zh: '中文',
    en: 'EN'
  };
}

// 导出给Worker使用（后端错误码转义用）
export { dict, t, setLang, getLang, getSupportedLangs };
