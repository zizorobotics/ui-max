#!/usr/bin/env node
// shell-guard: a PreToolUse hook for the Bash and PowerShell tools.
//
// Shell commands may touch paths inside this project only. Anything that names a path outside it, a home or
// system folder, an unresolvable variable in a delete/move/redirect, a system-level command, or the guard's
// own files is refused. A refusal is reported to the user (systemMessage + .claude/shell-guard.log) and the
// model is told to wait for approval or work on something else. File tools (Read/Edit/Write) are not affected.
//
// Approval: the user adds a line to .claude/shell-guard-allow.txt
//   once: <the exact command>          allowed one time, then the line is removed
//   path: <absolute path prefix>       a standing allowance for that location
// Bots cannot write that file: the guard refuses shell writes to .claude/ and tools/hooks/, and the project's
// permission deny rules keep the file tools off them.
//
// Wired in .claude/settings.json; tested by tests/unit/shell-guard.test.mjs. No dependencies.

import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const ROOT = process.env.CLAUDE_PROJECT_DIR ? resolve(process.env.CLAUDE_PROJECT_DIR) : SCRIPT_ROOT;
// the app's own scratch area for this machine (where Claude is told to put temporary files)
const SCRATCH = process.env.LOCALAPPDATA ? resolve(process.env.LOCALAPPDATA, 'Temp', 'claude') : null;
const ALLOW_FILE = resolve(ROOT, '.claude', 'shell-guard-allow.txt');
const LOG_FILE = resolve(ROOT, '.claude', 'shell-guard.log');

