import { supabase } from '../lib/supabase.js';

const INPUT = 'w-full bg-transparent border border-[#00F0FF]/40 px-3 py-2 text-slate-100 focus:outline-2 focus:outline-[#00F0FF]';

export function renderAuth(root, { onLogin, mode = 'login', notice = '' }) {
  const isLogin = mode === 'login';
  root.innerHTML = `
    <main class="min-h-screen grid place-items-center p-4">
      <section class="w-full max-w-sm border-l-4 border-[#FF0055] bg-slate-900/60 p-6 space-y-4">
        <h1 class="text-2xl font-bold text-[#00F0FF]">${isLogin ? 'Login' : 'Register'}</h1>
        <p id="alert" role="alert" class="hidden border p-3 text-sm"></p>
        <form id="auth-form" class="space-y-3">
          <label class="block text-sm">Email
            <input name="email" type="email" required autocomplete="email" class="${INPUT}">
          </label>
          <label class="block text-sm">Password
            <input name="password" type="password" required minlength="6"
              autocomplete="${isLogin ? 'current-password' : 'new-password'}" class="${INPUT}">
          </label>
          <button class="w-full bg-[#00F0FF] text-[#090D16] font-bold py-2 disabled:opacity-50">
            ${isLogin ? 'Login' : 'Buat akun'}
          </button>
        </form>
        <button id="switch" type="button" class="text-sm underline text-[#00F0FF]">
          ${isLogin ? 'Belum punya akun? Register' : 'Sudah punya akun? Login'}
        </button>
      </section>
    </main>`;

  const form = root.querySelector('#auth-form');
  const submit = form.querySelector('button');
  const alertBox = root.querySelector('#alert');

  const showAlert = (message, type = 'error') => {
    alertBox.textContent = message;
    alertBox.className = `border p-3 text-sm ${
      type === 'error' ? 'border-red-500 bg-red-500/10 text-red-400'
                       : 'border-[#00F0FF] bg-[#00F0FF]/10 text-[#00F0FF]'}`;
  };
  if (notice) showAlert(notice, 'success');

  root.querySelector('#switch').addEventListener('click', () =>
    renderAuth(root, { onLogin, mode: isLogin ? 'register' : 'login' }));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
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