import { supabase } from '../lib/supabase.js';

const AXES = ['HARD_1', 'HARD_2', 'SOFT', 'PROJECT', 'LOMBA', 'SEMINAR'];
const STATUS = ['NOT_STARTED', 'ON_PROGRESS', 'COMPLETED'];
const REWARD = { DAILY: [20, 5], MAIN: [80, 30], SPECIAL: [50, 20] };
const FIELD = 'bg-[#090D16] border border-[#00F0FF]/40 px-2 py-1';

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
  container.innerHTML = `
    <div class="mx-auto max-w-4xl space-y-4">
      <p data-msg role="status" class="border border-[#00F0FF]/50 p-2 text-sm">Memuat quest...</p>
      <form data-form class="flex flex-wrap gap-2 border border-[#00F0FF]/40 p-3">
        <input name="title" required maxlength="80" placeholder="Judul quest" aria-label="Judul" class="${FIELD} grow">
        <select name="type" aria-label="Kategori" class="${FIELD}">${options(Object.keys(REWARD))}</select>
        <select name="axis" aria-label="Stat" class="${FIELD}">${options(AXES)}</select>
        <input name="deadline" type="date" min="${localDate()}" aria-label="Deadline" class="${FIELD}">
        <label class="text-sm self-center"><input name="template" type="checkbox"> Ulangi harian (khusus DAILY)</label>
        <button class="bg-[#00F0FF] text-[#090D16] font-bold px-3">Tambah</button>
      </form>
      <div data-lists class="space-y-4"></div>
    </div>`;
  const msg = container.querySelector('[data-msg]');
  const lists = container.querySelector('[data-lists]');
  const form = container.querySelector('[data-form]');

  const say = (text, isError = false) => {
    msg.textContent = text;
    msg.hidden = !text;
    msg.style.color = isError ? '#f87171' : '';
  };

  const run = async (action, success = '') => {
    container.inert = true; // cegah klik ganda
    try {
      await action();
      await draw();
      say(success);
    } catch (error) {
      await draw().catch(() => {});
      say(`Gagal: ${error.message}`, true);
    } finally {
      container.inert = false;
    }
  };

  const button = (label, onClick) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = label;
    el.className = 'text-[#FF0055] border border-[#FF0055] px-2';
    el.addEventListener('click', onClick);
    return el;
  };

  const section = (heading, rows) => {
    const el = document.createElement('section');
    el.innerHTML = `<h2 class="font-bold text-[#00F0FF]">${heading}</h2>`;
    el.append(...rows);
    if (!rows.length) el.append('Belum ada data.');
    lists.append(el);
  };

  const row = (text, ...controls) => {
    const el = document.createElement('div');
    el.className = 'flex flex-wrap items-center gap-2 border-b border-slate-700 py-2';
    const label = document.createElement('span');
    label.className = 'grow';
    label.textContent = text;
    el.append(label, ...controls);
    return el;
  };

  const complete = async (quest) => {
    // Hanya berhasil jika quest belum COMPLETED, jadi tidak bisa diklaim dua kali.
    const locked = must(await supabase.from('quests').update({ status: 'COMPLETED' })
      .eq('id', quest.id).neq('status', 'COMPLETED').select());
    if (!locked.length) throw new Error('Quest sudah diklaim.');
    try {
      Object.assign(profile, await grantReward(user.id, quest));
    } catch (error) {
      await supabase.from('quests').update({ status: quest.status }).eq('id', quest.id);
      throw error;
    }
    // Jika gagal di sini, ensureMain mencoba lagi saat tab dibuka.
    if (quest.quest_type === 'MAIN' && quest.roadmap_node_id) await ensureMain(user.id, profile.selected_role);
  };

  const questRow = (quest) => {
    const select = document.createElement('select');
    select.className = FIELD;
    select.ariaLabel = `Status ${quest.title}`;
    select.innerHTML = options(STATUS);
    select.value = quest.status;
    select.disabled = quest.status === 'COMPLETED';
    select.addEventListener('change', () => run(
      async () => select.value === 'COMPLETED' ? complete(quest)
        : must(await supabase.from('quests').update({ status: select.value })
          .eq('id', quest.id).neq('status', 'COMPLETED')),
      select.value === 'COMPLETED' ? `+${quest.exp_reward} EXP, +${quest.core_reward} Core` : ''));
    const remove = button('Hapus', () => window.confirm(`Hapus "${quest.title}"?`)
      && run(async () => must(await supabase.from('quests').delete().eq('id', quest.id))));
    const due = quest.deadline ? ` · s.d. ${quest.deadline}` : '';
    return row(`${quest.title} [${quest.stat_axis}] · ${quest.exp_reward} EXP / ${quest.core_reward} Core${due}`, select, remove);
  };

  async function draw() {
    const quests = must(await supabase.from('quests').select('*').eq('user_id', user.id)
      .or(`quest_type.neq.DAILY,deadline.eq.${localDate()}`).order('deadline'));
    const templates = must(await supabase.from('daily_templates').select('*').eq('user_id', user.id));
    lists.replaceChildren();
    for (const type of Object.keys(REWARD)) {
      section(type, quests.filter((q) => q.quest_type === type).map(questRow));
    }
    section('Template harian', templates.map((t) => row(`${t.title} [${t.stat_axis}]`,
      button('Hapus template', () => run(async () =>
        must(await supabase.from('daily_templates').delete().eq('id', t.id)))))));
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const { title, type, axis, deadline, template } = form.elements;
    const [exp_reward, core_reward] = REWARD[type.value];
    const base = { title: title.value.trim(), stat_axis: axis.value, exp_reward, core_reward };
    if (!base.title) return say('Judul tidak boleh kosong.', true);
    run(async () => {
      if (type.value === 'DAILY' && template.checked) {
        must(await supabase.from('daily_templates').insert({ user_id: user.id, ...base }));
      }
      const quest = type.value === 'DAILY' ? dailyRow(user.id, base) : {
        user_id: user.id, quest_type: type.value, status: 'NOT_STARTED', is_custom: true,
        deadline: deadline.value || null, ...base,
      };
      must(await supabase.from('quests').insert(quest));
      form.reset();
    }, 'Quest ditambahkan.');
  });

  await run(async () => {
    await ensureMain(user.id, profile.selected_role);
    await dailyReset(user.id, profile);
  });
}