import { supabase } from '../lib/supabase.js';
import { uploadAvatar } from './setup.js';

const DEFAULT_TITLE = 'Novice Initiate';
const HARD_LABELS = {
  'Cyber Security Analyst': ['Network Security', 'Threat Analysis'],
  'Full-Stack Web Developer': ['Frontend', 'Backend'],
  'AI & Data Engineer': ['Machine Learning', 'Data Engineering'],
};
const AXES = ['HARD_1', 'HARD_2', 'SOFT', 'PROJECT', 'LOMBA', 'SEMINAR'];
const PANEL = 'border border-[#00F0FF]/40 bg-slate-900/60 p-5';

export async function renderProfile(container, { user, profile }) {
  container.innerHTML = `
    <div class="mx-auto max-w-5xl grid gap-4 lg:grid-cols-2 items-start">
      <p data-alert role="alert" class="hidden lg:col-span-2 border p-3 text-sm"></p>

      <section class="${PANEL} border-l-4 border-l-[#FF0055] space-y-4">
        <div class="flex flex-wrap gap-4 items-center">
          <img data-avatar alt="Avatar" class="size-28 object-cover border-2 border-[#00F0FF] shadow-[0_0_16px_#00F0FF66]">
          <div class="min-w-0">
            <h1 data-nickname class="text-2xl font-bold text-[#00F0FF] break-words"></h1>
            <p data-title class="text-[#FF0055]"></p>
            <p data-role class="text-sm text-slate-400"></p>
          </div>
        </div>
        <label class="inline-block cursor-pointer border border-[#00F0FF] px-3 py-1 text-sm text-[#00F0FF] focus-within:outline-2">
          <span data-upload-text>Ganti avatar</span>
          <input data-file type="file" accept="image/png,image/jpeg,image/webp" class="sr-only">
        </label>

        <div>
          <div class="flex justify-between text-sm">
            <span data-level></span><span data-exp></span>
          </div>
          <div data-bar role="progressbar" aria-label="Progres EXP" aria-valuemin="0" class="h-3 mt-1 border border-[#00F0FF]/60">
            <div data-fill class="h-full bg-[#00F0FF] shadow-[0_0_10px_#00F0FF]"></div>
          </div>
        </div>
        <p class="text-lg">Core: <strong data-core class="text-[#FF0055]"></strong></p>

        <label class="block text-sm">Title aktif
          <select data-titles disabled class="mt-1 w-full bg-[#090D16] border border-[#00F0FF]/40 px-3 py-2"></select>
        </label>
      </section>

      <section class="${PANEL}">
        <h2 class="font-bold text-[#00F0FF]">Stat karakter</h2>
        <div data-radar><p role="status" class="text-sm">Memuat stat...</p></div>
      </section>
    </div>`;

  const $ = (name) => container.querySelector(`[data-${name}]`);

  const showAlert = (message, type = 'error') => {
    const box = $('alert');
    box.textContent = message;
    box.className = `lg:col-span-2 border p-3 text-sm ${
      type === 'error' ? 'border-red-500 bg-red-500/10 text-red-400'
                       : 'border-[#00F0FF] bg-[#00F0FF]/10 text-[#00F0FF]'}`;
  };

  const paintCard = () => {
    const level = profile.level ?? 1;
    const exp = profile.exp ?? 0;
    const target = level * 100;
    $('avatar').src = profile.avatar_url
      || `/assets/avatars/default-${(profile.gender || 'Male').toLowerCase()}.png`;
    $('nickname').textContent = profile.nickname;
    $('title').textContent = profile.active_title || DEFAULT_TITLE;
    $('role').textContent = profile.selected_role;
    $('level').textContent = `Level ${level}`;
    $('exp').textContent = `${exp} / ${target} EXP`;
    $('core').textContent = profile.core ?? 0;
    $('fill').style.width = `${Math.min(100, (exp / target) * 100)}%`;
    $('bar').setAttribute('aria-valuemax', target);
    $('bar').setAttribute('aria-valuenow', exp);
  };

  const saveProfile = async (changes) => {
    const { data, error } = await supabase
      .from('profiles').update(changes).eq('id', user.id).select().single();
    if (error) throw error;
    Object.assign(profile, data);
    paintCard();
  };

  paintCard();

  $('file').addEventListener('change', async (event) => {
    const input = event.target;
    const file = input.files[0];
    if (!file) return;
    input.disabled = true;
    $('upload-text').textContent = 'Mengunggah...';
    try {
      await saveProfile({ avatar_url: await uploadAvatar(user.id, file) });
      showAlert('Avatar diperbarui.', 'success');
    } catch (error) {
      showAlert(`Gagal mengganti avatar: ${error.message}`);
    } finally {
      input.value = '';
      input.disabled = false;
      $('upload-text').textContent = 'Ganti avatar';
    }
  });

  $('titles').addEventListener('change', async (event) => {
    const select = event.target;
    select.disabled = true;
    try {
      await saveProfile({ active_title: select.value });
      showAlert('Title diperbarui.', 'success');
    } catch (error) {
      select.value = profile.active_title || DEFAULT_TITLE;
      showAlert(`Gagal mengganti title: ${error.message}`);
    } finally {
      select.disabled = false;
    }
  });

  const loadTitles = async () => {
    const { data, error } = await supabase
      .from('user_inventory')
      .select('shop_items!inner(name, item_type)')
      .eq('user_id', user.id)
      .eq('shop_items.item_type', 'TITLE');
    if (error) return showAlert(`Gagal memuat title: ${error.message}`);

    const titles = new Set([DEFAULT_TITLE, ...data.map((row) => row.shop_items.name)]);
    const select = $('titles');
    select.replaceChildren(...[...titles].map((title) => new Option(title, title)));
    select.value = titles.has(profile.active_title) ? profile.active_title : DEFAULT_TITLE;
    select.disabled = false;
  };

  const loadStats = async () => {
    // head + count: hitung di server, tidak terkena batas 1000 baris.
    const results = await Promise.all(AXES.map((axis) =>
      supabase.from('quests')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('status', 'COMPLETED')
        .eq('stat_axis', axis)));

    const failed = results.find((result) => result.error);
    if (failed) {
      $('radar').textContent = 'Stat tidak bisa dimuat. Buka ulang tab Profile.';
      return showAlert(`Gagal memuat stat: ${failed.error.message || 'cek koneksi atau policy quests'}`);
    }

    const [hard1, hard2] = HARD_LABELS[profile.selected_role] ?? ['Hard Skill 1', 'Hard Skill 2'];
    const labels = [hard1, hard2, 'Soft Skill', 'Project', 'Lomba', 'Seminar'];
    $('radar').innerHTML = radarSvg(labels, results.map((result) => result.count ?? 0));
  };

  await Promise.all([loadTitles(), loadStats()]);
}

