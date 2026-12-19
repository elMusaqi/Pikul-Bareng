export interface ArchSection {
  id: 'folders' | 'physics' | 'uiflow';
  title: string;
  subtitle: string;
  blocks: {
    heading: string;
    detail: string;
    code?: string;
  }[];
}

export const ARCHITECTURE_DOCS: ArchSection[] = [
  {
    id: 'folders',
    title: '(A) Struktur Folder & Modul Kode Utama',
    subtitle: 'Arsitektur modular TypeScript + Three.js + Express/WebSocket + WebRTC DataChannel yang dioptimalkan untuk browser mobile landscape.',
    blocks: [
      {
        heading: 'Hierarki Direktori Proyek',
        detail: 'Pemisahan tegas antara engine simulasi 3D (tanpa re-render React), layer jaringan low-latency, pipeline avatar selfie, dan overlay HUD sentuh.',
        code: `pikul-bareng-rute-kargo/
├── server.ts                      # Express + Vite + WS Room/Signaling + /api/avatar/analyze-selfie
├── src/
│   ├── types/game.ts              # Kontrak tipe AvatarConfig, CargoProfile, RouteConfig, NetSnapshot
│   ├── data/routes.ts             # 7 rute (4 Musim + 3 Fantasi) & 3 profil muatan fisik
│   ├── audio/soundEngine.ts       # Synthesizer Web Audio prosedural (tanpa aset eksternal 404)
│   ├── net/multiplayerClient.ts   # WebRTC DataChannel P2P + WS fallback + 15s Rejoin Token
│   ├── game/
│   │   ├── chibiBuilder.ts        # Chibi 3D komposit (8-12 bagian PBR, blush, ekspresi CanvasTexture)
│   │   ├── cargoBuilder.ts        # Mesh muatan (Kaca retak bertahap, Kayu panjang, Perabot berat)
│   │   ├── routeGenerator.ts      # Pembangun lintasan deterministik berbasis seed + occlusion tags
│   │   ├── cargoPhysics.ts        # Simulasi kopling 2-titik pegang (tilt, twist, impact, Brace)
│   │   ├── qualityManager.ts      # Dynamic Quality Scaling (FPS monitor & thermal guard mobile)
│   │   └── GameEngine.ts          # Loop 60fps terisolasi, kamera midpoint auto-zoom, occlusion fade
│   └── components/
│       ├── TitleScreen.tsx        # Diorama live 3D + logo SVG + CTA
│       ├── SelfieStudio.tsx       # Kamera selfie + Gemini Vision auto-chibi + preview 360°
│       ├── RoomLobby.tsx          # Room privat 2 pemain (kode/link undangan) + pemilih rute/muatan
│       ├── GameHUD.tsx            # Thumbstick dinamis, tombol Lompat/Stabilkan, drag kamera, quick ping
│       └── ResultModal.tsx        # Evaluasi misi, bintang koordinasi, & replay/ganti rute`,
      },
      {
        heading: 'Pipeline Avatar Selfie-to-3D Chibi',
        detail: 'Foto selfie divalidasi (pencahayaan & posisi wajah), dianalisis server-side via Gemini Vision JSON Schema menjadi parameter AvatarConfig (warna kulit, gaya rambut, bentuk mata/alis, kacamata, senyum), lalu dirender sebagai rig 3D chibi komposit dengan pratinjau 360° dan 5 state ekspresi dinamis (neutral, focus, panic, shock, celebrate).',
      },
      {
        heading: 'Optimasi Performa WebGL Mobile & Dynamic Quality Scaling',
        detail: 'Memanfaatkan RoomEnvironment PMREM tunggal, shadow map terkalibrasi (<= 1024px), distance fog untuk membatasi overdraw, deteksi Software WebGL (afterDraw pacing), dan QualityManager yang otomatis menurunkan pixelRatio (1.75 -> 1.0) serta kepadatan partikel cuaca bila FPS turun di bawah 45 fps agar HP tidak panas.',
      },
    ],
  },
  {
    id: 'physics',
    title: '(B) Rancangan State & Loop Fisika Muatan 2 Pemain',
    subtitle: 'Simulasi deterministik fixed-timestep (dt <= 0.05s) berbasis kopling spring-damper di dua titik pegang (gripA & gripB).',
    blocks: [
      {
        heading: 'State Fisika Muatan & Pemain',
        detail: 'Setiap pemain mengendalikan vektor kecepatan horizontal, lompatan (dengan coyote time 110ms & jump buffer 120ms), serta status Brace (Tahan). Posisi muatan mengikuti titik tengah kedua pegangan dengan hambatan jarak maksimum (tether constraint) agar pemain tidak terpisah melampaui bentang kargo.',
        code: `// 1. Hitung selisih posisi & kecepatan kedua pemain (gripSpan = L)
deltaVec = posP2 - posP1
heightDiff = posP2.y - posP1.y
distXZ = length(deltaVec.xz)

// 2. Hitung kemiringan (tiltRoll), puntiran (twistYaw), & beban lereng
targetRoll = atan2(heightDiff, max(0.8, distXZ))
targetYaw  = atan2(deltaVec.z, deltaVec.x)
yawError   = wrapAngle(targetYaw - cargo.twistYaw)

// 3. Redaman pegas + efek Brace (memperkuat damping & memperluas forgiving threshold)
braceBoost = (p1.isBracing || p2.isBracing) ? 1.65 : 1.0
tiltDamp   = cargo.inertiaFactor * braceBoost
twistRate  = angularDelta / dt

// 4. Impuls guncangan (impactG) saat salah satu mendarat atau menabrak palang
if (justLanded && abs(velY_diff) > 1.8) {
  impactG = abs(velY) * (1 - 0.55 * braceActive)
  if (impactG > profile.impactThreshold) {
    damage = (impactG - profile.impactThreshold) * cargoFragility
    // Kaca Besar: crackStage naik bertahap 0 -> 1 -> 2 -> 3 sebelum pecah
  }
}`,
      },
      {
        heading: 'Karakteristik Spesifik 3 Jenis Muatan',
        detail: 'Kaca Besar (crackStage 0-3, sensitif selisih tinggi & guncangan lompat tidak sinkron); Balok Kayu Panjang (gripSpan 3.15m, momen inersia ayunan ujung lebar yang menumbuk tiang/palang bila yaw tidak sinkron); Perabot Berat (massa 68kg, slopePushFactor 1.05x menarik kurir turun di tanjakan & meluncur di lantai basah/es).',
      },
      {
        heading: 'Sinkronisasi Multiplayer 2 Pemain (WebRTC + Seed Seragam)',
        detail: 'Room dibatasi wajib/maksimal 2 pemain. Server menyinkronkan seed deterministik & timestamp mulai agar seluruh pijakan geser, jembatan rune berkala, dan ayunan palang menggunakan rumus periodik sin(elapsed * freq + phase) yang identik di kedua HP. Input pemain dikirim via WebRTC DataChannel (fallback WS) dengan interpolasi posisi & token rejoin 15 detik jika sinyal seluler tersendat.',
      },
    ],
  },
  {
    id: 'uiflow',
    title: '(C) Alur Layar & UI Mobile (Landscape)',
    subtitle: 'Desain antarmuka mobile landscape beroklusi minimal (>= 85% viewport bebas untuk aksi 3D) dengan target sentuh >= 44px.',
    blocks: [
      {
        heading: 'Alur 5 Layar Utama',
        detail: '1. Title Screen (diorama 3D live + tombol Mulai + akses Blueprint) -> 2. Selfie Avatar Studio (kamera depan/upload + konversi Gemini Vision ke 3D Chibi + putar 360° + Re-take/tweak manual) -> 3. Room Privat 2 Pemain (Buat/Gabung kode 4 karakter atau tautan ?room=XXXX, pilih Rute Musim/Fantasi & Muatan, status Siap) -> 4. Gameplay Landscape HUD -> 5. Layar Hasil (Bintang koordinasi, statistik keseimbangan, Main Lagi / Ganti Rute).',
      },
      {
        heading: 'Tata Letak Kontrol Sentuh Landscape',
        detail: 'Zona kiri bawah: Dynamic Floating Thumbstick (muncul tepat di titik sentuh jempol kiri). Zona kanan atas-tengah: area geser kamera 360° bebas tombol. Zona kanan bawah: tombol aksi besar Lompat & Stabilkan (Brace). Zona tepi atas: bar telemetri tipis tanpa kotak tebal (progres rute %, integritas muatan, timer tabular-nums, serta 4 tombol Quick Ping 1-ketuk di sisi kanan atas/bawah yang memunculkan balon pesan 3D di atas kepala kurir).',
      },
      {
        heading: 'Indikator World-Space & Oklusi Kamera',
        detail: 'Cincin/busur keseimbangan tipis melingkari muatan langsung di ruang 3D (berubah dari hijau -> kuning -> merah bergetar saat mendekati batas tilt/twist). Kamera mengikuti titik tengah (P1 + P2 + Cargo) / 3 dengan auto-zoom saat kedua kurir menjauh dan raycast transparan otomatis pada objek penghalang di depan kamera.',
      },
    ],
  },
];
