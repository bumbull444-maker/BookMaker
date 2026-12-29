const { app, BrowserWindow, ipcMain, dialog, Menu, shell, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

const isSmokeTest = process.argv.includes('--smoke-test');
const defaultProjectPath = () => isSmokeTest
  ? path.join(app.getPath('temp'), 'inkwell-smoke-test.json')
  : path.join(app.getPath('userData'), 'book-project.json');

const RELEASES_URL = 'https://github.com/bumbull444-maker/BookMaker/releases/latest';
const isPortable = !!process.env.PORTABLE_EXECUTABLE_FILE;

let mainWindow = null;
let lastState = null;
let autoUpdater = null;
let manualUpdateCheck = false;

function sendUpdateStatus(status) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('update:status', status);
}

function showUpdateMessage(options) {
  if (!mainWindow || mainWindow.isDestroyed()) return Promise.resolve({ response: 1 });
  return dialog.showMessageBox(mainWindow, Object.assign({ buttons: ['OK'], defaultId: 0 }, options));
}

function setupUpdater() {
  if (isSmokeTest || !app.isPackaged) return;
  ({ autoUpdater } = require('electron-updater'));
  autoUpdater.autoDownload = !isPortable;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => sendUpdateStatus({ state: 'checking' }));

  autoUpdater.on('update-available', (info) => {
    sendUpdateStatus({ state: 'available', version: info.version });
    if (isPortable) {
      showUpdateMessage({
        type: 'info',
        title: 'Доступно обновление',
        message: `Вышла версия Чернильницы ${info.version}.`,
        detail: 'Портативная версия обновляется вручную: скачайте новый файл со страницы релизов.',
        buttons: ['Открыть страницу релизов', 'Позже'],
        cancelId: 1
      }).then(({ response }) => { if (response === 0) shell.openExternal(RELEASES_URL); });
    }
    manualUpdateCheck = false;
  });

  autoUpdater.on('update-not-available', () => {
    sendUpdateStatus({ state: 'latest' });
    if (manualUpdateCheck) {
      showUpdateMessage({ type: 'info', title: 'Обновления', message: 'У вас последняя версия Чернильницы.', detail: `Текущая версия: ${app.getVersion()}` });
    }
    manualUpdateCheck = false;
  });

  autoUpdater.on('download-progress', (progress) => {
    sendUpdateStatus({ state: 'downloading', percent: Math.round(progress.percent) });
  });

  autoUpdater.on('update-downloaded', (info) => {
    sendUpdateStatus({ state: 'ready', version: info.version });
    showUpdateMessage({
      type: 'question',
      title: 'Обновление загружено',
      message: `Чернильница ${info.version} готова к установке.`,
      detail: 'Перезапустить приложение и установить обновление сейчас? Ваши проекты не будут затронуты.',
      buttons: ['Перезапустить', 'Позже'],
      cancelId: 1
    }).then(({ response }) => { if (response === 0) autoUpdater.quitAndInstall(); });
  });

  autoUpdater.on('error', (err) => {
    sendUpdateStatus({ state: 'error', message: err.message });
    if (manualUpdateCheck) {
      showUpdateMessage({ type: 'warning', title: 'Обновления', message: 'Не удалось проверить обновления.', detail: err.message });
    }
    manualUpdateCheck = false;
  });
}

function checkForUpdates(manual) {
  if (!autoUpdater) {
    if (manual) {
      showUpdateMessage({ type: 'info', title: 'Обновления', message: 'Проверка обновлений доступна в установленной версии приложения.' });
    }
    return;
  }
  manualUpdateCheck = !!manual;
  autoUpdater.checkForUpdates().catch((err) => {
    console.error('Проверка обновлений не удалась:', err);
  });
}

function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = filePath + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
  return filePath;
}

