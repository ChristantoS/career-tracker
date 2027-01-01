import './style.css';
import './styles/hud.css';
import { supabase } from './lib/supabase.js';
import { renderAuth } from './pages/auth.js';
import { renderSetup } from './pages/setup.js';
import { applyTheme, toggleTheme } from './lib/theme.js';
import { startMusic, stopMusic } from './lib/audio.js';

const app = document.querySelector('#app');
// glob: build tetap jalan walau file halaman belum dibuat.
const pages = import.meta.glob('./pages/{profile,quest,shop}.js');
const TABS = { profile: 'Profile', quest: 'Quest', shop: 'Shop' };
let currentUserId = null;

async function route(session) {
  if (!session) return showAuth();
  currentUserId = session.user.id;
  startMusic();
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
  stopMusic();
  applyTheme(null, false);
  renderAuth(app, { onLogin: route });
}

function showShell(user, profile) {
  applyTheme(user.id, profile.has_theme_toggle);
  app.innerHTML = `
    <div class="hud">
      <header class="hud-header glitch">
        <button id="theme" type="button" class="hud-theme" aria-label="Ganti Light/Dark Mode">
          <svg viewBox="0 0 48 48" width="56" height="56" aria-hidden="true">
            <path fill="#00F0FF" d="M17 3a13 13 0 1 0 12 18A11 11 0 0 1 17 3Zm10 0 2 4 4 2-4 2-2 4-2-4-4-2 4-2Z"/>
            <path fill="#fff" d="m33 22 4 4h6v6l4 4-4 4v6h-6l-4 2-4-2h-6v-6l-4-4 4-4v-6h6Z"/>
            <circle cx="33" cy="35" r="7" fill="#090D16"/><circle cx="33" cy="35" r="4" fill="#fff"/>
          </svg>
        </button>
        <div class="hud-nav-wrap"><div class="hud-frame"><nav class="hud-nav">
          ${Object.entries(TABS).map(([key, label]) =>
            `<button type="button" data-tab="${key}" class="hud-tab"><span>${label}</span></button>`).join('')}
        </nav></div></div>
        <button id="logout" type="button" class="hud-logout" aria-label="Logout" title="Logout">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M15 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-3M9 12h12m-4-4 4 4-4 4"/>
          </svg>
        </button>
      </header>
      <p id="alert" role="alert" class="hidden m-4 border border-red-500 text-red-400 p-3"></p>
      <main id="view"></main>
    </div>`;
  const themeButton = app.querySelector('#theme');
  themeButton.disabled = !profile.has_theme_toggle;
  themeButton.title = profile.has_theme_toggle ? 'Light/Dark Mode' : 'Buka Light Mode di Shop';
  themeButton.addEventListener('click', () => toggleTheme(user.id));
  app.querySelector('#logout').addEventListener('click', logout);

  let latest = 0;
  const openTab = async (key) => {
    const request = ++latest;
    app.querySelectorAll('[data-tab]').forEach((button) =>
      button.setAttribute('aria-current', button.dataset.tab === key ? 'page' : 'false'));

    // Container baru per tab, agar render lama tidak menimpa tab aktif.
    const container = document.createElement('div');
    container.className = 'view-box glitch';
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