import { supabase } from '../lib/supabase.js';
import { askConfirm } from '../lib/dialog.js';
import coreIcon from '../assets/core.png';
import expIcon from '../assets/exp.png';

const AXES = ['HARD_1', 'HARD_2', 'SOFT', 'PROJECT', 'LOMBA', 'SEMINAR'];
const STATUS = ['NOT_STARTED', 'ON_PROGRESS', 'COMPLETED'];
const REWARD = { DAILY: [20, 5], MAIN: [80, 30], SPECIAL: [50, 20] };
const FIELD = 'bg-[#090D16] border border-[#00F0FF]/40 px-2 py-1 w-full';
const COLORS = ['#FF0055', '#FFFF00', '#00FF00'];
const NAMES = ['Belum dikerjakan', 'Sedang dikerjakan', 'Selesai'];
const dateText = (value) => value ? new Date(`${value}T00:00`).toLocaleDateString('id-ID',
  { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : 'Tanpa tenggat';

const must = ({ data, error }) => { if (error) throw error; return data; };
const localDate = (addDays = 0) => {
  const date = new Date();
  date.setDate(date.getDate() + addDays);
  return date.toLocaleDateString('en-CA'); // YYYY-MM-DD, zona waktu user
};

function mainFromNode(userId, node) {
  return {
    user_id: userId, roadmap_node_id: node.id, quest_type: 'MAIN', stat_axis: node.stat_axis,
    title: node.title, status: 'NOT_STARTED', duration_text: `${node.duration_days} hari`,
    deadline: localDate(node.duration_days), exp_reward: node.exp_reward,
    core_reward: node.core_reward, is_custom: false,
  };
}

function dailyRow(userId, { title, stat_axis, exp_reward, core_reward, node_id = null, custom = true }) {
  return {
    user_id: userId, roadmap_node_id: node_id, quest_type: 'DAILY', stat_axis, title,
    status: 'NOT_STARTED', duration_text: '1 hari', deadline: localDate(),
    exp_reward, core_reward, is_custom: custom,
  };
}

// Buat stage berikutnya jika tidak ada MAIN roadmap yang masih aktif.
async function ensureMain(userId, role) {
  const nodes = must(await supabase.from('roadmap_nodes').select('*')
    .eq('role_name', role).order('stage_order'));
  if (!nodes.length) throw new Error('Roadmap kosong. Jalankan seed.sql.');
  const quests = must(await supabase.from('quests').select('roadmap_node_id, status')
    .eq('user_id', userId).eq('quest_type', 'MAIN').in('roadmap_node_id', nodes.map((n) => n.id)));
  if (quests.some((q) => q.status !== 'COMPLETED')) return;

  const done = new Set(quests.map((q) => q.roadmap_node_id));
  const last = Math.max(0, ...nodes.filter((n) => done.has(n.id)).map((n) => n.stage_order));
  const next = nodes.find((n) => n.stage_order > last);
  if (next) must(await supabase.from('quests').insert(mainFromNode(userId, next)));
}

async function dailyReset(userId, profile) {
  const today = localDate();
  const previous = profile.last_daily_reset;
  // Update bersyarat: hanya satu tab yang boleh menjalankan reset hari ini.
  const claimed = must(await supabase.from('profiles').update({ last_daily_reset: today })
    .eq('id', userId).or(`last_daily_reset.is.null,last_daily_reset.neq.${today}`).select());
  if (!claimed.length) return;

  try {
    must(await supabase.from('quests').delete().eq('user_id', userId).eq('quest_type', 'DAILY')
      .neq('status', 'COMPLETED').or(`deadline.is.null,deadline.lt.${today}`));
    const active = must(await supabase.from('quests')
      .select('roadmap_node_id, roadmap_nodes(default_daily_task)')
      .eq('user_id', userId).eq('quest_type', 'MAIN').neq('status', 'COMPLETED')
      .not('roadmap_node_id', 'is', null));
    const templates = must(await supabase.from('daily_templates').select('*').eq('user_id', userId));
    const rows = [
      ...active.map((q) => dailyRow(userId, {
        title: q.roadmap_nodes.default_daily_task, stat_axis: 'SOFT', exp_reward: 20,
        core_reward: 5, node_id: q.roadmap_node_id, custom: false,
      })),
      ...templates.map((t) => dailyRow(userId, t)),
    ];
    if (rows.length) must(await supabase.from('quests').insert(rows));
    profile.last_daily_reset = today;
  } catch (error) {
    await supabase.from('profiles').update({ last_daily_reset: previous }).eq('id', userId);
    throw error;
  }
}

async function grantReward(userId, quest) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = must(await supabase.from('profiles').select('exp, level, core').eq('id', userId).single());
    const exp = current.exp + quest.exp_reward;
    let level = current.level;
    while (exp >= level * 100) level++;
    // Simpan hanya jika saldo belum berubah sejak dibaca.
    const saved = must(await supabase.from('profiles')
      .update({ exp, level, core: current.core + quest.core_reward })
      .eq('id', userId).eq('exp', current.exp).eq('core', current.core).select());
    if (saved.length) return saved[0];
  }
  throw new Error('Saldo sedang berubah, coba lagi.');
}

