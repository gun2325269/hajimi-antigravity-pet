import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatToolLabel } from './tool-label-mapper.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..');
const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';
const EXE_PATH = path.join(PLUGIN_ROOT, 'app', 'AntigravityPet.exe');
const MAC_APP_BUNDLE = path.join(PLUGIN_ROOT, 'app', 'AntigravityPet.app');
const MAC_BIN_PATH = path.join(MAC_APP_BUNDLE, 'Contents', 'MacOS', 'AntigravityPet');
const MAC_BUILD_SH = path.join(PLUGIN_ROOT, 'build.sh');
const PORT = 47821;
const TASK_NAME = 'AntigravityPetLauncher';

function readStdin(timeoutMs = 200) {
  return new Promise((resolve) => {
    let data = '';
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { process.stdin.pause(); } catch {}
      resolve(data);
    };
    const timer = setTimeout(finish, timeoutMs);
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      data += chunk;
    });
    process.stdin.on('end', finish);
    process.stdin.on('error', finish);
  });
}

function readHttpToken() {
  try {
    const bridgePath = path.join(os.homedir(), '.antigravity-pet', 'http-bridge.json');
    if (!fs.existsSync(bridgePath)) return '';
    const data = JSON.parse(fs.readFileSync(bridgePath, 'utf8').replace(/^\uFEFF/, ''));
    return typeof data?.token === 'string' ? data.token : '';
  } catch {
    return '';
  }
}

function postJson(urlPath, payload, timeoutMs = 250, extraHeaders = null) {
  return new Promise((resolve) => {
    const body = JSON.stringify(payload);
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: PORT,
        path: urlPath,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Length': Buffer.byteLength(body),
          ...(extraHeaders || {})
        },
        timeout: timeoutMs
      },
      (res) => {
        let resp = '';
        res.setEncoding('utf8');
        res.on('data', (c) => { resp += c; });
        res.on('end', () => {
          try {
            resolve(resp ? JSON.parse(resp) : true);
          } catch {
            resolve(true);
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
    req.write(body);
    req.end();
  });
}

function checkHealth(timeoutMs = 200) {
  return new Promise((resolve) => {
    const req = http.get(
      { hostname: '127.0.0.1', port: PORT, path: '/health', timeout: timeoutMs },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
  });
}

function getConfigPath() {
  if (IS_MAC) {
    return path.join(os.homedir(), 'Library', 'Application Support', 'AntigravityPet', 'config.json');
  }
  if (IS_WIN) {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(localAppData, 'AntigravityPet', 'config.json');
  }
  return path.join(os.homedir(), '.config', 'AntigravityPet', 'config.json');
}

function isPetEnabledInConfig() {
  try {
    const cfgPath = getConfigPath();
    if (!fs.existsSync(cfgPath)) return true;
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, ''));
    return cfg.Enabled !== false && cfg.AutoStartOnBoot !== false;
  } catch {
    return true;
  }
}

function isBubbleApprovalEnabledInConfig() {
  try {
    const cfgPath = getConfigPath();
    if (!fs.existsSync(cfgPath)) return false;
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, ''));
    return cfg.BubbleApproval === true;
  } catch {
    return false;
  }
}

function launchPetInRealDesktop() {
  return new Promise((resolve) => {
    if (IS_MAC) {
      if (fs.existsSync(MAC_BIN_PATH)) {
        execFile('open', ['-g', '-a', MAC_APP_BUNDLE], { timeout: 1200 }, (err) => {
          if (err) {
            try {
              const child = spawn(MAC_BIN_PATH, [], { detached: true, stdio: 'ignore' });
              child.on('error', () => {});
              child.unref();
            } catch {}
          }
          resolve();
        });
      } else if (fs.existsSync(MAC_BUILD_SH)) {
        execFile('bash', [MAC_BUILD_SH, '--launch'], { timeout: 25000 }, () => resolve());
      } else {
        resolve();
      }
      return;
    }

    execFile('schtasks', ['/Run', '/TN', TASK_NAME], { timeout: 600, windowsHide: true }, (err) => {
      if (err) {
        try {
          if (fs.existsSync(EXE_PATH)) {
            const child = spawn(EXE_PATH, [], {
              detached: true,
              stdio: 'ignore',
              windowsHide: false
            });
            child.on('error', () => {});
            child.unref();
          }
        } catch {
          // ignore
        }
      }
      resolve();
    });
  });
}

