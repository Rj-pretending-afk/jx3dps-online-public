/* eslint-disable no-console */
/**
 * 本地启动器：启动 / 停止 / 重启开发服务器，并在网页面板里实时显示状态和日志。
 * 只用 Node 自带模块，不需要额外安装依赖。
 *
 * 用法：双击仓库根目录的「启动器.bat」，或 `node tools/launcher/launcher.js [--no-open] [--no-start]`
 */
const http = require('http')
const path = require('path')
const fs = require('fs')
const { spawn, exec, execSync } = require('child_process')

const 仓库根目录 = path.resolve(__dirname, '..', '..')
const 计算器端口 = parseInt(process.env.PORT, 10) || 8000
const 面板起始端口 = parseInt(process.env.LAUNCHER_PORT, 10) || 8010
const 计算器地址 = `http://localhost:${计算器端口}/dps/lhj`
const 参数 = new Set(process.argv.slice(2))
const 最多日志行数 = 800

const 状态说明 = {
  stopped: '已停止',
  starting: '启动中',
  compiling: '编译中',
  ready: '运行中',
  warning: '运行中（有警告）',
  failed: '编译失败',
  crashed: '已退出（异常）',
  external: '运行中（外部启动）',
}

const 状态 = {
  state: 'stopped',
  pid: null,
  startedAt: null,
  compileStartedAt: null,
  lastCompile: null, // { ok, warnings, at, ms }
  compileCount: 0,
  reachable: false,
  exitCode: null,
  problems: [], // 最近一次编译的错误 / 警告文本
  git: '',
  calculatorUrl: 计算器地址,
}

let 子进程 = null
let 正在停止 = false
let 收集问题 = false
const 日志 = []
const 订阅者 = new Set()

// ---------- 工具 ----------
const 去除颜色 = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\x1bc/g, '')

function 广播(事件, 数据) {
  const 内容 = `event: ${事件}\ndata: ${JSON.stringify(数据)}\n\n`
  for (const res of 订阅者) res.write(内容)
}

function 更新状态(改动) {
  Object.assign(状态, 改动)
  广播('status', 状态)
  打印控制台状态()
}

function 加日志(行, 来源 = 'out') {
  const 条目 = { t: Date.now(), s: 来源, l: 行 }
  日志.push(条目)
  if (日志.length > 最多日志行数) 日志.shift()
  广播('log', 条目)
}

let 上次控制台状态 = ''
function 打印控制台状态() {
  const 文本 = `[${new Date().toLocaleTimeString()}] ${状态说明[状态.state]}${
    状态.lastCompile ? `  上次编译 ${(状态.lastCompile.ms / 1000).toFixed(1)}s` : ''
  }${状态.reachable ? '  页面可访问' : ''}`
  const 键 = `${状态.state}|${状态.reachable}|${状态.compileCount}`
  if (键 !== 上次控制台状态) {
    上次控制台状态 = 键
    console.log(文本)
  }
}

function 读取git信息() {
  try {
    const 分支 = execSync('git rev-parse --abbrev-ref HEAD', { cwd: 仓库根目录 }).toString().trim()
    const 提交 = execSync('git log -1 --format=%h·%s', { cwd: 仓库根目录 }).toString().trim()
    const 改动 = execSync('git status --porcelain', { cwd: 仓库根目录 }).toString().trim()
    return `${分支} @ ${提交}${改动 ? `（${改动.split('\n').length} 个未提交改动）` : ''}`
  } catch {
    return '（无法读取 git 信息）'
  }
}

function 检查页面() {
  return new Promise((resolve) => {
    const req = http.get(
      { host: '127.0.0.1', port: 计算器端口, path: '/', timeout: 1500 },
      (res) => {
        res.resume()
        resolve(res.statusCode < 500)
      },
    )
    req.on('error', () => resolve(false))
    req.on('timeout', () => {
      req.destroy()
      resolve(false)
    })
  })
}

function 打开网址(网址) {
  exec(`start "" "${网址}"`)
}

// ---------- 解析开发服务器输出 ----------
function 处理输出行(原始行, 来源) {
  const 行 = 去除颜色(原始行).replace(/\r$/, '')
  if (!行.trim()) {
    if (收集问题) 状态.problems.push('')
    return
  }
  加日志(行, 来源)

  if (/Starting the development server/.test(行)) {
    更新状态({ state: 'compiling', compileStartedAt: Date.now() })
  } else if (行.startsWith('Compiling...')) {
    收集问题 = false
    更新状态({ state: 'compiling', compileStartedAt: Date.now() })
  } else if (/Compiled successfully/.test(行)) {
    收集问题 = false
    完成编译(true, false)
  } else if (/Compiled with warnings/.test(行)) {
    完成编译(true, true)
    收集问题 = true
  } else if (/Failed to compile/.test(行)) {
    完成编译(false, false)
    收集问题 = true
  } else if (收集问题) {
    状态.problems.push(行)
    if (状态.problems.length > 200) 状态.problems.shift()
    广播('status', 状态)
  }
}

function 完成编译(ok, warnings) {
  const 现在 = Date.now()
  更新状态({
    state: ok ? (warnings ? 'warning' : 'ready') : 'failed',
    lastCompile: {
      ok,
      warnings,
      at: 现在,
      ms: 现在 - (状态.compileStartedAt || 状态.startedAt || 现在),
    },
    compileCount: 状态.compileCount + 1,
    problems: [],
  })
}

