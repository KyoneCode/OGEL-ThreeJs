// Landing page copy in English and Indonesian. Every string is plain text (set with textContent).
export const STRINGS = {
  en: {
    'nav.play': 'Play',
    'nav.dev': 'For developers',
    'nav.build': 'Start building',
    'hero.kicker': 'Free for noncommercial use · runs in your browser',
    'hero.title': 'Build it. Share it. Watch it build itself.',
    'hero.lead': 'Snap shiny plastic bricks together in 3D, then turn your build into a short code called a seed. Send it to a friend, or put it on a website as a moving background, like this house.',
    'hero.cta': 'Start building',
    'hero.cta2': 'Put it on my website',
    'play.kicker': 'For kids (and grown-ups)',
    'play.title': 'A box of bricks that never runs out',
    'play.lead': 'No account, nothing to install. It works with a mouse or a finger, on a computer, tablet or phone.',
    'play.s1.t': 'Pick a brick',
    'play.s1.d': 'Bricks, flat plates and ten colors are waiting in the panel.',
    'play.s2.t': 'Drag it on',
    'play.s2.d': 'Drop it on the green plate or on top of another brick. Hold a brick to pick it up again.',
    'play.s3.t': 'Share your seed',
    'play.s3.d': 'Press Share to get your build as a code. Friends paste it in and get your exact build.',
    'play.note': 'Your build saves itself in this browser, so you can come back to it later.',
    'gallery.title': 'Try one of these',
    'gallery.lead': 'Open a build in the builder and make it your own.',
    'gallery.house': 'Modern house',
    'gallery.rocket': 'Rocket',
    'gallery.robot': 'Robot',
    'gallery.open': 'Build on this',
    'dev.kicker': 'For web developers',
    'dev.title': 'Your build as a hero background, in one tag',
    'dev.lead': 'Make a build, copy its seed, and drop the brick-hero web component on any page. It plays the build brick by brick, slowly orbits, and loops if you want.',
    'dev.license': 'Free on any website, commercial ones included, as long as you use the player unmodified. Want to change the code or ship the builder in a product? Get a commercial license.',
    'dev.preview': 'Live preview',
    'dev.sample': 'Build',
    'dev.background': 'Background',
    'dev.bg.studio': 'Studio',
    'dev.bg.transparent': 'Transparent',
    'dev.orbit': 'Orbit speed',
    'dev.angle': 'Camera angle',
    'dev.zoom': 'Zoom',
    'dev.loop': 'Loop',
    'dev.baseplate': 'Baseplate',
    'dev.replay': 'Replay',
    'dev.custom': 'Or paste your own seed',
    'dev.snippet': 'Your snippet',
    'dev.copy': 'Copy',
    'dev.copied': 'Copied!',
    'dev.tab.cdn': 'CDN',
    'dev.tab.npm': 'npm',
    'dev.f1.t': 'Light',
    'dev.f1.d': 'About 8 kB on top of three.js. It only renders while it is on screen.',
    'dev.f2.t': 'Polite',
    'dev.f2.d': 'The page scrolls over it, and visitors who prefer reduced motion see a still build.',
    'dev.f3.t': 'Safe seeds',
    'dev.f3.d': 'Broken or impossible seeds are refused, and huge ones need your opt-in.',
    'dev.f4.t': 'Works anywhere',
    'dev.f4.d': 'A standard web component for plain HTML, React, Vue or Svelte. Strict CSP friendly, TypeScript types included.',
    'seed.title': 'What is a seed?',
    'seed.lead': 'A seed is your whole build packed into one line of text: the plate size, and every brick with its shape, color, position and turn. The same seed always gives the same build.',
    'footer.license': 'License: PolyForm Noncommercial 1.0.0, plus free hero player use on any site',
    'footer.commercial': 'Commercial use? Get a license',
    'footer.note': 'Brick Builder is a fan-made project and is not affiliated with any toy brand.',
    'custom.error': 'That seed does not work: ',
  },
  id: {
    'nav.play': 'Main',
    'nav.dev': 'Untuk developer',
    'nav.build': 'Mulai membangun',
    'hero.kicker': 'Gratis untuk penggunaan nonkomersial · jalan di browser',
    'hero.title': 'Bangun. Bagikan. Lihat dia membangun sendiri.',
    'hero.lead': 'Susun balok plastik mengilap dalam 3D, lalu ubah bangunanmu jadi kode pendek yang disebut seed. Kirim ke teman, atau pasang di website sebagai latar bergerak, seperti rumah ini.',
    'hero.cta': 'Mulai membangun',
    'hero.cta2': 'Pasang di website-ku',
    'play.kicker': 'Untuk anak-anak (dan orang dewasa)',
    'play.title': 'Sekotak balok yang tidak pernah habis',
    'play.lead': 'Tanpa akun, tanpa instal apa pun. Bisa pakai mouse atau jari, di komputer, tablet, atau HP.',
    'play.s1.t': 'Pilih balok',
    'play.s1.d': 'Balok, plate tipis, dan sepuluh warna sudah menunggu di panel.',
    'play.s2.t': 'Tarik ke plate',
    'play.s2.d': 'Taruh di plate hijau atau di atas balok lain. Tahan balok untuk mengangkatnya lagi.',
    'play.s3.t': 'Bagikan seed-mu',
    'play.s3.d': 'Tekan Share untuk mendapat kode bangunanmu. Teman tinggal tempel dan dapat bangunan yang sama persis.',
    'play.note': 'Bangunanmu tersimpan otomatis di browser ini, jadi bisa dilanjutkan nanti.',
    'gallery.title': 'Coba salah satu ini',
    'gallery.lead': 'Buka bangunan di builder dan ubah sesukamu.',
    'gallery.house': 'Rumah modern',
    'gallery.rocket': 'Roket',
    'gallery.robot': 'Robot',
    'gallery.open': 'Lanjutkan membangun',
    'dev.kicker': 'Untuk web developer',
    'dev.title': 'Bangunanmu jadi latar hero, cukup satu tag',
    'dev.lead': 'Buat bangunan, salin seed-nya, lalu pasang web component brick-hero di halaman mana pun. Bangunan diputar balok demi balok, kamera berputar pelan, dan bisa diulang terus.',
    'dev.license': 'Gratis di website apa pun, termasuk website komersial, selama player-nya dipakai tanpa diubah. Mau mengubah kodenya atau memasukkan builder ke produk? Dapatkan lisensi komersial.',
    'dev.preview': 'Pratinjau langsung',
    'dev.sample': 'Bangunan',
    'dev.background': 'Latar',
    'dev.bg.studio': 'Studio',
    'dev.bg.transparent': 'Transparan',
    'dev.orbit': 'Kecepatan putar',
    'dev.angle': 'Sudut kamera',
    'dev.zoom': 'Zoom',
    'dev.loop': 'Ulang',
    'dev.baseplate': 'Baseplate',
    'dev.replay': 'Putar ulang',
    'dev.custom': 'Atau tempel seed-mu sendiri',
    'dev.snippet': 'Snippet kamu',
    'dev.copy': 'Salin',
    'dev.copied': 'Tersalin!',
    'dev.tab.cdn': 'CDN',
    'dev.tab.npm': 'npm',
    'dev.f1.t': 'Ringan',
    'dev.f1.d': 'Sekitar 8 kB di atas three.js. Hanya merender saat terlihat di layar.',
    'dev.f2.t': 'Sopan',
    'dev.f2.d': 'Halaman tetap bisa di-scroll di atasnya, dan pengunjung yang memilih reduced motion melihat bangunan diam.',
    'dev.f3.t': 'Seed aman',
    'dev.f3.d': 'Seed rusak atau mustahil ditolak, dan seed yang sangat besar butuh izin darimu.',
    'dev.f4.t': 'Jalan di mana saja',
    'dev.f4.d': 'Web component standar untuk HTML biasa, React, Vue, atau Svelte. Aman untuk CSP ketat, sudah ada tipe TypeScript.',
    'seed.title': 'Apa itu seed?',
    'seed.lead': 'Seed adalah seluruh bangunanmu yang dipadatkan jadi satu baris teks: ukuran plate, dan setiap balok dengan bentuk, warna, posisi, dan arah putarnya. Seed yang sama selalu menghasilkan bangunan yang sama.',
    'footer.license': 'Lisensi: PolyForm Noncommercial 1.0.0, plus hero player gratis di website apa pun',
    'footer.commercial': 'Untuk penggunaan komersial? Dapatkan lisensi',
    'footer.note': 'Brick Builder adalah proyek buatan penggemar dan tidak berafiliasi dengan merek mainan mana pun.',
    'custom.error': 'Seed itu tidak bisa dipakai: ',
  },
};

const KEY = 'brick-builder:lang';

export function initialLang() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && STRINGS[saved]) return saved;
  } catch { /* storage blocked */ }
  return (navigator.language || '').toLowerCase().startsWith('id') ? 'id' : 'en';
}

export function applyLang(lang) {
  const dict = STRINGS[lang] || STRINGS.en;
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll('[data-i18n]')) {
    const text = dict[el.dataset.i18n];
    if (text != null) el.textContent = text;
  }
  for (const el of document.querySelectorAll('[data-i18n-aria]')) {
    const text = dict[el.dataset.i18nAria];
    if (text != null) el.setAttribute('aria-label', text);
  }
  try { localStorage.setItem(KEY, lang); } catch { /* storage blocked */ }
}

export const t = (lang, key) => (STRINGS[lang] || STRINGS.en)[key] ?? key;