function readProject(filePath) {
  const target = filePath || defaultProjectPath();
  if (!fs.existsSync(target)) return { filePath: target, data: null };
  try {
    const data = JSON.parse(fs.readFileSync(target, 'utf8'));
    return { filePath: target, data };
  } catch (err) {
    return { filePath: target, data: null, error: `Не удалось прочитать файл проекта: ${err.message}` };
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 980,
    minHeight: 640,
    title: 'Чернильница — студия писателя',
    icon: path.join(__dirname, 'assets', 'inkwell.ico'),
    backgroundColor: '#14161c',
    show: !isSmokeTest,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.webContents.on('console-message', (event) => {
    const message = typeof event === 'object' ? event.message : arguments[1];
    const level = typeof event === 'object' ? event.level : arguments[2];
    if (level === 3 || level === 'error') {
      console.error('[renderer]', message);
    }
  });

  if (isSmokeTest) {
    mainWindow.webContents.on('did-finish-load', async () => {
      try {
        await mainWindow.webContents.executeJavaScript(
          'new Promise((resolve) => { const check = () => window.__BOOK_STUDIO_READY__ ? resolve(true) : setTimeout(check, 50); check(); })'
        );
        const result = await mainWindow.webContents.executeJavaScript('window.__BOOK_STUDIO_SMOKE__()');
        console.log('SMOKE_RESULT:' + JSON.stringify(result));
        app.exit(result.ok ? 0 : 1);
      } catch (err) {
        console.error('SMOKE_ERROR:', err && err.stack ? err.stack : err);
        app.exit(1);
      }
    });
  }
}

function buildMenu() {
  const send = (action) => () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('menu:action', action);
  };

  const template = [
    {
      label: 'Файл',
      submenu: [
        { label: 'Новый проект', accelerator: 'CmdOrCtrl+N', click: send('project:new') },
        { label: 'Открыть проект…', accelerator: 'CmdOrCtrl+O', click: send('project:open') },
        { type: 'separator' },
        { label: 'Сохранить', accelerator: 'CmdOrCtrl+S', click: send('project:save') },
        { label: 'Сохранить как…', accelerator: 'CmdOrCtrl+Shift+S', click: send('project:saveAs') },
        { type: 'separator' },
        { label: 'Экспорт рукописи (Markdown)…', accelerator: 'CmdOrCtrl+E', click: send('export:manuscript') },
        { label: 'Экспорт базы данных (.json)…', click: send('export:json') },
        { label: 'Экспорт карты мира (PNG)…', click: send('export:worldmap') },
        { label: 'Экспорт в Word (.docx)…', click: send('export:docx') },
        { label: 'Экспорт в PDF…', click: send('export:pdf') },
        { type: 'separator' },
        { label: 'Импорт текста (.docx, .txt, .md)…', click: send('import:file') },
        { type: 'separator' },
        { label: 'Выход', role: 'quit' }
      ]
    },
    {
      label: 'Правка',
      submenu: [
        { role: 'undo', label: 'Отменить' },
        { role: 'redo', label: 'Повторить' },
        { type: 'separator' },
        { role: 'cut', label: 'Вырезать' },
        { role: 'copy', label: 'Копировать' },
        { role: 'paste', label: 'Вставить' },
        { role: 'selectAll', label: 'Выделить всё' },
        { type: 'separator' },
        { label: 'Глобальный поиск', accelerator: 'CmdOrCtrl+K', click: send('app:search') },
        { label: 'Найти и заменить', accelerator: 'CmdOrCtrl+H', click: send('app:find') }
      ]
    },
    {
      label: 'Вид',
      submenu: [
        { label: 'Редактор', accelerator: 'CmdOrCtrl+1', click: send('nav:editor') },
        { label: 'Структура книги', accelerator: 'CmdOrCtrl+2', click: send('nav:structure') },
        { label: 'Персонажи', accelerator: 'CmdOrCtrl+3', click: send('nav:characters') },
        { label: 'Лор', accelerator: 'CmdOrCtrl+4', click: send('nav:lore') },
        { label: 'Идеи', accelerator: 'CmdOrCtrl+5', click: send('nav:ideas') },
        { label: 'Повествование', accelerator: 'CmdOrCtrl+6', click: send('nav:narrative') },
        { label: 'Карта мира', accelerator: 'CmdOrCtrl+7', click: send('nav:worldmap') },
        { label: 'Хроника', accelerator: 'CmdOrCtrl+8', click: send('nav:timeline') },
        { type: 'separator' },
        { label: 'Статистика письма', click: send('app:stats') },
        { label: 'Оформление…', click: send('app:appearance') },
        { type: 'separator' },
        { role: 'toggleDevTools', label: 'Инструменты разработчика' },
        { role: 'resetZoom', label: 'Сбросить масштаб' },
        { role: 'zoomIn', label: 'Увеличить' },
        { role: 'zoomOut', label: 'Уменьшить' },
        { role: 'togglefullscreen', label: 'Полный экран' }
      ]
    },
    {
      label: '✨ ИИ',
      submenu: [
        { label: '✨ ИИ-помощник…', accelerator: 'CmdOrCtrl+J', click: send('app:ai') },
        { label: 'Настройки подключения…', click: send('app:aiSettings') },
        { type: 'separator' },
        { label: 'О помощнике', click: () => dialog.showMessageBox(mainWindow, {
          type: 'info',
          title: 'ИИ-помощник «Чернильницы»',
          message: 'Помощник работает с локальной моделью Ollama или с любым OpenAI-совместимым сервисом (OpenAI, OpenRouter, DeepSeek, свой сервер).',
          detail: 'При локальном режиме (Ollama) текст не покидает компьютер. При облачном — выбранный контекст главы и карточки книги отправляются на выбранный сервис. API-ключ хранится зашифрованно в настройках приложения, отдельно от файла книги и не попадает в экспорт или GitHub.'
        }) }
      ]
    },
    {
      label: 'Справка',
      submenu: [
        { label: 'Проверить обновления…', click: () => checkForUpdates(true) },
        { type: 'separator' },
        {
          label: 'О приложении',
          click: () => dialog.showMessageBox(mainWindow, {
            type: 'info',
            title: 'Чернильница',
            message: `Чернильница — студия писателя, версия ${app.getVersion()}`,
            detail: 'Редактор, структура книги, персонажи и связи, лор, идеи, повествование и карта мира.\nПроекты сохраняются локально в JSON.'
          })
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

ipcMain.handle('project:read', (_event, filePath) => readProject(filePath));

ipcMain.handle('project:write', (_event, { filePath, data }) => {
  const target = filePath || defaultProjectPath();
  writeJsonAtomic(target, data);
  lastState = data;
  return target;
});

ipcMain.handle('dialog:openProject', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Открыть проект',
    properties: ['openFile'],
    filters: [{ name: 'Проект книги', extensions: ['json'] }]
  });
  if (result.canceled || !result.filePaths.length) return null;
  return readProject(result.filePaths[0]);
});

ipcMain.handle('dialog:saveProject', async (_event, data) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Сохранить проект',
    defaultPath: path.join(app.getPath('documents'), `${(data.meta && data.meta.title) || 'книга'}.json`),
    filters: [{ name: 'Проект книги', extensions: ['json'] }]
  });
  if (result.canceled || !result.filePath) return null;
  return writeJsonAtomic(result.filePath, data);
});