export async function renderQuest(container, { user, profile }) {
  const options = (list) => list.map((x) => `<option>${x}</option>`).join('');
  let tab = 'DAILY';
  let sort = 'title';
  let quests = [];
  let templates = [];
  container.innerHTML = `
    <div class="hud-panel">
      <div class="quest-tabs">${Object.keys(REWARD).map((t) =>
        `<button type="button" data-type="${t}">${t[0] + t.slice(1).toLowerCase()}</button>`).join('')}</div>
      <div class="flex flex-wrap items-center gap-4 text-sm">
        <span>Filter by:</span>
        <label><input type="radio" name="sort" value="title" checked> Name</label>
        <label><input type="radio" name="sort" value="deadline"> Due Date</label>
        <button type="button" data-create class="pill ml-auto">+ Create Quest</button>
      </div>
      <p data-msg role="status" class="text-sm">Memuat quest...</p>
      <div data-list class="hud-scroll space-y-2"></div>
    </div>
    <dialog class="hud-dialog" aria-label="Create Quest">
      <h2 class="text-[#00F0FF] mb-3">Create Quest</h2>
      <form data-form class="space-y-2">
        <input name="title" required maxlength="80" placeholder="Judul quest" aria-label="Judul" class="${FIELD}">
        <select name="type" aria-label="Kategori" class="${FIELD}">${options(Object.keys(REWARD))}</select>
        <select name="axis" aria-label="Stat" class="${FIELD}">${options(AXES)}</select>
        <input name="deadline" type="date" min="${localDate()}" aria-label="Deadline (selain DAILY)" class="${FIELD}">
        <label class="block text-xs"><input name="template" type="checkbox"> Ulangi harian (khusus DAILY)</label>
        <p data-error role="alert" class="text-sm text-red-400"></p>
        <div class="flex justify-end gap-3">
          <button type="button" data-cancel class="hud-btn">Batal</button>
          <button class="hud-btn hud-danger">Simpan</button>
        </div>
      </form>
    </dialog>`;
  const find = (selector) => container.querySelector(selector);
  const list = find('[data-list]');
  const modal = find('dialog');
  const form = find('[data-form]');
  const say = (text, isError = false) => {
    find('[data-msg]').textContent = text;
    find('[data-msg]').style.color = isError ? '#f87171' : '';
    find('[data-error]').textContent = isError ? text : '';
  };

  const run = async (action, success = '') => {
    container.inert = true; // cegah klik ganda
    try {
      await action();
      await load();
      say(success);
      return true;
    } catch (error) {
      await load().catch(() => {});
      say(`Gagal: ${error.message}`, true);
      return false;
    } finally {
      container.inert = false;
    }
  };

  const complete = async (quest) => {
    const locked = must(await supabase.from('quests').update({ status: 'COMPLETED' })
      .eq('id', quest.id).neq('status', 'COMPLETED').select());
    if (!locked.length) throw new Error('Quest sudah diklaim.');
    try {
      Object.assign(profile, await grantReward(user.id, quest));
    } catch (error) {
      await supabase.from('quests').update({ status: quest.status }).eq('id', quest.id);
      throw error;
    }
    if (quest.quest_type === 'MAIN' && quest.roadmap_node_id) await ensureMain(user.id, profile.selected_role);
  };

  const remove = async (table, item) => {
    if (!await askConfirm(`Hapus "${item.title}"?`)) return;
    await run(async () => must(await supabase.from(table).delete().eq('id', item.id)));
  };

  const trash = (label, onClick) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.ariaLabel = label;
    el.className = 'text-[#FF0055]';
    el.innerHTML = '<svg width="28" height="30" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9 2h6l1 2h5v3H3V4h5ZM5 8h14l-1 14H6Z"/></svg>';
    el.addEventListener('click', onClick);
    return el;
  };

  const card = (quest) => {
    const done = quest.status === 'COMPLETED';
    const el = document.createElement('article');
    el.className = `quest-card ${done ? 'done' : ''}`;
    el.innerHTML = `<div class="grow min-w-0 break-words">
        <h3 class="text-xl"></h3>
        <p class="flex flex-wrap items-center gap-1 text-xs">
          <span>${dateText(quest.deadline)} |</span>
          <img src="${coreIcon}" alt="Core" class="size-5">${Number(quest.core_reward)} &amp;
          <img src="${expIcon}" alt="EXP" class="size-5">${Number(quest.exp_reward)}
        </p>
      </div>`;
    el.querySelector('h3').textContent = quest.title;
    STATUS.forEach((status, i) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'dot';
      dot.title = dot.ariaLabel = NAMES[i];
      dot.ariaPressed = String(quest.status === status);
      dot.style.background = quest.status === status ? COLORS[i] : '#CBD5E1';
      dot.disabled = done;
      dot.addEventListener('click', () => {
        if (quest.status === status) return;
        run(async () => status === 'COMPLETED' ? complete(quest)
          : must(await supabase.from('quests').update({ status })
            .eq('id', quest.id).neq('status', 'COMPLETED')),
        status === 'COMPLETED' ? `+${quest.exp_reward} EXP, +${quest.core_reward} Core` : '');
      });
      el.append(dot);
    });
    el.append(trash(`Hapus ${quest.title}`, () => remove('quests', quest)));
    return el;
  };

  function draw() {
    container.querySelectorAll('[data-type]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.type === tab));
    const shown = quests.filter((q) => q.quest_type === tab)
      .sort((a, b) => (a[sort] ?? '9999').localeCompare(b[sort] ?? '9999'));
    list.replaceChildren(...shown.map(card));
    if (!shown.length) list.append('Belum ada quest.');
    if (tab !== 'DAILY' || !templates.length) return;
    list.append('Template harian');
    for (const template of templates) {
      const row = document.createElement('div');
      row.className = 'quest-card';
      const name = document.createElement('span');
      name.className = 'grow';
      name.textContent = template.title;
      row.append(name, trash(`Hapus template ${template.title}`, () => remove('daily_templates', template)));
      list.append(row);
    }
  }

  async function load() {
    quests = must(await supabase.from('quests').select('*').eq('user_id', user.id)
      .or(`quest_type.neq.DAILY,deadline.eq.${localDate()}`));
    templates = must(await supabase.from('daily_templates').select('*').eq('user_id', user.id));
    draw();
  }

  container.querySelectorAll('[data-type]').forEach((button) => button.addEventListener('click', () => {
    tab = button.dataset.type;
    list.scrollTop = 0;
    draw();
  }));
  container.querySelectorAll('[name="sort"]').forEach((radio) => radio.addEventListener('change', () => {
    sort = radio.value;
    draw();
  }));
  find('[data-create]').addEventListener('click', () => {
    form.reset();
    form.elements.type.value = tab;
    find('[data-error]').textContent = '';
    modal.showModal();
  });
  find('[data-cancel]').addEventListener('click', () => modal.close());

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const { title, type, axis, deadline, template } = form.elements;
    const [exp_reward, core_reward] = REWARD[type.value];
    const base = { title: title.value.trim(), stat_axis: axis.value, exp_reward, core_reward };
    if (!base.title) return say('Judul tidak boleh kosong.', true);
    const saved = await run(async () => {
      if (type.value === 'DAILY' && template.checked) {
        must(await supabase.from('daily_templates').insert({ user_id: user.id, ...base }));
      }
      must(await supabase.from('quests').insert(type.value === 'DAILY' ? dailyRow(user.id, base) : {
        user_id: user.id, quest_type: type.value, status: 'NOT_STARTED', is_custom: true,
        deadline: deadline.value || null, ...base,
      }));
      tab = type.value;
    }, 'Quest ditambahkan.');
    if (saved) modal.close();
  });

  await run(async () => {
    await ensureMain(user.id, profile.selected_role);
    await dailyReset(user.id, profile);
  });
}