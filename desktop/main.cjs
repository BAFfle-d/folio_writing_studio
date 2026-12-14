const { app, BrowserWindow, dialog, shell } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');

const STARTUP_TIMEOUT_MS = 20000;
// Manuscripts are saved in the window's localStorage, which is tied to the
// exact address (including port). A fixed port keeps the same address on
// every launch so saved books are still there next time. Do not use port 0.
const DESKTOP_PORT = '47821';
let serverProcess = null;
let serverUrl = null;
let mainWindow = null;
let quitting = false;

function resourcePaths() {
  return app.isPackaged
    ? {
        server: path.join(process.resourcesPath, 'folio', 'server.cjs'),
        dist: path.join(process.resourcesPath, 'folio', 'dist'),
        icon: path.join(process.resourcesPath, 'folio', 'icon.png'),
        dictionary: path.join(process.resourcesPath, 'folio', 'dictionary'),
      }
    : {
        server: path.join(__dirname, '..', 'dist-server', 'server.cjs'),
        dist: path.join(__dirname, '..', 'dist'),
        icon: path.join(__dirname, '..', 'build', 'icons', '512x512.png'),
        dictionary: path.join(__dirname, '..', 'node_modules', 'dictionary-en'),
      };
}

function stopServer() {
  if (!serverProcess || serverProcess.killed) return;
  const child = serverProcess;
  serverProcess = null;
  child.removeAllListeners('exit');
  child.kill();
  const forceTimer = setTimeout(() => {
    if (!child.killed) child.kill('SIGKILL');
  }, 3000);
  forceTimer.unref();
}

async function startLocalServer() {
  const paths = resourcePaths();
  const child = spawn(process.execPath, [paths.server], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: DESKTOP_PORT,
      FOLIO_DIST_PATH: paths.dist,
      FOLIO_DICTIONARY_PATH: paths.dictionary,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  serverProcess = child;

  return new Promise((resolve, reject) => {
    let settled = false;
    let stderr = '';
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      callback(value);
    };
    const timeout = setTimeout(() => {
      finish(reject, new Error('The local Folio Studio server did not start within 20 seconds.'));
      stopServer();
    }, STARTUP_TIMEOUT_MS);

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      const match = chunk.match(/Folio Studio server listening on (http:\/\/(?:localhost|127\.0\.0\.1):(\d+))/);
      if (match) finish(resolve, match[1]);
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      stderr = `${stderr}${chunk}`.slice(-8000);
    });
    child.on('error', (error) => finish(reject, error));
    child.on('exit', (code, signal) => {
      if (!quitting && !settled) {
        const detail = stderr.trim() || `Server exited with ${code === null ? signal : `code ${code}`}.`;
        finish(reject, new Error(detail));
      }
    });
  });
}

function createMainWindow(url) {
  const { icon } = resourcePaths();
  mainWindow = new BrowserWindow({
    title: 'Folio Studio',
    width: 1440,
    height: 960,
    minWidth: 360,
    minHeight: 600,
    show: false,
    backgroundColor: '#F9F9F7',
    autoHideMenuBar: true,
    icon,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  if (process.platform !== 'darwin') mainWindow.removeMenu();
  const allowedOrigin = new URL(url).origin;
  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:\/\//i.test(target)) void shell.openExternal(target);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, target) => {
    if (new URL(target).origin !== allowedOrigin) {
      event.preventDefault();
      if (/^https?:\/\//i.test(target)) void shell.openExternal(target);
    }
  });
  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  void mainWindow.loadURL(url);
}

async function launch() {
  try {
    serverUrl = process.env.FOLIO_DEV_URL || serverUrl || (await startLocalServer());
    createMainWindow(serverUrl);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    dialog.showErrorBox('Folio Studio could not start', message);
    app.quit();
  }
}

const hasSingleInstance = app.requestSingleInstanceLock();
if (!hasSingleInstance) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.whenReady().then(() => {
    void launch();
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && !quitting) void launch();
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  app.on('before-quit', () => {
    quitting = true;
    stopServer();
  });
}