ipcMain.handle('dialog:exportText', async (_event, { content, defaultName, extension }) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Экспорт',
    defaultPath: path.join(app.getPath('documents'), defaultName),
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }]
  });
  if (result.canceled || !result.filePath) return null;
  fs.writeFileSync(result.filePath, content, 'utf8');
  return result.filePath;
});

async function pickSavePath({ title, defaultName, extension }) {
  if (isSmokeTest) return path.join(app.getPath('temp'), defaultName);
  const result = await dialog.showSaveDialog(mainWindow, {
    title,
    defaultPath: path.join(app.getPath('documents'), defaultName),
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }]
  });
  return result.canceled || !result.filePath ? null : result.filePath;
}

ipcMain.handle('export:docx', async (_event, { model, defaultName }) => {
  const { buildDocx } = require('./exporters');
  const target = await pickSavePath({ title: 'Экспорт в Word', defaultName, extension: 'docx' });
  if (!target) return null;
  const buffer = await buildDocx(model);
  fs.writeFileSync(target, buffer);
  return { path: target, size: buffer.length };
});

ipcMain.handle('export:pdf', async (_event, { model, defaultName }) => {
  const { buildPrintHtml } = require('./exporters');
  const target = await pickSavePath({ title: 'Экспорт в PDF', defaultName, extension: 'pdf' });
  if (!target) return null;
  const htmlPath = path.join(app.getPath('temp'), 'inkwell-print.html');
  fs.writeFileSync(htmlPath, buildPrintHtml(model), 'utf8');
  const win = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  try {
    await win.loadFile(htmlPath);
    const pdf = await win.webContents.printToPDF({
      preferCSSPageSize: true,
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: '<div style="width:100%;font-size:9px;text-align:center;color:#888;font-family:Georgia"><span class="pageNumber"></span></div>'
    });
    fs.writeFileSync(target, pdf);
    return { path: target, size: pdf.length };
  } finally {
    win.destroy();
  }
});