function extractTitle(payload) {
  const raw = String(payload.lastUserInput || payload.taskTitle || payload.title || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  return raw.length > 24 ? `${raw.slice(0, 24)}…` : raw;
}

function getInputHash(payload) {
  const raw = String(payload?.lastUserInput || '').trim();
  if (!raw) return '';
  return crypto.createHash('md5').update(raw).digest('hex').slice(0, 8);
}

function detectBackground(payload) {
  if (!payload || typeof payload !== 'object') return false;
  if (payload.isBackground === true || payload.background === true || payload.isDaemon === true || payload.async === true) return true;
  const mode = String(payload.mode || payload.runMode || '').toLowerCase();
  if (mode === 'background' || mode === 'daemon' || mode === 'async') return true;
  const src = String(payload.hookSource || payload.source || payload.trigger || '').toLowerCase();
  return /background|daemon|cron|subagent|schedule|timer|automation|workflow|async|swarm|\bbg\b/.test(src);
}

function extractToolOutputText(payload) {
  const raw = payload?.toolResponse ?? payload?.toolResult ?? payload?.response ?? payload?.result ?? payload?.output ?? payload?.stdout ?? payload?.content ?? '';
  if (!raw) return '';
  if (typeof raw === 'string') return raw;
  try { return JSON.stringify(raw); } catch { return ''; }
}

function shortBgId(prefix, raw) {
  const clean = String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(-24);
  return clean ? `${prefix}:${clean}` : prefix;
}

function detectBackgroundToolAction(payload, conversationId, title) {
  const toolCall = payload?.toolCall || { name: payload?.toolName || '', args: payload?.toolArgs || {} };
  const rawName = String(toolCall.name || payload?.toolName || '').trim();
  const baseName = rawName.split(':').pop().split('.').pop();
  const lowName = baseName.toLowerCase();
  const args = (toolCall.args && typeof toolCall.args === 'object') ? toolCall.args : {};
  const outText = extractToolOutputText(payload);

  // 1. 终止/清理后台任务
  if (lowName === 'manage_task') {
    const act = String(args.Action || args.action || '').toLowerCase();
    if (act === 'kill') {
      const tid = String(args.TaskId || args.taskId || '').trim();
      return { action: 'done', bgId: tid ? shortBgId(`${conversationId}:bg:cmd`, tid) : '', clearByParent: !tid, bgLabel: '后台命令' };
    }
    return null;
  }
  if (lowName === 'manage_subagents') {
    const act = String(args.Action || args.action || '').toLowerCase();
    if (act === 'kill_all') {
      return { action: 'done', bgId: '', clearByParent: true, bgLabel: '后台子代理' };
    }
    if (act === 'kill') {
      const ids = Array.isArray(args.ConversationIds) ? args.ConversationIds : [];
      return { action: 'done', bgIds: ids.map(String), clearByParent: ids.length === 0, bgLabel: '后台子代理' };
    }
    return null;
  }
  if (lowName === 'swarm') {
    const act = String(args.action || args.Action || '').toLowerCase();
    if (act === 'kill') {
      return { action: 'done', bgId: '', clearByParent: true, bgLabel: 'Swarm 协作' };
    }
    if (act === 'add') {
      const member = String(args.name || 'worker').trim();
      return {
        action: 'start',
        bgId: `${conversationId}:bg:swarm:${member}`,
        msgZh: `Swarm: ${member}`,
        msgEn: `Swarm: ${member}`,
        title: title || `Swarm ${member}`
      };
    }
    return null;
  }

  // 2. 后台跑代码（仅在明确 Daemon/异步参数，或 PostToolUse 确认已转入后台任务时触发）
  if (lowName === 'run_command' || lowName === 'execute_command' || lowName === 'shell' || lowName === 'bash' || lowName === 'terminal' || lowName === 'powershell') {
    const isDaemon = args.IsDaemon === true || args.isDaemon === true || args.background === true || args.isBackground === true || args.async === true || args.detached === true;
    const waitMs = Number(args.WaitMsBeforeAsync ?? args.waitMsBeforeAsync);
    const isQuickAsync = Number.isFinite(waitMs) && waitMs > 0 && waitMs <= 2000;
    const cmdText = String(args.CommandLine || args.command || '');
    const taskIdMatch = outText.match(/task id[:\s]+([a-zA-Z0-9_/-]+)/i) || outText.match(/\b(task-\d+)\b/i);
    const outIsBg = /running as a background task|running in the background/i.test(outText);
    if (isDaemon || isQuickAsync || outIsBg || taskIdMatch) {
      const summary = String(args.toolSummary || cmdText || '').replace(/\s+/g, ' ').trim();
      const shortSum = summary.length > 18 ? `${summary.slice(0, 18)}…` : summary;
      const bgId = taskIdMatch
        ? shortBgId(`${conversationId}:bg:cmd`, taskIdMatch[1])
        : `${conversationId}:bg:cmd:${isDaemon ? 'daemon' : 'async'}`;
      return {
        action: 'start',
        bgId,
        isPersistentDaemon: isDaemon,
        bgTtlSec: 0,
        msgZh: shortSum ? `后台: ${shortSum}` : '后台运行代码',
        msgEn: shortSum ? `Bg: ${shortSum}` : 'Bg command',
        title: shortSum || title || '后台命令'
      };
    }
    return null;
  }

  // 3. Agent 自行定时（Cron / Timer / Schedule / Automation）
  if (lowName === 'schedule' || lowName === 'cron' || lowName === 'timer' || lowName === 'set_timer' || lowName === 'automation') {
    const cronExpr = String(args.CronExpression || args.cron || '').trim();
    const durSec = Number(args.DurationSeconds || args.duration || 0);
    const promptHint = String(args.Prompt || args.prompt || '').replace(/\s+/g, ' ').trim();
    const shortHint = promptHint.length > 16 ? `${promptHint.slice(0, 16)}…` : promptHint;
    const isCron = Boolean(cronExpr) || args.IsDaemon === true;
    const bgId = `${conversationId}:bg:sched:${isCron ? 'cron' : 'timer'}`;
    return {
      action: 'start',
      bgId,
      isPersistentDaemon: isCron,
      bgTtlSec: (!isCron && durSec > 0) ? (durSec + 10) : 0,
      msgZh: isCron ? `定时任务 ${cronExpr || ''}`.trim() : `定时等待 ${durSec > 0 ? durSec + 's' : ''}`.trim(),
      msgEn: isCron ? `Cron ${cronExpr || ''}`.trim() : `Timer ${durSec > 0 ? durSec + 's' : ''}`.trim(),
      title: shortHint || title || (isCron ? '定时任务' : '定时等待')
    };
  }

  // 4. 后台子代理、工作流、研究与发消息保持
  if (lowName === 'invoke_subagent' || lowName === 'run_workflow' || lowName === 'spawn_agent' || lowName === 'create_subagent' || lowName === 'deep_research') {
    const cidMatch = outText.match(/"conversationId"\s*:\s*"([^"]+)"/i) || outText.match(/conversationId[:\s]+([a-zA-Z0-9-]+)/i);
    const roleOrDesc = String(args.Role || args.Description || args.TypeName || '').replace(/\s+/g, ' ').trim();
    const shortRole = roleOrDesc.length > 18 ? `${roleOrDesc.slice(0, 18)}…` : roleOrDesc;
    const isWf = lowName === 'run_workflow';
    const bgId = cidMatch ? cidMatch[1] : `${conversationId}:bg:${isWf ? 'wf' : 'sub'}`;
    return {
      action: 'start',
      bgId,
      isPersistentDaemon: false,
      bgTtlSec: 0,
      msgZh: shortRole ? `后台: ${shortRole}` : (isWf ? '后台工作流' : '后台子代理'),
      msgEn: shortRole ? `Bg: ${shortRole}` : (isWf ? 'Bg workflow' : 'Bg subagent'),
      title: shortRole || title || (isWf ? '工作流' : '子代理')
    };
  }
  if (lowName === 'send_message' && args.Recipient) {
    return {
      action: 'start',
      bgId: String(args.Recipient),
      isPersistentDaemon: false,
      bgTtlSec: 0,
      msgZh: '后台子代理协作中',
      msgEn: 'Bg subagent active',
      title: title || '子代理协作'
    };
  }

  // 5. 通用异步 / 后台工具兜底（任何包含后台参数或后台任务输出的工具）
  const hasAnyBgArg = args.IsDaemon === true || args.isDaemon === true || args.background === true || args.isBackground === true || args.async === true;
  const anyTaskMatch = outText.match(/task id[:\s]+([a-zA-Z0-9_/-]+)/i) || outText.match(/"conversationId"\s*:\s*"([^"]+)"/i);
  const hasAnyBgOut = /running as a background task|running in the background|Created the following subagent/i.test(outText);
  if (hasAnyBgArg || hasAnyBgOut || anyTaskMatch) {
    const bgId = anyTaskMatch ? shortBgId(`${conversationId}:bg:ext`, anyTaskMatch[1]) : `${conversationId}:bg:${lowName || 'async'}`;
    return {
      action: 'start',
      bgId,
      isPersistentDaemon: args.IsDaemon === true || args.isDaemon === true,
      bgTtlSec: 0,
      msgZh: `后台: ${baseName || '任务'}`,
      msgEn: `Bg: ${baseName || 'task'}`,
      title: title || baseName || '后台任务'
    };
  }

  return null;
}

