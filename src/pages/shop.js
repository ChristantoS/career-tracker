import { supabase } from '../lib/supabase.js';
import { applyTheme } from '../lib/theme.js';
import { askConfirm } from '../lib/dialog.js';
import coreIcon from '../assets/core.png';
import expIcon from '../assets/exp.png';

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
    <div class="hud-shop">
      <div class="flex items-center justify-between">
        <p class="flex items-center gap-3 text-3xl text-[#FBBF24]"><img src="${coreIcon}" alt="Core" class="size-12"><span data-core></span></p>
        <img data-xp src="${expIcon}" alt="EXP" class="size-12">
      </div>
      <p data-msg role="status" class="text-sm"></p>
      <div class="hud-panel"><div data-items class="hud-scroll grid grid-cols-1 md:grid-cols-2 gap-5 content-start"></div></div>
    </div>`;
  const $ = (name) => container.querySelector(`[data-${name}]`);
  const say = (text, isError = false) => {
    $('msg').textContent = text;
    $('msg').style.color = isError ? '#f87171' : '';
  };
  const svg = (body) => `<svg viewBox="0 0 48 48" width="56" height="56" fill="currentColor" aria-hidden="true">${body}</svg>`;
  const ICONS = {
    theme: svg('<path d="M17 6a12 12 0 1 0 11 17A10 10 0 0 1 17 6Z"/><circle cx="33" cy="33" r="9" fill="#00F0FF"/><circle cx="33" cy="33" r="4" fill="#090D16"/>'),
    medal: svg('<path d="M6 4h10l8 9 8-9h10L24 23Z"/><circle cx="24" cy="33" r="12"/>'),
    lock: svg('<path d="M12 21v-6a12 12 0 0 1 24 0v6h4v23H8V21Zm6 0h12v-6a6 6 0 0 0-12 0Z"/>'),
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
    $('xp').title = `${profile.exp} EXP · Level ${profile.level}`;
    const themeButton = document.querySelector('#theme');
    if (themeButton) themeButton.disabled = !profile.has_theme_toggle;

    $('items').replaceChildren(...items.map((item) => {
      const has = owned.has(item.id);
      const isTheme = item.item_type === 'THEME_TOGGLE';
      const locked = !has && profile.level < item.min_level;
      const status = has ? 'Dimiliki' : locked ? 'Level kurang'
        : profile.core < item.price_core ? 'Core kurang' : 'Beli';
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'shop-card';
      card.disabled = status !== 'Beli';
      card.innerHTML = `
        <span class="shop-icon ${!isTheme && locked ? 'locked' : ''}">${ICONS[isTheme ? 'theme' : locked ? 'lock' : 'medal']}</span>
        <span class="min-w-0">
          <span data-name class="block text-xl break-words"></span>
          <span class="flex flex-wrap items-center gap-1 text-xs">
            <img src="${coreIcon}" alt="Harga" class="size-8"><span class="text-[#FBBF24]">${Number(item.price_core)}</span>
            <img src="${expIcon}" alt="Syarat" class="size-8"><span class="text-[#00F0FF]">Lv ${Number(item.min_level)}</span>
          </span>
          <span class="block text-xs text-[#94A3B8]">${status}</span>
        </span>`;
      card.querySelector('[data-name]').textContent = isTheme ? item.name : `Title: ${item.name}`;
      card.addEventListener('click', async () => {
        if (!await askConfirm(`Beli ${item.name} seharga ${item.price_core} Core?`, 'Beli')) return;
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
      return card;
    }));
  }

  try { await draw(); } catch (error) { say(`Gagal memuat Shop: ${error.message}`, true); }
}