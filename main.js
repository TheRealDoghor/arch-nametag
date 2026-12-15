const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const paths = require('./src/paths');
const store = require('./src/store');
const auth = require('./src/auth');
const versions = require('./src/versions');
const loaders = require('./src/loaders');
const launch = require('./src/launch');

let win;

function createWindow() {
  win = new BrowserWindow({
    width: 1080,
    height: 700,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0f1117',
    title: 'BlockForge Launcher',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

const send = (channel, data) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, data);
};

// Wrap handlers so errors reach the UI as { error }.
const handle = (channel, fn) =>
  ipcMain.handle(channel, async (_e, ...args) => {
    try { return { ok: true, data: await fn(...args) }; }
    catch (err) { return { ok: false, error: err.message || String(err) }; }
  });

/* ---- state ---- */
handle('state:get', () => {
  const s = store.load();
  return { profiles: s.profiles, selectedProfile: s.selectedProfile, ...auth.listAccounts() };
});

/* ---- accounts ---- */
handle('account:offline', name => auth.addOffline(name) && auth.listAccounts());
handle('account:microsoft', async () => { await auth.addMicrosoft(); return auth.listAccounts(); });
handle('account:select', id => { auth.selectAccount(id); return auth.listAccounts(); });
handle('account:remove', id => { auth.removeAccount(id); return auth.listAccounts(); });

/* ---- versions ---- */
handle('versions:list', () => versions.listVersions());
handle('fabric:supported', async mc => (await loaders.fabricLoaders(mc)).length > 0);

/* ---- profiles ---- */
handle('profile:save', p => {
  const s = store.load();
  const clean = {
    id: p.id || store.id(),
    name: String(p.name || 'New profile').slice(0, 40),
    version: p.version || 'latest-release',
    loader: ['vanilla', 'fabric', 'forge'].includes(p.loader) ? p.loader : 'vanilla',
    ram: Math.max(512, Math.min(65536, parseInt(p.ram, 10) || 4096)),
    jvmArgs: p.jvmArgs || '',
    javaPath: p.javaPath || ''
  };
  const i = s.profiles.findIndex(x => x.id === clean.id);
  if (i >= 0) s.profiles[i] = clean; else s.profiles.push(clean);
  s.selectedProfile = clean.id;
  store.save();
  return { profiles: s.profiles, selectedProfile: s.selectedProfile };
});
handle('profile:delete', id => {
  const s = store.load();
  if (s.profiles.length <= 1) throw new Error('You need at least one profile.');
  s.profiles = s.profiles.filter(p => p.id !== id);
  if (s.selectedProfile === id) s.selectedProfile = s.profiles[0].id;
  store.save();
  return { profiles: s.profiles, selectedProfile: s.selectedProfile };
});
handle('profile:select', id => {
  const s = store.load();
  s.selectedProfile = id;
  store.save();
});
handle('profile:openFolder', id => shell.openPath(path.join(paths.instances, id)));

/* ---- launching ---- */
handle('game:launch', id => launch.launchProfile(id, send));
handle('game:stop', () => launch.stop());

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