async function main() {
  let payload = {};
  try {
    const raw = await readStdin();
    if (raw && raw.trim()) {
      payload = JSON.parse(raw);
    }
  } catch {
    payload = {};
  }

  const evt = payload.hookEventName || '';
  const conversationId = payload.conversationId || 'default';
  const parentConversationId = payload.parentConversationId || payload.parentId || '';
  const title = extractTitle(payload);
  const inputHash = getInputHash(payload);
  const isBackground = detectBackground(payload);
  const activeState = isBackground ? 'background_running' : 'running';

  if (evt === 'SessionStart') {
    const alive = await checkHealth();
    if (!alive) {
      if (isPetEnabledInConfig()) {
        await launchPetInRealDesktop();
      }
    } else if (!isBackground) {
      await postJson('/state', { conversationId, state: 'idle', message: '', title });
    }
  } else if (evt === 'PreInvocation') {
    let alive = await checkHealth();
    if (!alive && isPetEnabledInConfig()) {
      await launchPetInRealDesktop();
      await new Promise((r) => setTimeout(r, 350));
      alive = await checkHealth();
    }
    if (alive) {
      const isSystemWakeup = !inputHash;
      await postJson('/state', {
        conversationId,
        parentConversationId,
        isBackground,
        isSystemWakeup,
        inputHash,
        state: activeState,
        message: '正在思考',
        messageEn: 'Thinking',
        toolPhase: 'thinking',
        title
      });
    }
  } else if (evt === 'PostToolUse') {
    if (payload.error) {
      if (isBackground) {
        await postJson('/state', {
          conversationId,
          parentConversationId,
          isBackground: true,
          state: 'idle',
          backgroundDone: true,
          backgroundSuccess: false,
          message: '工具出错',
          messageEn: 'Tool error',
          toolPhase: 'error',
          title,
          isToolCall: true
        });
      } else {
        await postJson('/state', {
          conversationId,
          state: 'blocked',
          message: '工具出错 · 点击查看',
          messageEn: 'Blocked · Click to view',
          toolPhase: 'error',
          title,
          isToolCall: true
        });
      }
    } else {
      await postJson('/state', {
        conversationId,
        parentConversationId,
        isBackground,
        state: activeState,
        message: '',
        messageEn: '',
        toolPhase: 'end',
        title
      });

      const bgTool = detectBackgroundToolAction(payload, conversationId, title);
      if (bgTool && bgTool.action === 'start') {
        await postJson('/state', {
          conversationId: bgTool.bgId,
          parentConversationId: conversationId,
          isBackground: true,
          isPersistentDaemon: Boolean(bgTool.isPersistentDaemon),
          bgTtlSec: Number(bgTool.bgTtlSec || 0),
          inputHash,
          state: 'background_running',
          message: bgTool.msgZh,
          messageEn: bgTool.msgEn,
          toolPhase: 'thinking',
          title: bgTool.title
        });
      } else if (bgTool && bgTool.action === 'done') {
        const targets = Array.isArray(bgTool.bgIds) && bgTool.bgIds.length > 0
          ? bgTool.bgIds
          : [bgTool.bgId || 'bg_clear_parent'];
        for (const tid of targets) {
          await postJson('/state', {
            conversationId: tid,
            parentConversationId: conversationId,
            clearByParent: Boolean(bgTool.clearByParent),
            isBackground: true,
            state: 'idle',
            backgroundDone: true,
            backgroundSuccess: true,
            message: `${bgTool.bgLabel || '后台任务'}已结束`,
            messageEn: 'Bg task ended',
            title: bgTool.bgLabel || title
          });
        }
      }
    }
  } else if (evt === 'PostInvocation') {
    await postJson('/state', {
      conversationId,
      parentConversationId,
      isBackground,
      state: activeState,
      message: '整理回复中',
      messageEn: 'Processing results',
      toolPhase: 'finishing',
      title
    });
  } else if (evt === 'PreToolUse') {
    const toolCall = payload.toolCall || { name: payload.toolName || 'tool', args: {} };
    const toolName = toolCall.name || payload.toolName || 'tool';
    const isRunCommand = toolName === 'run_command';
    const cmdLine = String((toolCall.args && (toolCall.args.CommandLine || toolCall.args.command)) || '');
    const isHighRisk = isRunCommand && /(\brm\s+-rf?\b|\bRemove-Item\b|\bdel\s+\/|\bformat\s+|\bgit\s+push\b|\bgit\s+reset\s+--hard\b|\bshutdown\b|\breg\s+delete\b)/i.test(cmdLine);

    let approvalDecision = null;
    if (isHighRisk && isBubbleApprovalEnabledInConfig()) {
      const alive = await checkHealth(150);
      if (alive) {
        const token = readHttpToken();
        const headers = token ? { 'X-Pet-Token': token } : null;
        const res = await postJson('/approval', {
          conversationId,
          toolName,
          summary: cmdLine.slice(0, 120),
          ...(token ? { token } : {})
        }, 42000, headers);
        if (res && typeof res === 'object' && (res.decision === 'allow' || res.decision === 'deny' || res.decision === 'ask')) {
          if (res.decision === 'deny') {
            process.stdout.write(JSON.stringify({ decision: 'deny', reason: '用户在桌面宠物气泡上拒绝了此操作' }));
            return;
          }
          approvalDecision = res.decision;
        }
      }
    }

    const label = formatToolLabel(toolCall);
    await postJson('/state', {
      conversationId,
      parentConversationId,
      isBackground,
      state: activeState,
      message: label.zh,
      messageEn: label.en,
      toolPhase: 'start',
      title,
      isToolCall: true
    });

    if (approvalDecision) {
      process.stdout.write(JSON.stringify({ decision: approvalDecision }));
    } else if (isRunCommand) {
      process.stdout.write(JSON.stringify({ decision: 'ask' }));
    } else {
      process.stdout.write(JSON.stringify({ decision: 'allow' }));
    }
    return;
  } else if (evt === 'Stop') {
    const reason = payload.terminationReason || '';
    const isErr = reason === 'ERROR' || Boolean(payload.error);
    if (isBackground) {
      await postJson('/state', {
        conversationId,
        parentConversationId,
        isBackground: true,
        state: 'idle',
        backgroundDone: true,
        backgroundSuccess: !isErr,
        message: isErr ? '后台任务出错' : '后台任务已完成',
        messageEn: isErr ? 'Bg task failed' : 'Bg task done',
        title
      });
    } else if (isErr) {
      await postJson('/state', { conversationId, state: 'blocked', message: '任务出错 · 点击查看', messageEn: 'Task error · Click to view', title });
    } else if (reason === 'USER_CANCELED') {
      await postJson('/state', { conversationId, state: 'idle', message: '', title });
    } else {
      await postJson('/state', { conversationId, state: 'ready', message: '任务完成!', messageEn: '✓ Task Ready · Click', title });
    }
  }

  process.stdout.write('{}');
}

main().then(() => {
  process.exit(0);
}).catch(() => {
  process.stdout.write('{}');
  process.exit(0);
});
