# CyberPath // RPG Career Path & Academic Quest Tracker

Aplikasi web manajemen progres karier dan tugas perkuliahan berbasis gamifikasi dengan tema **Futuristic Cyberpunk**, mengadaptasi alur kurikulum **roadmap.sh** untuk membantu mahasiswa Informatika memetakan jalur karier secara terstruktur.

## Fitur Utama
- **Authentication & Onboarding:** Sistem registrasi dan login menggunakan Supabase Auth serta konfigurasi profil awal (unggah *avatar* kustom atau gunakan *default avatar* berbasis gender, serta pemilihan *Career Role*).
- **3 Jalur Karier (Career Roles):**
  - *Cyber Security Analyst*
  - *Full-Stack Web Developer*
  - *AI & Data Engineer*
- **RPG Quest System:**
  - **Daily Quest:** Rutinitas belajar harian yang di-*generate* otomatis sesuai tahapan *roadmap* aktif (dilengkapi mekanisme *Lazy Daily Reset* tiap pergantian hari) serta dukungan rutinitas kustom.
  - **Main Quest:** *Milestone* pembelajaran bertingkat dari kurikulum `roadmap.sh` yang terbuka secara berurutan setelah tahap sebelumnya selesai, beserta target tugas kuliah mandiri.
  - **Special Quest:** Pencatatan tantangan dan portofolio untuk kategori **Project**, **Lomba**, dan **Seminar & Workshop**.
- **6-Axis Spider Chart:** Visualisasi statistik perkembangan karakter secara *real-time* menggunakan Chart.js yang mencakup 2 *Hard Skill* sesuai *Role*, *Soft Skill & Konsistensi*, *Project*, *Lomba*, serta *Seminar & Workshop*.
- **Cyber Shop & Unlockables:** Sistem penukaran mata uang *Core* (dengan syarat *Level* minimum) untuk membuka *Title* profil dan fitur sakelar **Dark / Light Cyberpunk Mode**.

## Tech Stack
- **Frontend:** Vite, Vanilla JavaScript (ES Modules), Tailwind CSS v4, Chart.js
- **Backend & Database:** Supabase (PostgreSQL, Authentication, Storage)
- **Deployment:** Vercel

## Struktur Direktori
```text
career-tracker/
├── public/
│   └── assets/avatars/     # Aset avatar default (Male & Female)
├── src/
│   ├── lib/
│   │   ├── supabase.js     # Inisialisasi koneksi Supabase Client
│   │   └── roadmapSeed.js  # Kurikulum tahapan belajar 3 Career Roles
│   ├── pages/
│   │   ├── auth.js         # Halaman Login & Register
│   │   ├── setup.js        # Konfigurasi profil & karakter awal
│   │   ├── profile.js      # Dashboard profil & 6-Axis Spider Chart
│   │   ├── quest.js        # Manajemen Daily, Main, dan Special Quest
│   │   └── shop.js         # Katalog pembelian Title & fitur tema
│   ├── main.js             # Entry point & navigasi aplikasi
│   └── style.css           # Konfigurasi Tailwind CSS & tema Cyberpunk
├── CLAUDE.md               # Spesifikasi arsitektur untuk AI-assisted dev
├── index.html
└── vite.config.js