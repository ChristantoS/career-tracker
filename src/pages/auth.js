import { supabase } from '../lib/supabase.js';
import './auth.css';

const INPUT = 'w-full bg-transparent border border-[#00F0FF]/40 px-3 py-2 text-slate-100 focus:outline-2 focus:outline-[#00F0FF]';

export function renderAuth(root, { onLogin, mode = 'login', notice = '' }) {
  const isLogin = mode === 'login';
  root.innerHTML = `
    <main class="auth-page min-h-screen flex items-center justify-center p-4 bg-cover bg-center">
      <section class="auth-card w-full max-w-[400px] rounded-xl">
        <h1 class="px-7 text-4xl text-white">${isLogin ? 'Login' : 'Register'}</h1>
        <div class="px-6 sm:px-12 mt-6">
          <p id="alert" role="alert" class="hidden"></p>
          <form id="auth-form" class="mt-2">
            <label for="email" class="block text-xl text-white">Email</label>
            <input id="email" name="email" type="email" required autocomplete="email" class="auth-input">

            <label for="password" class="block mt-3 text-xl text-white">Password</label>
            <div class="relative">
              <input id="password" name="password" type="password" required minlength="6"
                autocomplete="${isLogin ? 'current-password' : 'new-password'}" class="auth-input pr-14">
              <button id="eye" type="button" aria-label="Tampilkan password" aria-pressed="false"
                class="absolute right-3 top-1/2 -translate-y-1/2 p-1 cursor-pointer text-[#00F0FF]">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                  <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z"/>
                  <circle cx="12" cy="12" r="3"/>
                  <path id="eye-slash" d="M4 20 20 4" style="display:none"/>
                </svg>
              </button>
            </div>

            <button type="submit" class="auth-submit mt-9 w-full rounded-full py-1 text-2xl font-bold">
              ${isLogin ? 'Login' : 'Buat akun'}
            </button>
          </form>
          <button id="switch" type="button" class="mt-1 ml-2 block text-left text-sm cursor-pointer text-[#FF0055] hover:underline">
            ${isLogin ? 'Create Account' : 'Sudah punya akun? Login'}
          </button>
        </div>
      </section>
    </main>`;

  const form = root.querySelector('#auth-form');
  const submit = form.querySelector('button[type="submit"]');
  const submitLabel = submit.textContent;
  const alertBox = root.querySelector('#alert');

  const showAlert = (message, type = 'error') => {
    alertBox.textContent = message;
    alertBox.className = `border p-3 text-sm ${
      type === 'error' ? 'border-red-500 bg-red-500/10 text-red-400'
                       : 'border-[#00F0FF] bg-[#00F0FF]/10 text-[#00F0FF]'}`;
  };
  if (notice) showAlert(notice, 'success');

  const eye = root.querySelector('#eye');
  eye.addEventListener('click', () => {
    const { password } = form.elements;
    const show = password.type === 'password';
    password.type = show ? 'text' : 'password';
    eye.setAttribute('aria-pressed', String(show));
    eye.setAttribute('aria-label', show ? 'Sembunyikan password' : 'Tampilkan password');
    eye.querySelector('#eye-slash').style.display = show ? '' : 'none';
  });

  root.querySelector('#switch').addEventListener('click', () =>
    renderAuth(root, { onLogin, mode: isLogin ? 'register' : 'login' }));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    submit.textContent = 'Memproses...';
    alertBox.classList.add('hidden');
    const credentials = {
      email: form.elements.email.value.trim(),
      password: form.elements.password.value,
    };
    try {
      if (isLogin) {
        const { data, error } = await supabase.auth.signInWithPassword(credentials);
        if (error) throw error;
        await onLogin(data.session);
      } else {
        await register(credentials);
        renderAuth(root, {
          onLogin,
          notice: 'Registrasi berhasil. Silakan login (cek email dulu jika diminta konfirmasi).',
        });
      }
    } catch (error) {
      // Tetap di form yang sama, hanya tampilkan alert merah.
      showAlert(translateError(error));
      submit.disabled = false;
      submit.textContent = submitLabel;
    }
  });
}

async function register(credentials) {
  const { data, error } = await supabase.auth.signUp(credentials);
  if (error) throw error;
  // Saat konfirmasi email aktif, email terdaftar mengembalikan identities kosong.
  if (data.user?.identities?.length === 0) throw new Error('User already registered');

  // Tanpa session (menunggu konfirmasi email), RLS menolak insert.
  // Baris profil akan dibuat oleh main.js saat login pertama.
  if (!data.session) return;

  const { error: profileError } = await supabase
    .from('profiles')
    .upsert({ id: data.user.id, is_profile_configured: false },
            { onConflict: 'id', ignoreDuplicates: true });

  // Logout agar user kembali ke form Login.
  const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' });
  if (profileError) throw new Error(`Akun dibuat, tetapi profil gagal disimpan: ${profileError.message}. Coba login.`);
  if (signOutError) throw signOutError;
}

function translateError({ message = '' }) {
  if (message.includes('Invalid login credentials')) return 'Email atau password salah.';
  if (message.includes('Email not confirmed')) return 'Email belum dikonfirmasi. Cek inbox kamu.';
  if (message.includes('already registered')) return 'Email sudah terdaftar. Silakan login.';
  return message || 'Terjadi kesalahan. Coba lagi.';
}