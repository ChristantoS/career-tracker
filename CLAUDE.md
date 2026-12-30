# Project Context: Cyberpunk Career Path & RPG Quest Tracker

## Tech Stack & Folder Structure
- **Frontend:** Vite, Vanilla JavaScript (ES Modules), Tailwind CSS v4 (`@tailwindcss/vite`), Chart.js
- **Backend & DB:** Supabase (Auth, PostgreSQL, Storage bucket `avatars`)
- **Files:**
  - `index.html`, `src/main.js`, `src/style.css`
  - `src/lib/supabase.js` (exports `supabase` client)
  - `src/lib/roadmapSeed.js` (curated roadmap.sh stages for 3 roles)
  - `src/pages/auth.js`, `src/pages/setup.js`, `src/pages/profile.js`, `src/pages/quest.js`, `src/pages/shop.js`
  - `public/assets/avatars/default-male.png`, `public/assets/avatars/default-female.png`

## Theme & Domain Rules
- **Visual Theme:** Futuristic Cyberpunk. Default Dark Mode (`#090D16` bg, `#00F0FF` cyan neon, `#FF0055` crimson accent, monospace typography). Light Mode is locked until purchased in Shop and persisted in `localStorage`.
- **Fixed 3 Roles:** `Cyber Security Analyst`, `Full-Stack Web Developer`, `AI & Data Engineer`.
- **6-Axis Spider Chart:** `HARD_1` (Role Hard Skill 1), `HARD_2` (Role Hard Skill 2), `SOFT` (Daily consistency), `PROJECT`, `LOMBA`, `SEMINAR`.

## Supabase PostgreSQL Schema
1. `profiles` (`id` UUID PK, `nickname` TEXT, `gender` 'Male'|'Female', `selected_role` TEXT, `avatar_url` TEXT, `exp` INT default 0, `level` INT default 1, `core` INT default 0, `active_title` TEXT, `has_theme_toggle` BOOL default false, `is_profile_configured` BOOL default false, `last_daily_reset` DATE)
2. `roadmap_nodes` (`id` SERIAL PK, `role_name` TEXT, `stage_order` INT, `title` TEXT, `stat_axis` TEXT, `default_daily_task` TEXT, `duration_days` INT, `exp_reward` INT, `core_reward` INT)
3. `quests` (`id` UUID PK, `user_id` UUID FK, `roadmap_node_id` INT FK nullable, `quest_type` 'DAILY'|'MAIN'|'SPECIAL', `stat_axis` 'HARD_1'|'HARD_2'|'SOFT'|'PROJECT'|'LOMBA'|'SEMINAR', `title` TEXT, `status` 'NOT_STARTED'|'ON_PROGRESS'|'COMPLETED', `duration_text` TEXT, `deadline` DATE, `exp_reward` INT, `core_reward` INT, `is_custom` BOOL)
4. `daily_templates` (`id` UUID PK, `user_id` UUID FK, `title` TEXT, `stat_axis` TEXT, `exp_reward` INT, `core_reward` INT)
5. `shop_items` (`id` SERIAL PK, `name` TEXT, `item_type` 'TITLE'|'THEME_TOGGLE', `min_level` INT, `price_core` INT)
6. `user_inventory` (`id` UUID PK, `user_id` UUID FK, `shop_item_id` INT FK, `purchased_at` TIMESTAMPTZ)

## Critical Business Logic
1. **Auth:** Failed login must stay on Login screen with an error alert (never redirect to Register). After login, check `is_profile_configured`: if `false`, route to `setup.js`; if `true`, route to main navbar (`Profile` | `Quest` | `Shop`).
2. 2. **Lazy Daily Reset:** On loading `quest.js`, compare today's date with `profiles.last_daily_reset`. If different, delete ONLY unfinished `DAILY` quests (`status != 'COMPLETED'`), keep `COMPLETED` ones as Spider Chart history, regenerate new `DAILY` quests for today (`NOT_STARTED`) from active `roadmap_nodes` and `daily_templates`, and update `last_daily_reset`. Only render `DAILY` quests with today's `deadline` in the UI.
3. **Quest Completion & Deletion:** Changing status to `COMPLETED` locks the quest from further edits/re-claims, adds `exp` and `core` to `profiles`, levels up via `while (exp >= level * 100)`, and unlocks the next `roadmap_nodes` stage if it was a roadmap `MAIN` quest. Deleting a quest removes only that individual row in `quests`.

## Strict AI Execution Rules
- Briefly explain the data flow before writing code.
- Output clean, modular ES module code mapped strictly to the target file requested.
- When fixing bugs or modifying existing code, output ONLY the changed function/block and specify where to insert it—never rewrite an entire file unnecessarily.
- Always handle Supabase errors gracefully with clear UI alerts.