import './style.css';
import { supabase } from './lib/supabase.js';
import { renderAuth } from './pages/auth.js';
import { renderSetup } from './pages/setup.js';
import { applyTheme } from './lib/theme.js';

const app = document.querySelector('#app');
// glob: build tetap jalan walau file halaman belum dibuat.
const pages = import.meta.glob('./pages/{profile,quest,shop}.js');
const TABS = { profile: 'Profile', quest: 'Quest', shop: 'Shop' };
let currentUserId = null;

async function route(session) {
  if (!session) return showAuth();
  currentUserId = session.user.id;
  app.innerHTML = '<p class="p-6 text-[#00F0FF]" role="status">Memuat profil...</p>';

  try {
    const profile = await ensureProfile(session.user.id);
    if (currentUserId !== session.user.id) return; // sudah logout saat menunggu

    if (!profile.is_profile_configured) {
      renderSetup(app, { user: session.user, onComplete: (saved) => showShell(session.user, saved), onLogout: logout });
    } else {
      showShell(session.user, profile);
    }
  } catch (error) {
    showFatal(`Gagal memuat profil: ${error.message}`, () => route(session));
  }
}

async function ensureProfile(userId) {
  const query = () => supabase.from('profiles').select('*').eq('id', userId).maybeSingle();

  let { data, error } = await query();
  if (error) throw error;
  if (data) return data;

  const { error: insertError } = await supabase
    .from('profiles')
    .upsert({ id: userId, is_profile_configured: false }, { onConflict: 'id', ignoreDuplicates: true });
  if (insertError) throw insertError;

  ({ data, error } = await query());
  if (error) throw error;
  if (!data) throw new Error('Profil tidak ditemukan. Periksa policy RLS.');
  return data;
}

function showAuth() {
  currentUserId = null;
  applyTheme(null, false);
  renderAuth(app, { onLogin: route });
}

function showShell(user, profile) {
  applyTheme(user.id, profile.has_theme_toggle);
  app.innerHTML = `
    <header class="border-b border-[#00F0FF]/50 flex flex-wrap items-center justify-between gap-3 p-4">
      <strong id="nickname" class="text-[#00F0FF]"></strong>
      <nav class="flex gap-2">
        ${Object.entries(TABS).map(([key, label]) => `
          <button data-tab="${key}" class="px-3 py-1 border-b-2 border-transparent aria-[current=page]:border-[#00F0FF] aria-[current=page]:text-[#00F0FF]">${label}</button>`).join('')}
        <button id="logout" class="px-3 py-1 text-[#FF0055] border border-[#FF0055]">Logout</button>
      </nav>
    </header>
    <p id="alert" role="alert" class="hidden m-4 border border-red-500 text-red-400 p-3"></p>
    <main id="view" class="p-4"></main>`;
  app.querySelector('#nickname').textContent = profile.nickname;
  app.querySelector('#logout').addEventListener('click', logout);

  let latest = 0;
  const openTab = async (key) => {
    const request = ++latest;
    app.querySelectorAll('[data-tab]').forEach((button) =>
      button.setAttribute('aria-current', button.dataset.tab === key ? 'page' : 'false'));

    // Container baru per tab, agar render lama tidak menimpa tab aktif.
    const container = document.createElement('div');
    app.querySelector('#view').replaceChildren(container);
    app.querySelector('#alert').classList.add('hidden');

    try {
      const load = pages[`./pages/${key}.js`];
      const render = load && (await load())[`render${TABS[key]}`];
      if (request !== latest) return;
      if (!render) {
        container.textContent = `Halaman ${TABS[key]} belum tersedia.`;
        return;
      }
      // Ambil profil terbaru supaya EXP dan Core tidak basi.
      await render(container, { user, profile: await ensureProfile(user.id) });
    } catch (error) {
      if (request !== latest) return;
      const alertBox = app.querySelector('#alert');
      alertBox.textContent = `Gagal membuka ${TABS[key]}: ${error.message}`;
      alertBox.classList.remove('hidden');
    }
  };

  app.querySelectorAll('[data-tab]').forEach((button) =>
    button.addEventListener('click', () => openTab(button.dataset.tab)));
  openTab('profile');
}

async function logout() {
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) window.alert(`Logout gagal: ${error.message}`);
}

function showFatal(message, retry) {
  app.innerHTML = `
    <div class="p-6 space-y-3">
      <p id="message" role="alert" class="border border-red-500 text-red-400 p-3"></p>
      <button id="retry" class="border px-3 py-1">Coba lagi</button>
      <button id="logout" class="border px-3 py-1">Logout</button>
    </div>`;
  app.querySelector('#message').textContent = message;
  app.querySelector('#retry').addEventListener('click', retry);
  app.querySelector('#logout').addEventListener('click', logout);
}

// Callback ini sengaja sinkron dan hanya menangani logout / session habis.
supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT' && currentUserId) showAuth();
});

async function init() {
  const { data, error } = await supabase.auth.getSession();
  if (error) return showFatal(`Gagal memeriksa session: ${error.message}`, init);
  await route(data.session);
}

init();