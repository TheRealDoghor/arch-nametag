const { Authenticator } = require('minecraft-launcher-core');
const store = require('./store');

// msmc is an ES module, so it is loaded lazily with a dynamic import.
let msmcMod;
const msmc = async () => (msmcMod ||= await import('msmc'));

function publicAccount(a) {
  return { id: a.id, type: a.type, name: a.name, uuid: a.uuid };
}

function listAccounts() {
  const s = store.load();
  return { accounts: s.accounts.map(publicAccount), selected: s.selectedAccount };
}

function addOffline(name) {
  name = String(name || '').trim();
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) {
    throw new Error('Offline usernames must be 3-16 characters: letters, numbers or underscore.');
  }
  const s = store.load();
  const auth = Authenticator.getAuth(name); // deterministic offline UUID
  const acc = { id: store.id(), type: 'offline', name, uuid: auth.uuid };
  s.accounts.push(acc);
  s.selectedAccount = acc.id;
  store.save();
  return acc;
}

async function addMicrosoft() {
  const { Auth } = await msmc();
  const manager = new Auth('select_account');
  const xbox = await manager.launch('electron'); // opens a Microsoft sign-in window
  const mc = await xbox.getMinecraft();
  const s = store.load();
  const existing = s.accounts.find(a => a.type === 'microsoft' && a.uuid === mc.profile.id);
  const acc = existing || { id: store.id(), type: 'microsoft' };
  acc.name = mc.profile.name;
  acc.uuid = mc.profile.id;
  acc.refresh = xbox.save();
  if (!existing) s.accounts.push(acc);
  s.selectedAccount = acc.id;
  store.save();
  return acc;
}

function selectAccount(id) {
  const s = store.load();
  if (!s.accounts.find(a => a.id === id)) throw new Error('Unknown account');
  s.selectedAccount = id;
  store.save();
}

function removeAccount(id) {
  const s = store.load();
  s.accounts = s.accounts.filter(a => a.id !== id);
  if (s.selectedAccount === id) s.selectedAccount = s.accounts[0]?.id || null;
  store.save();
}

/** Returns an MCLC-compatible authorization object for the selected account. */
async function getAuthorization() {
  const s = store.load();
  const acc = s.accounts.find(a => a.id === s.selectedAccount);
  if (!acc) throw new Error('Add an account first (Accounts tab).');
  if (acc.type === 'offline') return Authenticator.getAuth(acc.name);

  const { Auth } = await msmc();
  const manager = new Auth('select_account');
  const xbox = await manager.refresh(acc.refresh);
  const mc = await xbox.getMinecraft();
  acc.refresh = xbox.save(); // refresh tokens rotate
  store.save();
  return mc.mclc();
}

module.exports = { listAccounts, addOffline, addMicrosoft, selectAccount, removeAccount, getAuthorization };
