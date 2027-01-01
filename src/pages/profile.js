import Chart from 'chart.js/auto';
import coreIcon from '../assets/core.png';
import expIcon from '../assets/exp.png';
import { supabase } from '../lib/supabase.js';
import { uploadAvatar } from './setup.js';

const DEFAULT_TITLE = 'Novice Initiate';
const HARD_LABELS = {
  'Cyber Security Analyst': ['Network Security', 'Threat Analysis'],
  'Full-Stack Web Developer': ['Frontend', 'Backend'],
  'AI & Data Engineer': ['Machine Learning', 'Data Engineering'],
};
const AXES = ['HARD_1', 'HARD_2', 'SOFT', 'PROJECT', 'LOMBA', 'SEMINAR'];
let radarChart;

export async function renderProfile(container, { user, profile }) {
  radarChart?.destroy();
  container.innerHTML = `
    <div class="hud-profile">
      <p data-alert role="alert" class="hidden"></p>

      <section class="min-w-0">
        <div class="flex items-center gap-4">
          <img data-avatar alt="Avatar" class="hud-avatar">
          <div class="min-w-0 break-words">
            <h1 data-nickname class="text-3xl text-[#00F0FF]"></h1>
            <p data-title class="text-lg text-[#FF0055]"></p>
            <p data-role class="text-lg text-[#94A3B8]"></p>
          </div>
        </div>
        <div class="flex flex-wrap gap-5 mt-4">
          <button type="button" data-open="avatar" class="hud-btn">Change Avatar</button>
          <button type="button" data-open="title" class="hud-btn">Change Title</button>
        </div>
        <div class="flex items-center gap-3 mt-7">
          <img src="${coreIcon}" alt="Core" class="size-10 object-contain">
          <strong data-core class="text-3xl font-normal text-[#FBBF24]"></strong>
        </div>
        <div class="flex justify-between gap-2 mt-6">
          <span data-level></span><span class="flex items-center gap-2"><img src="${expIcon}" alt="" class="size-7"><span data-exp></span></span>
        </div>
        <div data-bar role="progressbar" aria-label="Progres EXP" aria-valuemin="0" class="h-7 mt-2 p-[3px] border-2 border-[#00F0FF] bg-[#090D16]/80">
          <div data-fill class="h-full bg-[#00F0FF]"></div>
        </div>
      </section>

      <section class="hud-radar">
        <div data-radar class="relative h-full"><p role="status" class="text-sm">Memuat stat...</p></div>
      </section>

      <dialog data-dialog="avatar" class="hud-dialog" aria-label="Change Avatar">
        <h2 class="text-[#00F0FF] mb-3">Change Avatar</h2>
        <label class="hud-btn inline-block">
          <span data-upload-text>Pilih foto</span>
          <input data-file type="file" accept="image/png,image/jpeg,image/webp" class="sr-only">
        </label>
        <p class="text-xs mt-2 text-[#94A3B8]">PNG, JPG, WEBP, maks. 2 MB</p>
        <form method="dialog" class="mt-4 text-right"><button class="hud-btn">Tutup</button></form>
      </dialog>

      <dialog data-dialog="title" class="hud-dialog" aria-label="Change Title">
        <h2 class="text-[#00F0FF] mb-3">Change Title</h2>
        <select data-titles disabled aria-label="Title aktif" class="w-full bg-[#090D16] border border-[#00F0FF] p-2"></select>
        <form method="dialog" class="mt-4 text-right"><button class="hud-btn">Tutup</button></form>
      </dialog>
    </div>`;

  const $ = (name) => container.querySelector(`[data-${name}]`);

  const showAlert = (message, type = 'error') => {
    const box = $('alert');
    box.textContent = message;
    box.className = `md:col-span-2 border p-3 text-sm ${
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

  const dialog = (name) => container.querySelector(`[data-dialog="${name}"]`);
  container.querySelectorAll('[data-open]').forEach((button) =>
    button.addEventListener('click', () => dialog(button.dataset.open).showModal()));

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
      dialog('avatar').close();
      $('upload-text').textContent = 'Pilih foto';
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
      dialog('title').close();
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
    await document.fonts.load('12px Orbitron').catch(() => {});
    if (!container.isConnected) return; // user sudah pindah tab
    radarChart = drawRadar($('radar'), labels, results.map((result) => result.count ?? 0));
  };

  await Promise.all([loadTitles(), loadStats()]);
}

function drawRadar(target, labels, values) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', labels.map((label, i) => `${label} ${values[i]}`).join(', '));
  target.replaceChildren(canvas);
  const grid = { color: 'rgba(0, 240, 255, 0.45)', lineWidth: 2 };

  return new Chart(canvas, {
    type: 'radar',
    data: {
      labels: labels.map((label) => label.split(' ')), // label panjang jadi 2 baris
      datasets: [{
        label: 'Poin', data: values, borderColor: '#00F0FF', borderWidth: 3,
        backgroundColor: 'rgba(0, 240, 255, 0.2)', pointBackgroundColor: '#00F0FF', pointRadius: 4,
      }],
    },
    options: {
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        r: {
          min: 0, suggestedMax: 5, grid, angleLines: grid,
          ticks: { display: false, precision: 0 },
          pointLabels: { color: '#e2e8f0', font: { family: 'Orbitron', size: 10 } },
        },
      },
    },
  });
}