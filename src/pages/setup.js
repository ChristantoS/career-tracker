import { supabase } from '../lib/supabase.js';

const ROLES = ['Cyber Security Analyst', 'Full-Stack Web Developer', 'AI & Data Engineer'];
const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const MAX_SIZE = 2 * 1024 * 1024;
const FIELD = 'w-full bg-[#090D16] border border-[#00F0FF]/40 px-3 py-2 text-slate-100 focus:outline-2 focus:outline-[#00F0FF]';

export function renderSetup(root, { user, onComplete, onLogout }) {
  root.innerHTML = `
    <main class="min-h-screen grid place-items-center p-4">
      <section class="w-full max-w-md border-l-4 border-[#00F0FF] bg-slate-900/60 p-6 space-y-4">
        <h1 class="text-2xl font-bold text-[#00F0FF]">Konfigurasi profil</h1>
        <p id="alert" role="alert" class="hidden border border-red-500 bg-red-500/10 text-red-400 p-3 text-sm"></p>
        <form id="setup-form" class="space-y-4">
          <label class="block text-sm">Nickname
            <input name="nickname" required maxlength="24" class="${FIELD}">
          </label>
          <label class="block text-sm">Gender
            <select name="gender" required class="${FIELD}">
              <option value="">Pilih gender</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
            </select>
          </label>
          <label class="block text-sm">Role
            <select name="selected_role" required class="${FIELD}">
              <option value="">Pilih role</option>
              ${ROLES.map((role) => `<option>${role}</option>`).join('')}
            </select>
          </label>
          <label class="block text-sm">Foto (opsional; PNG, JPG, WEBP, maks. 2 MB)
            <input name="avatar" type="file" accept="${Object.keys(IMAGE_TYPES).join(',')}" class="${FIELD}">
          </label>
          <button class="w-full bg-[#00F0FF] text-[#090D16] font-bold py-2 disabled:opacity-50">Simpan profil</button>
        </form>
        <button id="logout" type="button" class="text-sm underline text-[#FF0055]">Logout</button>
      </section>
    </main>`;

  const form = root.querySelector('#setup-form');
  const submit = form.querySelector('button');
  const alertBox = root.querySelector('#alert');
  root.querySelector('#logout').addEventListener('click', onLogout);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    alertBox.classList.add('hidden');
    submit.disabled = true;
    submit.textContent = 'Menyimpan...';

    try {
      const { elements } = form;
      const nickname = elements.nickname.value.trim();
      const gender = elements.gender.value;
      const selected_role = elements.selected_role.value;
      if (!nickname) throw new Error('Nickname tidak boleh kosong.');

      const file = elements.avatar.files[0];
      const avatar_url = file
        ? await uploadAvatar(user.id, file)
        : `/assets/avatars/default-${gender.toLowerCase()}.png`;

      const { data, error } = await supabase
        .from('profiles')
        .update({ nickname, gender, selected_role, avatar_url, is_profile_configured: true })
        .eq('id', user.id)
        .select()
        .single();
      if (error) throw error;

      onComplete(data);
    } catch (error) {
      alertBox.textContent = `Gagal menyimpan: ${error.message}`;
      alertBox.classList.remove('hidden');
      submit.disabled = false;
      submit.textContent = 'Simpan profil';
    }
  });
}

export async function uploadAvatar(userId, file) {
  const extension = IMAGE_TYPES[file.type];
  if (!extension) throw new Error('Format foto harus PNG, JPG, atau WEBP.');
  if (file.size > MAX_SIZE) throw new Error('Ukuran foto maksimal 2 MB.');

  const path = `${userId}/avatar.${extension}`;
  const bucket = supabase.storage.from('avatars');
  const { error } = await bucket.upload(path, file, { upsert: true, contentType: file.type });
  if (error) throw error;

  // Query string mencegah browser memakai foto lama dari cache.
  return `${bucket.getPublicUrl(path).data.publicUrl}?v=${Date.now()}`;
}