const norm = (p) => win32.resolve(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

// commands that act on the system rather than on files; never needed in this project's workflow
const SYSTEM = [
  [/\b(sudo|doas|runas)\b/i, 'elevated or impersonated execution'],
  [/\b(reg|regedit|regini)(\.exe)?\s/i, 'the registry'],
  [/\b(HKLM|HKCU|HKCR|HKU|HKCC):/i, 'the registry'], [/Registry::/i, 'the registry'],
  [/\b(sc|schtasks|bcdedit|diskpart|wmic|shutdown|powercfg|netsh|icacls|takeown|cipher|vssadmin|wevtutil|rundll32|certutil|msiexec|setx|mklink)(\.exe|\.com)?\b/i, 'a system administration command'],
  [/\bnet\s+(user|localgroup|share|start|stop|use|accounts)\b/i, 'a system administration command'],
  [/\bformat(\.com)?\s+[a-z]:/i, 'formatting a drive'],
  [/\b(taskkill|pkill|killall)\b|(^|[;&|\s])kill\s/i, 'killing processes (the project tools close what they start)'],
  [/\b(Stop-Process|Stop-Computer|Restart-Computer|Stop-Service|Start-Service|Set-Service|New-Service|Remove-Service|Set-ExecutionPolicy|Set-ItemProperty|New-ItemProperty|Remove-ItemProperty|Invoke-Expression|Add-MpPreference|Set-MpPreference|Enable-PSRemoting|New-LocalUser|Add-LocalGroupMember|Set-NetFirewallRule|New-NetFirewallRule|Clear-Disk|Format-Volume|Remove-Partition|Set-Acl|Disable-[A-Za-z]+)\b/i, 'a system administration cmdlet'],
  [/(^|[;&|\s(])iex\s/i, 'Invoke-Expression'],
  [/\[Environment\]::SetEnvironmentVariable/i, 'persistent environment changes'],
  [/\|\s*(sh|bash|zsh|dash|powershell|pwsh|cmd|iex|Invoke-Expression)(\.exe)?\b/i, 'piping into a shell'],
  [/\b(npm|pnpm|yarn)\s+(i|install|add|link)\b[^\n;|&]*\s(-g|--global)\b/i, 'a global package install'],
  [/\bnpm\s+config\s+set\b/i, 'npm configuration'],
  [/\b(pip|pip3)\s+(install|uninstall)\b|\bpython3?\s+-m\s+pip\s+(install|uninstall)\b/i, 'a Python package install (ask first)'],
  [/\b(winget|choco|scoop|brew|apt|apt-get|dnf|yum)\s+(install|uninstall|remove|upgrade|update)\b/i, 'a software install'],
  [/\bgit\s+config\s+--(global|system)\b/i, 'global git configuration'],
  [/\bdd\s+[^\n;|&]*\b(if|of)=\/dev\//i, 'raw device access'], [/\\\\\.\\PhysicalDrive|\/dev\/(sd|nvme|disk)/i, 'raw device access'],
];

// cd with no target (goes home) or cd - (previous directory, unknown)
const CD_HOME = /(^|[;&|(]\s*)(cd|chdir|Set-Location|sl|pushd|Push-Location)\s*(-\s*)?(\s*$|[;&|)])/im;

// verbs whose targets must be literal, verifiable paths
const TARGET_VERBS = /^(rm|rmdir|rd|del|erase|mv|move|cp|copy|xcopy|robocopy|rsync|dd|truncate|shred|tee|touch|mkdir|md|chmod|chown|attrib|ren|rename|unlink|ln|cd|chdir|pushd|Remove-Item|ri|Move-Item|mi|Copy-Item|cpi|New-Item|ni|Set-Content|Out-File|Add-Content|ac|Rename-Item|rni|Clear-Content|Set-Location|sl|Push-Location)$/i;

const ROOT_VARS = /^(\$\{?CLAUDE_PROJECT_DIR\}?|\$\{?PWD\}?|%CD%)(?=$|[\\/])/i;
const HOME_VAR = /(\$\{?HOME\}?|%USERPROFILE%|%APPDATA%|%LOCALAPPDATA%|%TEMP%|%TMP%|%ProgramFiles%|%ProgramData%|%SystemRoot%|%WINDIR%|%HOMEPATH%|%HOMEDRIVE%|%OneDrive%|\$env:(USERPROFILE|APPDATA|LOCALAPPDATA|TEMP|TMP|ProgramFiles|ProgramData|SystemRoot|windir|HOMEPATH|HOMEDRIVE|OneDrive)|\$\{?(APPDATA|LOCALAPPDATA|TEMP|TMP|TMPDIR|USERPROFILE|XDG_[A-Z_]+|ProgramFiles|SystemRoot|windir)\}?)(?![A-Za-z0-9_])/i;
const ANY_VAR = /\$\{?[A-Za-z_][A-Za-z0-9_]*\}?|%[A-Za-z_][A-Za-z0-9_]*%|\$env:[A-Za-z_]+/;
// the guard's own files and the app's project settings: shell writes to these are refused
const PROTECTED = /(^|[\\/\s"'=])(\.claude[\\/](settings[^\\/\s]*\.json|shell-guard[^\\/\s]*|hooks([\\/]|$))|tools[\\/]hooks([\\/]|$))/i;

// split a command into tokens, keeping quoted strings whole and emitting separators as their own tokens
export function tokenize(cmd) {
  const out = []; let cur = ''; let q = null;
  const flush = () => { if (cur) out.push(cur); cur = ''; };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (q) { if (c === q) q = null; else cur += c; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (/\s/.test(c)) { flush(); continue; }
    if (c === ';' || c === '|' || c === '&' || c === '(' || c === ')') { flush(); out.push(c); continue; }
    cur += c;
  }
  flush();
  return out;
}

const looksLikePath = (s) => /[\\/]/.test(s) || /^~/.test(s) || /^[A-Za-z]:/.test(s) || s === '..' || /(^|[\\/])\.\.($|[\\/])/.test(s) || ANY_VAR.test(s);
const isUrl = (s) => /^[a-z][a-z0-9+.-]*:\/\//i.test(s);

// classify one path-like piece; returns a reason string when it must be refused
export function checkPath(piece, { root = ROOT, base = root, allowed = [] } = {}) {
  let p = piece.replace(/[;,)]+$/, '');
  if (!p || isUrl(p) || /^\/dev\/(null|stdout|stderr|tty)$/i.test(p) || /^nul$/i.test(p)) return null;
  if (/^~/.test(p)) return `"${piece}" points at a home folder`;
  if (HOME_VAR.test(p)) return `"${piece}" points at a home or system folder`;
  p = p.replace(ROOT_VARS, root);
  if (ANY_VAR.test(p)) return `"${piece}" has a variable in a path, so it cannot be verified; use a literal path inside the project`;
  if (/^(\\\\|\/\/)/.test(p)) return `"${piece}" is a network path`;
  let abs;
  const gitBash = p.match(/^\/([A-Za-z])(\/|$)(.*)$/);
  if (gitBash) abs = `${gitBash[1]}:/${gitBash[3]}`;
  else if (/^\//.test(p)) return `"${piece}" is outside the project (an absolute path)`;
  else if (/^[A-Za-z]:$/.test(p)) abs = p + '/';                 // a bare drive is its root, not the current folder on it
  else if (/^[A-Za-z]:/.test(p)) abs = p;
  else abs = win32.resolve(base, p);
  const n = norm(abs), roots = [root, ...allowed].map(norm);
  if (roots.some((r) => n === r || n.startsWith(r + '/'))) return null;
  return `"${piece}" resolves to ${abs.replace(/\\/g, '/')}, which is outside the project`;
}

// the whole command; returns { ok: true } or { ok: false, reason }
export function check(command, { root = ROOT, cwd = null, allowed = SCRATCH ? [SCRATCH] : [], allowedPaths = [] } = {}) {
  if (typeof command !== 'string' || !command.trim()) return { ok: true };
  for (const [re, what] of SYSTEM) if (re.test(command)) return { ok: false, reason: `the command uses ${what}` };
  if (CD_HOME.test(command)) return { ok: false, reason: 'cd without a target (or cd -) leaves the project' };
  const base = cwd && !checkPath(cwd, { root, allowed }) ? cwd : root;
  const allAllowed = [...allowed, ...allowedPaths];
  const toks = tokenize(command);
  let verbScope = false;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t === ';' || t === '|' || t === '&' || t === '(' || t === ')') { verbScope = false; continue; }
    if (TARGET_VERBS.test(t)) { verbScope = true; continue; }
    const pieces = t.split(/>>|>|<|=|,/).filter(Boolean);   // glued redirections, name=value, a,b lists
    const redirected = /^(\d*>>?|<|&>)/.test(t) || /^\d*>>?$/.test(toks[i - 1] ?? '') || /^(>>?|<)/.test(toks[i - 1] ?? '');
    for (const piece of pieces) {
      if (piece.startsWith('-') && !looksLikePath(piece.slice(1))) continue;   // a flag
      if (HOME_VAR.test(piece) || /^~/.test(piece)) return { ok: false, reason: `"${piece}" points at a home or system folder` };
      const target = verbScope || redirected;
      if (target && PROTECTED.test(piece)) return { ok: false, reason: `"${piece}" is one of the guard's own files; only the user changes those` };
      if (target && ANY_VAR.test(piece) && !ROOT_VARS.test(piece)) return { ok: false, reason: `"${piece}" is a variable used as a file target, which cannot be verified; use a literal path inside the project` };
      if (!looksLikePath(piece)) continue;
      if (!target && !/[\\/~]/.test(piece) && !/^[A-Za-z]:/.test(piece) && piece !== '..') continue;   // a bare $VAR in echo etc. is fine
      const why = checkPath(piece, { root, base, allowed: allAllowed });
      if (why) return { ok: false, reason: why };
    }
  }
  // editing tools (sed -i, python scripts) aimed at protected files
  if (/\b(sed\s+-i|tee|cp|mv|move|copy)\b/i.test(command) && PROTECTED.test(command)) return { ok: false, reason: 'the command rewrites one of the guard\'s own files; only the user changes those' };
  return { ok: true };
}

// approvals the user wrote into .claude/shell-guard-allow.txt
function readApprovals() {
  if (!existsSync(ALLOW_FILE)) return { once: [], paths: [], lines: [] };
  const lines = readFileSync(ALLOW_FILE, 'utf8').split(/\r?\n/);
  const once = [], paths = [];
  for (const l of lines) { const m = l.match(/^\s*(once|path)\s*:\s*(.+?)\s*$/); if (m) (m[1] === 'once' ? once : paths).push(m[2]); }
  return { once, paths, lines };
}

const isMain = process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  let input = {};
  try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { /* no input: nothing to judge */ }
  const command = (input?.tool_input?.command ?? '').trim();
  const approvals = readApprovals();
  let result;
  if (approvals.once.includes(command)) {
    // consume the one-time approval
    const kept = approvals.lines.filter((l) => !(l.match(/^\s*once\s*:\s*(.+?)\s*$/)?.[1] === command));
    try { writeFileSync(ALLOW_FILE, kept.join('\n')); } catch { /* best effort */ }
    result = { ok: true };
    try { appendFileSync(LOG_FILE, `${new Date().toISOString()}\tAPPROVED-ONCE\t${command.slice(0, 300).replace(/\s+/g, ' ')}\n`); } catch { /* best effort */ }
  } else {
    result = check(command, { cwd: input?.cwd ?? null, allowedPaths: approvals.paths });
  }
  if (!result.ok) {
    const short = command.slice(0, 160).replace(/\s+/g, ' ');
    const reason = `shell-guard refused this command: ${result.reason}. Shell commands may only touch paths inside ${ROOT.replace(/\\/g, '/')} (plus the app's scratch folder). This refusal has been reported to the user. Do not retry it, rephrase it or work around it. Either ask the user for approval and wait, or continue with other work. For files elsewhere, the Read, Edit and Write tools remain available. If the user approves, they add "once: <the exact command>" to .claude/shell-guard-allow.txt and you run it again.`;
    try { mkdirSync(dirname(LOG_FILE), { recursive: true }); appendFileSync(LOG_FILE, `${new Date().toISOString()}\tREFUSED\t${input.tool_name ?? '?'}\t${result.reason}\t${command.slice(0, 300).replace(/\s+/g, ' ')}\n`); } catch { /* best effort */ }
    process.stdout.write(JSON.stringify({
      systemMessage: `shell-guard refused a ${input.tool_name ?? 'shell'} command (${result.reason}): ${short}`,
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
    }));
  }
  process.exit(0);
}