function 按行读取(流, 来源) {
  let 缓冲 = ''
  流.setEncoding('utf8')
  流.on('data', (块) => {
    缓冲 += 块
    const 行列表 = 缓冲.split('\n')
    缓冲 = 行列表.pop()
    行列表.forEach((行) => 处理输出行(行, 来源))
  })
}

// ---------- 进程控制 ----------
async function 启动() {
  if (子进程) return { ok: false, message: '已经在运行' }
  if (await 检查页面()) {
    更新状态({ state: 'external', reachable: true })
    return { ok: false, message: `端口 ${计算器端口} 已被占用（可能已在别处启动）` }
  }
  正在停止 = false
  收集问题 = false
  加日志(`> pnpm run dev（端口 ${计算器端口}）`, 'sys')
  子进程 = spawn('pnpm run dev', {
    cwd: 仓库根目录,
    shell: true,
    windowsHide: true,
    env: { ...process.env, BROWSER: 'none', FORCE_COLOR: '0', PORT: String(计算器端口) },
    stdio: ['pipe', 'pipe', 'pipe'], // stdin 保持打开，否则开发服务器会自己退出
  })
  按行读取(子进程.stdout, 'out')
  按行读取(子进程.stderr, 'err')
  更新状态({
    state: 'starting',
    pid: 子进程.pid,
    startedAt: Date.now(),
    compileStartedAt: Date.now(),
    exitCode: null,
    problems: [],
    git: 读取git信息(),
  })
  子进程.on('exit', (code) => {
    加日志(`进程已退出，退出码 ${code}`, 'sys')
    子进程 = null
    更新状态({
      state: 正在停止 || code === 0 ? 'stopped' : 'crashed',
      pid: null,
      exitCode: code,
      reachable: false,
    })
  })
  return { ok: true }
}

function 停止() {
  return new Promise((resolve) => {
    if (!子进程) return resolve({ ok: false, message: '没有在运行' })
    正在停止 = true
    const pid = 子进程.pid
    加日志('正在停止开发服务器…', 'sys')
    const 完成 = () => resolve({ ok: true })
    子进程.once('exit', 完成)
    if (process.platform === 'win32') {
      exec(`taskkill /pid ${pid} /T /F`)
    } else {
      子进程.kill('SIGTERM')
    }
    setTimeout(完成, 8000)
  })
}

async function 重启() {
  await 停止()
  return 启动()
}

// 定时检查页面能否访问
setInterval(async () => {
  const 可访问 = await 检查页面()
  if (可访问 !== 状态.reachable) {
    const 改动 = { reachable: 可访问 }
    if (!子进程) 改动.state = 可访问 ? 'external' : 'stopped'
    更新状态(改动)
  }
}, 2000)

// ---------- 面板服务器 ----------
const 面板页面 = fs.readFileSync(path.join(__dirname, 'panel.html'), 'utf8')

const 面板 = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    return res.end(面板页面)
  }
  if (req.method === 'GET' && url.pathname === '/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    })
    res.write(
      `event: init\ndata: ${JSON.stringify({ status: 状态, logs: 日志, labels: 状态说明 })}\n\n`,
    )
    订阅者.add(res)
    req.on('close', () => 订阅者.delete(res))
    return
  }
  if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
    const 动作 = url.pathname.slice(5)
    let 结果
    if (动作 === 'start') 结果 = await 启动()
    else if (动作 === 'stop') 结果 = await 停止()
    else if (动作 === 'restart') 结果 = await 重启()
    else if (动作 === 'open') {
      打开网址(计算器地址)
      结果 = { ok: true }
    } else if (动作 === 'clear') {
      日志.length = 0
      广播('clear', {})
      结果 = { ok: true }
    } else if (动作 === 'quit') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true }))
      return 退出()
    } else 结果 = { ok: false, message: '未知操作' }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
    return res.end(JSON.stringify(结果))
  }
  res.writeHead(404)
  res.end()
})

function 监听面板(端口, 剩余次数 = 10) {
  面板.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && 剩余次数 > 0) return 监听面板(端口 + 1, 剩余次数 - 1)
    console.error('面板启动失败：', err.message)
    process.exit(1)
  })
  面板.listen(端口, '127.0.0.1', async () => {
    const 面板地址 = `http://localhost:${端口}`
    console.log('==============================================')
    console.log(` 剑网3 DPS 计算器 启动器`)
    console.log(` 状态面板: ${面板地址}`)
    console.log(` 计算器:   ${计算器地址}`)
    console.log(' 关闭这个窗口会同时停止计算器。')
    console.log('==============================================')
    更新状态({ git: 读取git信息() })
    if (!参数.has('--no-open')) 打开网址(面板地址)
    if (!参数.has('--no-start')) {
      const r = await 启动()
      if (!r.ok) console.log(r.message)
    }
  })
}

let 已退出 = false
async function 退出() {
  if (已退出) return
  已退出 = true
  await 停止()
  process.exit(0)
}
process.on('SIGINT', 退出)
process.on('SIGTERM', 退出)
process.on('SIGHUP', 退出)

监听面板(面板起始端口)
