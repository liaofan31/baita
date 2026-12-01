'use strict';

const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');

const ROOT = path.join(__dirname, 'app');
const TITLE = '白塔营造 · 高原寺院';

// WebGPU：Windows 上 Chromium 默认走 D3D12，这里额外放宽一次，避免老显卡被 blocklist 挡住
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-unsafe-webgpu');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.bin': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.ktx2': 'image/ktx2',
  '.hdr': 'image/vnd.radiance',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

// 游戏用 fetch() 拉模型/贴图/音频，file:// 下会被 CORS 拦掉，
// 所以在进程内起一个只读的静态服务器，页面走 http://127.0.0.1 访问。
function startServer() {
  const server = http.createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    } catch {
      res.writeHead(400).end('Bad request');
      return;
    }
    if (pathname.endsWith('/')) pathname += 'index.html';

    const file = path.normalize(path.join(ROOT, pathname));
    if (!file.startsWith(ROOT + path.sep) && file !== ROOT) {
      res.writeHead(403).end('Forbidden');
      return;
    }

    fs.readFile(file, (err, buf) => {
      if (err) {
        res.writeHead(404).end('Not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Content-Length': buf.length,
        'Cache-Control': 'no-cache',
      });
      res.end(buf);
    });
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function main() {
  const { port } = await startServer();

  // 低配模式：白塔营造-低配.bat 会带 --low 启动，关掉云 / 植被 / 焦散 / 雾 / 浅水模拟
  const lowQuality = process.argv.includes('--low');
  const query = lowQuality ? '?noClouds&noVeg&noCaustics&noHaze&noSim' : '';

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#0a0f16',
    title: TITLE,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  win.once('ready-to-show', () => win.show());

  // 外部链接交给系统浏览器
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  // 快捷键：F11 全屏，Ctrl/Cmd+R 重载，F12 开发者工具
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    } else if ((input.control || input.meta) && input.key.toLowerCase() === 'r') {
      win.webContents.reload();
      event.preventDefault();
    } else if (input.key === 'F12') {
      win.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  win.webContents.on('render-process-gone', (_e, details) => {
    dialog.showMessageBox({
      type: 'error',
      title: '页面崩溃',
      message: '渲染进程退出了：' + details.reason,
      detail: '点确定后重新载入。如果反复出现，多半是显卡驱动太旧或显存不足。',
    }).then(() => win.reload());
  });

  await win.loadURL(`http://127.0.0.1:${port}/${query}`);

  // 没有 WebGPU 就给个说人话的提示，而不是让用户对着黑屏
  win.webContents.executeJavaScript('typeof navigator !== "undefined" && !!navigator.gpu')
    .then(ok => {
      if (ok === false) {
        dialog.showMessageBox(win, {
          type: 'warning',
          title: '这台电脑的显卡不支持 WebGPU',
          message: '页面需要 WebGPU 才能渲染。',
          detail: '可以试试：\n1. 打开「白塔营造-低配.bat」再试一次；\n2. 更新显卡驱动（尤其是 Intel 集显）；\n3. 系统需要 Windows 10 1809 或更新版本。',
          buttons: ['知道了'],
        });
      }
    })
    .catch(() => {});
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.setAppUserModelId('local.baitayingzao.app');
  Menu.setApplicationMenu(null);

  app.whenReady().then(main);

  app.on('window-all-closed', () => app.quit());
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) main();
  });
}
