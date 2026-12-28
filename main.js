const { app, BrowserWindow, ipcMain, dialog, Menu, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const isSmokeTest = process.argv.includes('--smoke-test');
const defaultProjectPath = () => isSmokeTest
  ? path.join(app.getPath('temp'), 'inkwell-smoke-test.json')
  : path.join(app.getPath('userData'), 'book-project.json');

let mainWindow = null;
let lastState = null;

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
        { label: 'Глобальный поиск', accelerator: 'CmdOrCtrl+K', click: send('app:search') }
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
        { type: 'separator' },
        { role: 'toggleDevTools', label: 'Инструменты разработчика' },
        { role: 'resetZoom', label: 'Сбросить масштаб' },
        { role: 'zoomIn', label: 'Увеличить' },
        { role: 'zoomOut', label: 'Уменьшить' },
        { role: 'togglefullscreen', label: 'Полный экран' }
      ]
    },
    {
      label: 'Справка',
      submenu: [
        {
          label: 'О приложении',
          click: () => dialog.showMessageBox(mainWindow, {
            type: 'info',
            title: 'Чернильница',
            message: 'Чернильница — студия писателя',
            detail: 'Редактор, структура книги, персонажи и связи, лор, идеи и повествование.\nПроекты сохраняются локально в JSON.'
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

app.whenReady().then(() => {
  buildMenu();
  createWindow();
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