ipcMain.handle('import:file', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Импорт текста',
    properties: ['openFile'],
    filters: [{ name: 'Текст', extensions: ['docx', 'txt', 'md'] }]
  });
  if (result.canceled || !result.filePaths.length) return null;
  const file = result.filePaths[0];
  const name = path.basename(file);
  const ext = path.extname(file).toLowerCase();
  try {
    if (ext === '.docx') {
      const mammoth = require('mammoth');
      const converted = await mammoth.convertToHtml({ buffer: fs.readFileSync(file) });
      return { name, kind: 'html', content: converted.value };
    }
    return { name, kind: 'text', content: fs.readFileSync(file, 'utf8') };
  } catch (err) {
    return { name, error: `Не удалось открыть файл: ${err.message}` };
  }
});

ipcMain.handle('dialog:openImage', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Выберите изображение',
    properties: ['openFile'],
    filters: [{ name: 'Изображения', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
  });
  if (result.canceled || !result.filePaths.length) return null;
  const file = result.filePaths[0];
  const ext = path.extname(file).slice(1).toLowerCase();
  const img = nativeImage.createFromPath(file);
  if (img.isEmpty()) return 'data:image/' + (ext === 'jpg' ? 'jpeg' : ext) + ';base64,' + fs.readFileSync(file).toString('base64');
  const size = img.getSize();
  const scale = Math.min(1, 900 / Math.max(size.width || 1, size.height || 1));
  const fitted = scale < 1
    ? img.resize({ width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)), quality: 'good' })
    : img;
  if (ext === 'png') return 'data:image/png;base64,' + fitted.toPNG().toString('base64');
  return 'data:image/jpeg;base64,' + fitted.toJPEG(82).toString('base64');
});

ipcMain.handle('dialog:exportImage', async (_event, { base64, defaultName }) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Экспорт карты',
    defaultPath: path.join(app.getPath('documents'), defaultName || 'карта-мира.png'),
    filters: [{ name: 'PNG', extensions: ['png'] }]
  });
  if (result.canceled || !result.filePath) return null;
  fs.writeFileSync(result.filePath, Buffer.from(base64, 'base64'));
  return result.filePath;
});

ipcMain.handle('app:defaultPath', () => defaultProjectPath());
ipcMain.handle('app:openExternal', (_event, url) => shell.openExternal(url));
ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('update:check', () => checkForUpdates(true));
require('./ai').registerIpc(ipcMain, app.getPath('userData'), isSmokeTest);

app.whenReady().then(() => {
  buildMenu();
  createWindow();
  setupUpdater();
  if (autoUpdater) setTimeout(() => checkForUpdates(false), 5000);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  if (lastState) {
    try {
      writeJsonAtomic(defaultProjectPath(), lastState);
    } catch (err) {
      console.error('Не удалось сохранить проект при выходе:', err);
    }
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
