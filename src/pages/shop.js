import { supabase } from '../lib/supabase.js';
import { applyTheme, toggleTheme } from '../lib/theme.js';

const must = ({ data, error }) => { if (error) throw error; return data; };

async function buy(userId, item) {
  const current = must(await supabase.from('profiles').select('core, level').eq('id', userId).single());
  const owned = must(await supabase.from('user_inventory').select('id')
    .eq('user_id', userId).eq('shop_item_id', item.id));
  if (owned.length) throw new Error('Item sudah dimiliki.');
  if (current.level < item.min_level) throw new Error(`Butuh level ${item.min_level}.`);
  if (current.core < item.price_core) throw new Error('Core tidak cukup.');

  const paid = must(await supabase.from('profiles').update({ core: current.core - item.price_core })
    .eq('id', userId).eq('core', current.core).select());
  if (!paid.length) throw new Error('Saldo berubah, coba lagi.');

  const { error } = await supabase.from('user_inventory')
    .insert({ user_id: userId, shop_item_id: item.id });
  if (error) {
    // Kembalikan Core ke saldo terbaru.
    const latest = must(await supabase.from('profiles').select('core').eq('id', userId).single());
    must(await supabase.from('profiles').update({ core: latest.core + item.price_core }).eq('id', userId));
    throw error;
  }
}

export async function renderShop(container, { user, profile }) {
  container.innerHTML = `
    <div class="mx-auto max-w-4xl space-y-4">
      <p class="text-xl">Core: <strong data-core class="text-[#FF0055]"></strong></p>
      <button data-theme-btn hidden class="border border-[#00F0FF] px-3 py-1">Ganti Dark / Light</button>
      <p data-msg role="status" class="text-sm"></p>
      <div data-items class="grid gap-3 sm:grid-cols-2"></div>
    </div>`;
  const $ = (name) => container.querySelector(`[data-${name}]`);
  $('theme-btn').addEventListener('click', () => toggleTheme(user.id));
  const say = (text, isError = false) => {
    $('msg').textContent = text;
    $('msg').style.color = isError ? '#f87171' : '';
  };

  async function draw() {
    const fresh = must(await supabase.from('profiles').select('*').eq('id', user.id).single());
    const items = must(await supabase.from('shop_items').select('*').order('price_core'));
    const inventory = must(await supabase.from('user_inventory').select('shop_item_id').eq('user_id', user.id));
    const owned = new Set(inventory.map((r) => r.shop_item_id));

    // Juga memperbaiki flag jika pembelian tema sebelumnya terputus.
    if (!fresh.has_theme_toggle && items.some((i) => i.item_type === 'THEME_TOGGLE' && owned.has(i.id))) {
      must(await supabase.from('profiles').update({ has_theme_toggle: true }).eq('id', user.id));
      fresh.has_theme_toggle = true;
    }
    Object.assign(profile, fresh);
    applyTheme(user.id, profile.has_theme_toggle);
    $('core').textContent = profile.core;
    $('theme-btn').hidden = !profile.has_theme_toggle;

    $('items').replaceChildren(...items.map((item) => {
      const card = document.createElement('article');
      card.className = 'border border-[#00F0FF]/40 p-4 space-y-2';
      const name = document.createElement('h2');
      name.className = 'font-bold text-[#00F0FF]';
      name.textContent = item.name;
      const info = document.createElement('p');
      info.textContent = `${item.price_core} Core · min. level ${item.min_level}`;
      const action = document.createElement('button');
      action.className = 'border border-[#FF0055] px-3 py-1 disabled:opacity-40';
      action.textContent = owned.has(item.id) ? 'Dimiliki'
        : profile.level < item.min_level ? 'Level kurang'
        : profile.core < item.price_core ? 'Core kurang' : 'Beli';
      action.disabled = action.textContent !== 'Beli';
      action.addEventListener('click', async () => {
        container.inert = true;
        try {
          await buy(user.id, item);
          await draw();
          say(`${item.name} berhasil dibeli.`);
        } catch (error) {
          await draw().catch(() => {});
          say(`Pembelian gagal: ${error.message}`, true);
        } finally {
          container.inert = false;
        }
      });
      card.append(name, info, action);
      return card;
    }));
  }

  try { await draw(); } catch (error) { say(`Gagal memuat Shop: ${error.message}`, true); }
}