// Label berasal dari konstanta di file ini, jadi aman untuk innerHTML.
function radarSvg(labels, values) {
  const max = Math.max(5, Math.ceil(Math.max(...values) / 5) * 5);
  const point = (index, radius) => {
    const angle = (Math.PI / 3) * index - Math.PI / 2;
    return [240 + radius * Math.cos(angle), 170 + radius * Math.sin(angle)];
  };
  const polygon = (radiusOf) => labels.map((_, i) => point(i, radiusOf(i)).join(',')).join(' ');

  const grid = [0.2, 0.4, 0.6, 0.8, 1].map((step) =>
    `<polygon points="${polygon(() => 110 * step)}" fill="none" stroke="#00F0FF" stroke-opacity="0.25"/>`).join('');

  const spokes = labels.map((label, i) => {
    const [x, y] = point(i, 110);
    const [textX, textY] = point(i, 132);
    const anchor = Math.abs(textX - 240) < 1 ? 'middle' : textX > 240 ? 'start' : 'end';
    return `<line x1="240" y1="170" x2="${x}" y2="${y}" stroke="#00F0FF" stroke-opacity="0.25"/>
      <text x="${textX}" y="${textY}" text-anchor="${anchor}" dominant-baseline="middle"
        font-size="12" fill="#e2e8f0">${label} (${values[i]})</text>`;
  }).join('');

  const radius = (i) => (values[i] / max) * 110;
  const dots = values.map((_, i) => {
    const [x, y] = point(i, radius(i));
    return `<circle cx="${x}" cy="${y}" r="4" fill="#FF0055"/>`;
  }).join('');

  return `
    <svg viewBox="0 0 480 340" class="w-full h-auto font-mono" role="img"
      aria-label="Grafik radar: ${labels.map((label, i) => `${label} ${values[i]}`).join(', ')}">
      ${grid}${spokes}
      <polygon points="${polygon(radius)}" fill="#00F0FF" fill-opacity="0.18"
        stroke="#00F0FF" stroke-width="2" style="filter: drop-shadow(0 0 6px #00F0FF)"/>
      ${dots}
    </svg>
    <p class="text-xs text-slate-400">1 poin per quest selesai. Skala maksimum: ${max}.</p>`;
}