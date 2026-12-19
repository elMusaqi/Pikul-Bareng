import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Camera,
  Upload,
  RotateCcw,
  ArrowLeft,
  ArrowRight,
  Check,
  Trash2,
  Sparkles,
  User,
  Palette,
  X,
} from 'lucide-react';
import type {
  AccessoryStyle,
  AvatarConfig,
  ExpressionState,
  FaceMarkStyle,
  GlassesStyle,
  HairStyleId,
  OutfitStyle,
} from '../types/game';
import { buildChibiCharacter, type ChibiRig } from '../game/chibiBuilder';
import { addAnimeOutline, getToonGradientTexture } from '../game/toonMaterials';
import { detectSoftwareWebGL, afterDraw } from '../game/qualityManager';

interface SelfieStudioProps {
  initialAvatar: AvatarConfig;
  onConfirm: (avatar: AvatarConfig) => void;
  onBack: () => void;
}

const HAIR_OPTIONS: { id: HairStyleId; label: string }[] = [
  { id: 'short_crop', label: 'Pendek Rapi' },
  { id: 'bob_cut', label: 'Bob Anime' },
  { id: 'ponytail', label: 'Kuncir Ekor' },
  { id: 'curly_puff', label: 'Keriting Mengembang' },
  { id: 'spiky', label: 'Jabrik Shounen' },
  { id: 'hijab_wrap', label: 'Hijab' },
  { id: 'side_part', label: 'Belah Samping' },
  { id: 'twin_tails', label: 'Kuncir Dua' },
  { id: 'wolf_cut', label: 'Wolf Cut' },
  { id: 'messy_bun', label: 'Cepol Santai' },
];

const ACCESSORY_OPTIONS: { id: AccessoryStyle; label: string }[] = [
  { id: 'none', label: 'Polos' },
  { id: 'scarf', label: 'Syal Kurir' },
  { id: 'explorer_cap', label: 'Topi Petualang' },
  { id: 'headband', label: 'Ikat Kepala' },
  { id: 'capelet', label: 'Jubah Mini' },
  { id: 'mini_wings', label: 'Sayap Mini' },
  { id: 'cat_ears', label: 'Telinga Kucing' },
  { id: 'wizard_hat', label: 'Topi Penyihir' },
  { id: 'visor_goggles', label: 'Goggles Pilot' },
];

const OUTFIT_STYLE_OPTIONS: { id: OutfitStyle; label: string }[] = [
  { id: 'jacket', label: 'Jaket Kurir' },
  { id: 'hoodie', label: 'Hoodie Santai' },
  { id: 'vest_adventurer', label: 'Rompi Petualang' },
];

const FACE_MARK_OPTIONS: { id: FaceMarkStyle; label: string }[] = [
  { id: 'none', label: 'Polos' },
  { id: 'freckles', label: 'Bintik Manis' },
  { id: 'cheek_star', label: 'Bintang Pipi' },
  { id: 'bandaid', label: 'Plester Anime' },
];

const SKIN_SWATCHES = ['#fde2d2', '#f5c7a8', '#e2a680', '#c6835a', '#8d5534'];
const HAIR_SWATCHES = ['#1f1a17', '#4a3022', '#7c3f16', '#d97706', '#e2e8f0', '#be185d', '#3b82f6'];
const OUTFIT_SWATCHES = ['#0284c7', '#e11d48', '#059669', '#d97706', '#6366f1', '#1e293b', '#ec4899'];
const PANTS_SWATCHES = ['#1e293b', '#27364f', '#3b2f2f', '#1f3a32', '#3f3f46', '#1e1b4b'];
const ACCENT_SWATCHES = ['#fbbf24', '#38bdf8', '#f43f5e', '#10b981', '#a855f7', '#f8fafc'];
const EYE_SWATCHES = ['#3b2416', '#0ea5e9', '#10b981', '#9333ea', '#e11d48', '#f59e0b'];

type EditorTab = 'photo' | 'style' | 'colors';

interface DetectedAppearance {
  outfitColor: string;
  pantsColor: string;
  accentColor: string;
  hairColor: string;
  skinTone: string;
  blushColor: string;
  shirtPatternDataUrl?: string;
  avgLuma: number;
  shirtDetected: boolean;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function derivePantsColorFromOutfit(outfitHex: string): string {
  const clean = outfitHex.replace('#', '');
  if (clean.length !== 6) return '#25324a';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  if (luma < 68) {
    return '#2b3952';
  }
  return rgbToHex(r * 0.36 + 18, g * 0.38 + 24, b * 0.48 + 38);
}

function colorDistSq(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return dr * dr + dg * dg + db * db;
}

function sampleRegionMedianColor(
  data: Uint8ClampedArray,
  imgW: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  filterFn?: (r: number, g: number, b: number) => boolean,
): { r: number; g: number; b: number; count: number } | null {
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;
  const sx = Math.max(0, Math.floor(x0));
  const sy = Math.max(0, Math.floor(y0));
  const ex = Math.min(imgW, Math.ceil(x1));
  const ey = Math.ceil(y1);

  for (let y = sy; y < ey; y += 2) {
    for (let x = sx; x < ex; x += 2) {
      const idx = (y * imgW + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      if (filterFn && !filterFn(r, g, b)) continue;
      rSum += r;
      gSum += g;
      bSum += b;
      count++;
    }
  }
  if (count === 0) return null;
  return { r: rSum / count, g: gSum / count, b: bSum / count, count };
}

/**
 * Analyzes an upper-body portrait canvas (e.g. 320x320 or 320x380) to extract:
 * - Skin tone from center cheeks
 * - Hair color from upper forehead/crown
 * - Shirt / Outfit color & secondary Accent color from bottom shoulder/torso region
 * Also extracts a crisp centered face-only 256x256 JPEG dataUrl for the 3D head.
 */
function analyzePortraitAndCropFace(
  source: HTMLVideoElement | HTMLImageElement,
  srcW: number,
  srcH: number,
  mirrorHorizontal: boolean,
): { faceDataUrl: string; appearance: DetectedAppearance } {
  // 1. Draw centered portrait framing (slightly taller if available so shoulders & shirt appear!)
  const analysisW = 280;
  const analysisH = 320;
  const aCanvas = document.createElement('canvas');
  aCanvas.width = analysisW;
  aCanvas.height = analysisH;
  const aCtx = aCanvas.getContext('2d')!;

  const targetAspect = analysisW / analysisH;
  const srcAspect = srcW / Math.max(1, srcH);
  let cropW = srcW;
  let cropH = srcH;
  let cropX = 0;
  let cropY = 0;
  if (srcAspect > targetAspect) {
    cropW = srcH * targetAspect;
    cropX = (srcW - cropW) * 0.5;
  } else {
    cropH = srcW / targetAspect;
    cropY = Math.max(0, (srcH - cropH) * 0.3);
  }

  aCtx.save();
  if (mirrorHorizontal) {
    aCtx.translate(analysisW, 0);
    aCtx.scale(-1, 1);
  }
  aCtx.drawImage(source, cropX, cropY, cropW, cropH, 0, 0, analysisW, analysisH);
  aCtx.restore();

  const imgData = aCtx.getImageData(0, 0, analysisW, analysisH);
  const px = imgData.data;

  // Measure face region brightness for subtle auto-exposure lift if dim
  let lumaSum = 0;
  let lumaCount = 0;
  for (let y = 70; y < 190; y += 3) {
    for (let x = 80; x < 200; x += 3) {
      const idx = (y * analysisW + x) * 4;
      lumaSum += 0.299 * px[idx] + 0.587 * px[idx + 1] + 0.114 * px[idx + 2];
      lumaCount++;
    }
  }
  const avgLuma = lumaSum / Math.max(1, lumaCount);

  // Sample background tone from upper outer corners so we can ignore backdrop in shirt sampling
  const bgL = sampleRegionMedianColor(px, analysisW, 6, 10, 38, 60);
  const bgR = sampleRegionMedianColor(px, analysisW, analysisW - 38, 10, analysisW - 6, 60);
  const bgRVal = bgL && bgR ? (bgL.r + bgR.r) * 0.5 : 220;
  const bgGVal = bgL && bgR ? (bgL.g + bgR.g) * 0.5 : 220;
  const bgBVal = bgL && bgR ? (bgL.b + bgR.b) * 0.5 : 220;

  // Sample Skin Tone from center face cheeks (avoiding pure shadow/glare)
  const skinSample = sampleRegionMedianColor(
    px,
    analysisW,
    analysisW * 0.34,
    analysisH * 0.34,
    analysisW * 0.66,
    analysisH * 0.52,
    (r, g, b) => {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      return lum > 55 && lum < 245 && r >= b - 8;
    },
  );
  const skinTone = skinSample ? rgbToHex(skinSample.r, skinSample.g, skinSample.b) : '#f5c7a8';
  const blushColor = skinSample
    ? rgbToHex(
        Math.min(255, skinSample.r + 22),
        Math.max(95, skinSample.g - 32),
        Math.max(100, skinSample.b - 25),
      )
    : '#f28b82';

  // Sample Hair Color from upper crown & temple band
  const hairSample = sampleRegionMedianColor(
    px,
    analysisW,
    analysisW * 0.3,
    analysisH * 0.08,
    analysisW * 0.7,
    analysisH * 0.23,
    (r, g, b) => {
      const distBg = colorDistSq(r, g, b, bgRVal, bgGVal, bgBVal);
      return distBg > 900;
    },
  );
  const hairColor = hairSample ? rgbToHex(hairSample.r, hairSample.g, hairSample.b) : '#2d231e';

  // Sample Shirt / Outfit Color from lower torso & shoulder area (y: 72%..97%, x: 24%..76%)
  // Build simple 16x16 color buckets to find the dominant clothing color distinct from background & skin
  const buckets = new Map<string, { rSum: number; gSum: number; bSum: number; count: number }>();
  for (let y = Math.floor(analysisH * 0.72); y < analysisH - 4; y += 2) {
    for (let x = Math.floor(analysisW * 0.22); x < Math.floor(analysisW * 0.78); x += 2) {
      const idx = (y * analysisW + x) * 4;
      const r = px[idx];
      const g = px[idx + 1];
      const b = px[idx + 2];
      // Ignore background-similar pixels on outer margins
      const isOuter = x < analysisW * 0.3 || x > analysisW * 0.7;
      if (isOuter && colorDistSq(r, g, b, bgRVal, bgGVal, bgBVal) < 1150) continue;
      if (skinSample && colorDistSq(r, g, b, skinSample.r, skinSample.g, skinSample.b) < 750) continue;

      const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
      const cur = buckets.get(key);
      if (cur) {
        cur.rSum += r;
        cur.gSum += g;
        cur.bSum += b;
        cur.count++;
      } else {
        buckets.set(key, { rSum: r, gSum: g, bSum: b, count: 1 });
      }
    }
  }

  const sortedBuckets = Array.from(buckets.values()).sort((a, b) => b.count - a.count);
  const topOutfit = sortedBuckets[0];
  const secondOutfit = sortedBuckets.find(
    (bk) =>
      topOutfit &&
      bk.count >= Math.max(8, topOutfit.count * 0.14) &&
      colorDistSq(
        bk.rSum / bk.count,
        bk.gSum / bk.count,
        bk.bSum / bk.count,
        topOutfit.rSum / topOutfit.count,
        topOutfit.gSum / topOutfit.count,
        topOutfit.bSum / topOutfit.count,
      ) > 2200,
  );

  const shirtDetected = Boolean(topOutfit && topOutfit.count >= 25);
  const outfitColor = topOutfit
    ? rgbToHex(topOutfit.rSum / topOutfit.count, topOutfit.gSum / topOutfit.count, topOutfit.bSum / topOutfit.count)
    : '#0284c7';
  const pantsColor = derivePantsColorFromOutfit(outfitColor);
  const accentColor = secondOutfit
    ? rgbToHex(
        secondOutfit.rSum / secondOutfit.count,
        secondOutfit.gSum / secondOutfit.count,
        secondOutfit.bSum / secondOutfit.count,
      )
    : '#fbbf24';

  // Extract a crisp 64x64 fabric/garment swatch from torso center when shirt is visible
  let shirtPatternDataUrl: string | undefined;
  if (shirtDetected) {
    const sCanvas = document.createElement('canvas');
    sCanvas.width = 64;
    sCanvas.height = 64;
    const sCtx = sCanvas.getContext('2d')!;
    sCtx.filter = 'contrast(1.08) saturate(1.12)';
    sCtx.drawImage(
      aCanvas,
      analysisW * 0.32,
      analysisH * 0.74,
      analysisW * 0.36,
      analysisH * 0.22,
      0,
      0,
      64,
      64,
    );
    sCtx.filter = 'none';
    shirtPatternDataUrl = sCanvas.toDataURL('image/jpeg', 0.74);
  }

  // 2. Render crisp 256x256 centered Face Crop with gentle brightness lift if dim
  const fCanvas = document.createElement('canvas');
  fCanvas.width = 256;
  fCanvas.height = 256;
  const fCtx = fCanvas.getContext('2d')!;
  if (avgLuma < 85) {
    const gain = Math.min(1.42, 95 / Math.max(25, avgLuma));
    fCtx.filter = `brightness(${gain.toFixed(2)}) contrast(1.06)`;
  } else {
    fCtx.filter = 'contrast(1.04) saturate(1.08)';
  }
  // Crop the upper-center face square from analysisCanvas (y: 12%..68%, x: 18%..82%)
  fCtx.drawImage(
    aCanvas,
    analysisW * 0.16,
    analysisH * 0.12,
    analysisW * 0.68,
    analysisW * 0.68,
    0,
    0,
    256,
    256,
  );
  fCtx.filter = 'none';

  return {
    faceDataUrl: fCanvas.toDataURL('image/jpeg', 0.84),
    appearance: {
      outfitColor,
      pantsColor,
      accentColor,
      hairColor,
      skinTone,
      blushColor,
      shirtPatternDataUrl,
      avgLuma,
      shirtDetected,
    },
  };
}

export function SelfieStudio({ initialAvatar, onConfirm, onBack }: SelfieStudioProps) {
  const [avatar, setAvatar] = useState<AvatarConfig>(initialAvatar);
  const [activeTab, setActiveTab] = useState<EditorTab>('photo');
  const [previewExpr, setPreviewExpr] = useState<ExpressionState>('neutral');
  const [capturedUrl, setCapturedUrl] = useState<string | null>(initialAvatar.selfieDataUrl || null);
  const [cameraActive, setCameraActive] = useState(false);
  const [autoMatchPhoto, setAutoMatchPhoto] = useState(true);
  const [detectedInfo, setDetectedInfo] = useState<DetectedAppearance | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(
    initialAvatar.selfieDataUrl ? 'Foto wajah asli terpasang di karakter anime 3D.' : null,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const previewMountRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<ChibiRig | null>(null);
  const yawRef = useRef(0.28);
  const dragRef = useRef<{ active: boolean; lastX: number }>({ active: false, lastX: 0 });

  useEffect(() => {
    const mount = previewMountRef.current;
    if (!mount) return;

    const isSoft = detectSoftwareWebGL();
    const renderer = new THREE.WebGLRenderer({ antialias: !isSoft, alpha: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(isSoft ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(mount.clientWidth || 400, mount.clientHeight || 280);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      36,
      (mount.clientWidth || 400) / Math.max(1, mount.clientHeight || 280),
      0.1,
      30,
    );
    camera.position.set(0, 1.02, 2.92);
    camera.lookAt(0, 0.78, 0);

    const hemi = new THREE.HemisphereLight('#ffffff', '#64748b', 1.25);
    const key = new THREE.DirectionalLight('#fff7ed', 1.35);
    key.position.set(2.5, 4, 3);
    const rim = new THREE.DirectionalLight('#93c5fd', 0.65);
    rim.position.set(-2.5, 2, -2);
    scene.add(hemi, key, rim);

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.74, 0.86, 0.14, 24),
      new THREE.MeshToonMaterial({ color: '#1e293b', gradientMap: getToonGradientTexture() }),
    );
    pedestal.position.y = -0.07;
    addAnimeOutline(pedestal, 1.03);
    const pedRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.76, 0.024, 8, 32),
      new THREE.MeshBasicMaterial({ color: '#fbbf24' }),
    );
    pedRing.rotation.x = Math.PI / 2;
    pedRing.position.y = 0.005;
    scene.add(pedestal, pedRing);

    const rig = buildChibiCharacter(avatar);
    rigRef.current = rig;
    scene.add(rig.root);

    let destroyed = false;
    let frameId = 0;
    const clock = new THREE.Clock();

    const tick = () => {
      if (destroyed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;
      if (!dragRef.current.active) {
        yawRef.current += dt * 0.42;
      }
      if (rigRef.current) {
        rigRef.current.root.rotation.y = yawRef.current;
        rigRef.current.animate(dt, 0.2, true, previewExpr === 'focus', elapsed);
      }
      renderer.render(scene, camera);
      if (isSoft) {
        afterDraw(renderer, tick, (id) => {
          frameId = id;
        });
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };
    tick();

    const onResize = () => {
      if (!mount) return;
      const w = mount.clientWidth || 400;
      const h = mount.clientHeight || 280;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObs = new ResizeObserver(onResize);
    resizeObs.observe(mount);
    window.addEventListener('resize', onResize);

    return () => {
      destroyed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObs.disconnect();
      window.removeEventListener('resize', onResize);
      rigRef.current?.dispose();
      pedestal.geometry.dispose();
      (pedestal.material as THREE.Material).dispose();
      pedRing.geometry.dispose();
      (pedRing.material as THREE.Material).dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    const prev = rigRef.current;
    if (!prev || !prev.root.parent) return;
    const parent = prev.root.parent;
    parent.remove(prev.root);
    prev.dispose();

    const next = buildChibiCharacter(avatar);
    next.setExpression(previewExpr);
    next.root.rotation.y = yawRef.current;
    parent.add(next.root);
    rigRef.current = next;
  }, [avatar]);

  useEffect(() => {
    rigRef.current?.setExpression(previewExpr);
  }, [previewExpr]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const startCamera = async () => {
    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setErrorMsg('Kamera tidak tersedia atau izin ditolak. Gunakan Unggah Foto sebagai alternatif.');
    }
  };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  };

  const applyAnalyzedPortrait = (faceDataUrl: string, appearance: DetectedAppearance) => {
    setErrorMsg(null);
    setCapturedUrl(faceDataUrl);
    setDetectedInfo(appearance);
    setAvatar((prev) => ({
      ...prev,
      selfieDataUrl: faceDataUrl,
      hasSelfiePhoto: true,
      ...(autoMatchPhoto
        ? {
            skinTone: appearance.skinTone,
            blushColor: appearance.blushColor,
            hairColor: appearance.hairColor,
            outfitColor: appearance.shirtDetected ? appearance.outfitColor : prev.outfitColor,
            pantsColor: appearance.shirtDetected ? appearance.pantsColor : prev.pantsColor,
            accentColor: appearance.shirtDetected ? appearance.accentColor : prev.accentColor,
            shirtPatternDataUrl: appearance.shirtDetected ? appearance.shirtPatternDataUrl : undefined,
          }
        : {}),
    }));

    if (appearance.avgLuma < 42) {
      setStatusMsg('Foto dipasang (pencahayaan agak redup — sudah dicerahkan otomatis).');
    } else if (autoMatchPhoto && appearance.shirtDetected) {
      setStatusMsg('Wajah, tekstur pakaian, rambut & kulit dari foto otomatis diterapkan!');
    } else {
      setStatusMsg('Foto wajah berhasil dipasang pada karakter anime 3D.');
    }
  };

  const removePhoto = () => {
    setCapturedUrl(null);
    setDetectedInfo(null);
    setStatusMsg('Kembali menggunakan wajah anime 3D.');
    setErrorMsg(null);
    setAvatar((prev) => ({
      ...prev,
      selfieDataUrl: undefined,
      hasSelfiePhoto: false,
      shirtPatternDataUrl: undefined,
    }));
  };

  const captureFromVideo = () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0) {
      setErrorMsg('Kamera sedang memuat frame, tunggu sebentar lalu klik Jepret lagi.');
      return;
    }
    const { faceDataUrl, appearance } = analyzePortraitAndCropFace(
      video,
      video.videoWidth,
      video.videoHeight,
      true,
    );
    stopCamera();
    applyAnalyzedPortrait(faceDataUrl, appearance);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const { faceDataUrl, appearance } = analyzePortraitAndCropFace(img, img.width, img.height, false);
        stopCamera();
        applyAnalyzedPortrait(faceDataUrl, appearance);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-gradient-to-b from-[#173678] via-[#13295d] to-[#0d1c45] text-white overflow-hidden">
      {/* Top Header */}
      <div className="flex items-center justify-between px-3 sm:px-5 py-2 border-b-2 border-[#080d1e] bg-[#16306e] shrink-0 gap-2">
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onBack();
          }}
          className="flex items-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border-2 border-slate-700 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Kembali</span>
        </button>

        <div className="text-center min-w-0">
          <h1 className="text-sm sm:text-lg font-extrabold tracking-tight truncate">Studio Karakter Anime 3D</h1>
        </div>

        <button
          type="button"
          onClick={() => {
            stopCamera();
            onConfirm(avatar);
          }}
          className="flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl unity-cta-primary font-extrabold text-xs sm:text-sm whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>Lanjut Room</span>
          <ArrowRight className="w-4 h-4 shrink-0" />
        </button>
      </div>

      {/* Responsive Workspace: Vertical stack in Portrait, Side-by-Side 2-Col in Short Landscape */}
      <div className="flex-1 flex flex-col items-center overflow-y-auto px-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:px-5 py-2.5 sm:py-3 gap-3 [@media(orientation:landscape)_and_(max-height:580px)]:grid [@media(orientation:landscape)_and_(max-height:580px)]:grid-cols-[minmax(240px,40%)_1fr] [@media(orientation:landscape)_and_(max-height:580px)]:items-stretch [@media(orientation:landscape)_and_(max-height:580px)]:overflow-hidden">
        {/* TOP / LEFT STAGE: 3D Anime Character Preview */}
        <div className="w-full max-w-4xl unity-panel rounded-2xl overflow-hidden shrink-0 flex flex-col [@media(orientation:landscape)_and_(max-height:580px)]:h-full">
          <div className="flex items-center justify-between px-3.5 py-2 border-b border-[#3b66bf] bg-[#163270] shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-extrabold text-amber-300 truncate">{avatar.name || 'Kurir Anime'}</span>
              <span className="text-[11px] text-sky-200 hidden sm:inline">· Geser layar untuk putar 360°</span>
            </div>
            <button
              type="button"
              onClick={() => {
                yawRef.current = 0;
              }}
              className="flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-[#24499b] hover:bg-[#2d58b8] border border-[#60a5fa] text-xs font-bold text-amber-300 cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Sudut</span>
            </button>
          </div>

          <div
            ref={previewMountRef}
            onPointerDown={(e) => {
              dragRef.current = { active: true, lastX: e.clientX };
            }}
            onPointerMove={(e) => {
              if (!dragRef.current.active) return;
              const dx = e.clientX - dragRef.current.lastX;
              dragRef.current.lastX = e.clientX;
              yawRef.current += dx * 0.012;
            }}
            onPointerUp={() => {
              dragRef.current.active = false;
            }}
            onPointerLeave={() => {
              dragRef.current.active = false;
            }}
            className="w-full h-[30dvh] sm:h-[34dvh] min-h-[180px] max-h-[310px] [@media(orientation:landscape)_and_(max-height:580px)]:flex-1 [@media(orientation:landscape)_and_(max-height:580px)]:h-auto [@media(orientation:landscape)_and_(max-height:580px)]:max-h-none cursor-grab active:cursor-grabbing bg-gradient-to-b from-[#38bdf8] via-[#60a5fa] to-[#1e3a8a]"
          />

          {/* Compact Expression Bar */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-[#3b66bf] bg-[#142a61] flex-wrap shrink-0">
            <span className="text-[11px] font-bold text-slate-400">Ekspresi:</span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  ['neutral', 'Santai'],
                  ['focus', 'Fokus'],
                  ['panic', 'Panik'],
                  ['shock', 'Kaget'],
                  ['celebrate', 'Menang'],
                ] as [ExpressionState, string][]
              ).map(([expr, label]) => (
                <button
                  key={expr}
                  type="button"
                  onClick={() => setPreviewExpr(expr)}
                  className={`min-h-[30px] sm:min-h-[32px] px-2 sm:px-2.5 rounded-lg text-[11px] font-bold cursor-pointer border transition-colors ${
                    previewExpr === expr
                      ? 'bg-amber-400 text-slate-950 border-amber-200'
                      : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* BOTTOM / RIGHT DECK: Clean Tabbed Character & Selfie Controls */}
        <div className="w-full max-w-4xl unity-panel rounded-2xl p-3 sm:p-4 space-y-3 [@media(orientation:landscape)_and_(max-height:580px)]:h-full [@media(orientation:landscape)_and_(max-height:580px)]:overflow-y-auto">
          {/* Clean Section Tabs */}
          <div className="flex items-center gap-2 border-b border-[#243257] pb-2.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('photo')}
              className={`flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl text-xs font-extrabold whitespace-nowrap cursor-pointer border-2 transition-colors ${
                activeTab === 'photo'
                  ? 'bg-sky-400 text-slate-950 border-sky-200'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
              }`}
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span>Kamera & Foto Outfit</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('style')}
              className={`flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl text-xs font-extrabold whitespace-nowrap cursor-pointer border-2 transition-colors ${
                activeTab === 'style'
                  ? 'bg-amber-400 text-slate-950 border-amber-200'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
              }`}
            >
              <User className="w-4 h-4 shrink-0" />
              <span>Nama & Gaya</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('colors')}
              className={`flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl text-xs font-extrabold whitespace-nowrap cursor-pointer border-2 transition-colors ${
                activeTab === 'colors'
                  ? 'bg-emerald-400 text-slate-950 border-emerald-200'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
              }`}
            >
              <Palette className="w-4 h-4 shrink-0" />
              <span>Warna & Seragam</span>
            </button>
          </div>

          {/* TAB 1: Enhanced Selfie Camera + Auto Outfit Extraction */}
          {activeTab === 'photo' && (
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
              {/* Framing Viewport */}
              <div className="relative w-44 h-48 sm:w-48 sm:h-52 rounded-2xl bg-slate-950 border-2 border-sky-400 overflow-hidden shrink-0 flex items-center justify-center">
                {cameraActive ? (
                  <>
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="w-full h-full object-cover scale-x-[-1]"
                    />
                    {/* Head + Shoulder Silhouette Guide for Accurate Outfit & Face Capture */}
                    <svg
                      viewBox="0 0 180 200"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                      <ellipse
                        cx="90"
                        cy="72"
                        rx="38"
                        ry="48"
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth="2"
                        strokeDasharray="6 4"
                      />
                      <path
                        d="M28 195 C32 146 62 132 90 132 C118 132 148 146 152 195"
                        fill="none"
                        stroke="#fbbf24"
                        strokeWidth="2"
                        strokeDasharray="6 4"
                      />
                    </svg>
                    <span className="absolute bottom-1.5 inset-x-2 text-center text-[10px] font-bold bg-slate-950 border border-slate-700 text-amber-200 px-2 py-0.5 rounded">
                      Posisikan wajah & baju di garis
                    </span>
                  </>
                ) : capturedUrl ? (
                  <img src={capturedUrl} alt="Foto Kurir" className="w-full h-full object-cover" />
                ) : (
                  <div className="text-center px-3 space-y-1.5">
                    <Camera className="w-8 h-8 text-sky-400 mx-auto" />
                    <p className="text-[11px] text-slate-400">
                      Foto selfie atau unggah potret setengah badan agar warna baju otomatis sesuai!
                    </p>
                  </div>
                )}
              </div>

              <div className="flex-1 w-full space-y-3">
                <div className="flex flex-wrap gap-2">
                  {!cameraActive ? (
                    <button
                      type="button"
                      onClick={startCamera}
                      className="flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs sm:text-sm whitespace-nowrap cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                      <span>{capturedUrl ? 'Buka Kamera Ulang' : 'Buka Kamera Selfie'}</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={captureFromVideo}
                        className="flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-xs sm:text-sm whitespace-nowrap cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                        <span>Jepret & Cocokkan</span>
                      </button>
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs whitespace-nowrap cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                        <span>Batal</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-xs sm:text-sm whitespace-nowrap cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Unggah Foto</span>
                  </button>

                  {capturedUrl && !cameraActive && (
                    <button
                      type="button"
                      onClick={removePhoto}
                      className="flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-rose-950 hover:bg-rose-900 border border-rose-500 text-rose-200 font-bold text-xs whitespace-nowrap cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus Foto</span>
                    </button>
                  )}

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleFileUpload}
                  />
                </div>

                {/* Auto-Match Outfit Toggle */}
                <label className="flex items-center justify-between gap-3 p-2.5 rounded-xl unity-subpanel cursor-pointer">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>Sesuaikan Baju & Penampilan dari Foto</span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Otomatis mendeteksi tekstur baju, warna celana, aksen, rambut, dan kulit dari foto.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoMatchPhoto}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setAutoMatchPhoto(next);
                      if (next && detectedInfo) {
                        setAvatar((prev) => ({
                          ...prev,
                          skinTone: detectedInfo.skinTone,
                          blushColor: detectedInfo.blushColor,
                          hairColor: detectedInfo.hairColor,
                          outfitColor: detectedInfo.shirtDetected ? detectedInfo.outfitColor : prev.outfitColor,
                          pantsColor: detectedInfo.shirtDetected ? detectedInfo.pantsColor : prev.pantsColor,
                          accentColor: detectedInfo.shirtDetected ? detectedInfo.accentColor : prev.accentColor,
                          shirtPatternDataUrl: detectedInfo.shirtDetected
                            ? detectedInfo.shirtPatternDataUrl
                            : undefined,
                        }));
                      }
                    }}
                    className="w-5 h-5 accent-amber-400 shrink-0 cursor-pointer"
                  />
                </label>

                {detectedInfo && (
                  <div className="flex items-center gap-2 flex-wrap text-[11px] p-2 rounded-xl bg-slate-950 border border-slate-700">
                    <span className="text-slate-400 font-bold">Terdeteksi:</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 border border-slate-700">
                      <span className="w-3 h-3 rounded-full border border-slate-500" style={{ backgroundColor: detectedInfo.outfitColor }} />
                      <span>Baju</span>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 border border-slate-700">
                      <span className="w-3 h-3 rounded-full border border-slate-500" style={{ backgroundColor: detectedInfo.pantsColor }} />
                      <span>Celana</span>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 border border-slate-700">
                      <span className="w-3 h-3 rounded-full border border-slate-500" style={{ backgroundColor: detectedInfo.accentColor }} />
                      <span>Aksen</span>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 border border-slate-700">
                      <span className="w-3 h-3 rounded-full border border-slate-500" style={{ backgroundColor: detectedInfo.hairColor }} />
                      <span>Rambut</span>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 border border-slate-700">
                      <span className="w-3 h-3 rounded-full border border-slate-500" style={{ backgroundColor: detectedInfo.skinTone }} />
                      <span>Kulit</span>
                    </span>
                    {detectedInfo.shirtPatternDataUrl && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 border border-emerald-500 text-emerald-300">
                        <img
                          src={detectedInfo.shirtPatternDataUrl}
                          alt="Tekstur Baju"
                          className="w-3.5 h-3.5 rounded object-cover border border-slate-600"
                        />
                        <span>Kain Foto</span>
                      </span>
                    )}
                  </div>
                )}

                {statusMsg && <p className="text-xs font-medium text-emerald-300">{statusMsg}</p>}
                {errorMsg && <p className="text-xs font-medium text-rose-300">{errorMsg}</p>}
              </div>
            </div>
          )}

          {/* TAB 2: Name, Hair Style, Eye Shape & Glasses */}
          {activeTab === 'style' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">Nama Kurir</label>
                  <input
                    type="text"
                    maxLength={16}
                    value={avatar.name}
                    onChange={(e) => setAvatar({ ...avatar, name: e.target.value })}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-slate-950 border-2 border-slate-700 text-sm text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">Kacamata</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['none', 'round', 'square'] as GlassesStyle[]).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setAvatar({ ...avatar, glasses: g })}
                        className={`min-h-[42px] rounded-xl text-xs font-bold cursor-pointer border ${
                          avatar.glasses === g
                            ? 'bg-amber-400 text-slate-950 border-amber-200'
                            : 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {g === 'none' ? 'Polos' : g === 'round' ? 'Bulat' : 'Kotak'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">Gaya Rambut Anime</label>
                  <div className="flex flex-wrap gap-1.5">
                    {HAIR_OPTIONS.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => setAvatar({ ...avatar, hairStyle: h.id })}
                        className={`min-h-[38px] px-3 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer border ${
                          avatar.hairStyle === h.id
                            ? 'bg-amber-400 text-slate-950 border-amber-200'
                            : 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {h.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-1.5">Bentuk Mata Anime</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['round', 'Bulat'],
                        ['almond', 'Tajam'],
                        ['bright', 'Besar'],
                      ] as [AvatarConfig['eyeShape'], string][]
                    ).map(([shape, label]) => (
                      <button
                        key={shape}
                        type="button"
                        onClick={() => setAvatar({ ...avatar, eyeShape: shape })}
                        className={`min-h-[38px] rounded-xl text-xs font-bold cursor-pointer border ${
                          avatar.eyeShape === shape
                            ? 'bg-sky-400 text-slate-950 border-sky-200'
                            : 'bg-[#10204b] border-[#3657a6] text-slate-200 hover:bg-[#19306b]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-200 mb-1.5">Aksesori Anime</label>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {ACCESSORY_OPTIONS.map((acc) => {
                    const selected = (avatar.accessory || 'none') === acc.id;
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => setAvatar({ ...avatar, accessory: acc.id })}
                        className={`min-h-[38px] px-2 rounded-xl text-xs font-bold cursor-pointer border whitespace-nowrap ${
                          selected
                            ? 'bg-emerald-400 text-slate-950 border-emerald-200'
                            : 'bg-[#10204b] border-[#3657a6] text-slate-200 hover:bg-[#19306b]'
                        }`}
                      >
                        {acc.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-1.5">Siluet Baju</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {OUTFIT_STYLE_OPTIONS.map((st) => {
                      const selected = (avatar.outfitStyle || 'jacket') === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setAvatar({ ...avatar, outfitStyle: st.id })}
                          className={`min-h-[38px] px-2 rounded-xl text-xs font-bold cursor-pointer border whitespace-nowrap ${
                            selected
                              ? 'bg-amber-400 text-slate-950 border-amber-200'
                              : 'bg-[#10204b] border-[#3657a6] text-slate-200 hover:bg-[#19306b]'
                          }`}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-1.5">Tanda Wajah 3D</label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {FACE_MARK_OPTIONS.map((fm) => {
                      const selected = (avatar.faceMark || 'none') === fm.id;
                      return (
                        <button
                          key={fm.id}
                          type="button"
                          onClick={() => setAvatar({ ...avatar, faceMark: fm.id })}
                          className={`min-h-[38px] px-2 rounded-xl text-xs font-bold cursor-pointer border whitespace-nowrap ${
                            selected
                              ? 'bg-rose-400 text-slate-950 border-rose-200'
                              : 'bg-[#10204b] border-[#3657a6] text-slate-200 hover:bg-[#19306b]'
                          }`}
                        >
                          {fm.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Colors & Uniform */}
          {activeTab === 'colors' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-2.5 rounded-xl unity-subpanel space-y-2">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold text-slate-200">Warna Baju</span>
                    <input
                      type="color"
                      aria-label="Pilih warna baju kustom"
                      value={avatar.outfitColor}
                      onChange={(e) =>
                        setAvatar({ ...avatar, outfitColor: e.target.value, shirtPatternDataUrl: undefined })
                      }
                      className="w-6 h-6 rounded cursor-pointer bg-slate-900 border border-slate-600"
                    />
                  </div>
                  <div className="flex gap-1.5 flex-wrap">
                    {OUTFIT_SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Baju ${c}`}
                        onClick={() =>
                          setAvatar({ ...avatar, outfitColor: c, shirtPatternDataUrl: undefined })
                        }
                        style={{ backgroundColor: c }}
                        className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                          avatar.outfitColor.toLowerCase() === c && !avatar.shirtPatternDataUrl
                            ? 'border-white scale-110'
                            : 'border-slate-950'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] font-bold text-slate-300">Celana</span>
                    <input
                      type="color"
                      aria-label="Pilih warna celana kustom"
                      value={avatar.pantsColor || '#25324a'}
                      onChange={(e) => setAvatar({ ...avatar, pantsColor: e.target.value })}
                      className="w-5 h-5 rounded cursor-pointer bg-slate-900 border border-slate-600"
                    />
                  </div>
                  <div className="flex gap-1.5 flex-wrap">
                    {PANTS_SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Celana ${c}`}
                        onClick={() => setAvatar({ ...avatar, pantsColor: c })}
                        style={{ backgroundColor: c }}
                        className={`w-5 h-5 rounded-full border-2 cursor-pointer ${
                          (avatar.pantsColor || '#25324a').toLowerCase() === c
                            ? 'border-white scale-110'
                            : 'border-slate-950'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="p-2.5 rounded-xl unity-subpanel">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-200">Aksen & Tas</span>
                  <input
                    type="color"
                    aria-label="Pilih warna aksen kustom"
                    value={avatar.accentColor}
                    onChange={(e) => setAvatar({ ...avatar, accentColor: e.target.value })}
                    className="w-6 h-6 rounded cursor-pointer bg-transparent border-0"
                  />
                </div>
                <div className="flex gap-1.5 flex-wrap">
                  {ACCENT_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Aksen ${c}`}
                      onClick={() => setAvatar({ ...avatar, accentColor: c })}
                      style={{ backgroundColor: c }}
                      className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                        avatar.accentColor.toLowerCase() === c ? 'border-white scale-110' : 'border-transparent'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="p-2.5 rounded-xl unity-subpanel">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-200">Warna Rambut</span>
                  <input
                    type="color"
                    aria-label="Pilih warna rambut kustom"
                    value={avatar.hairColor}
                    onChange={(e) => setAvatar({ ...avatar, hairColor: e.target.value })}
                    className="w-6 h-6 rounded cursor-pointer bg-transparent border-0"
                  />
                </div>
                <div className="flex gap-1.5 flex-wrap">
                  {HAIR_SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Rambut ${c}`}
                      onClick={() => setAvatar({ ...avatar, hairColor: c })}
                      style={{ backgroundColor: c }}
                      className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                        avatar.hairColor.toLowerCase() === c ? 'border-white scale-110' : 'border-transparent'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="p-2.5 rounded-xl unity-subpanel space-y-2.5">
                <div>
                  <span className="block text-xs font-bold text-slate-200 mb-1.5">Kulit & Mata</span>
                  <div className="flex gap-1.5 flex-wrap mb-2">
                    {SKIN_SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Kulit ${c}`}
                        onClick={() => setAvatar({ ...avatar, skinTone: c })}
                        style={{ backgroundColor: c }}
                        className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                          avatar.skinTone.toLowerCase() === c ? 'border-white scale-110' : 'border-transparent'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="flex gap-1.5 flex-wrap">
                    {EYE_SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Mata ${c}`}
                        onClick={() => setAvatar({ ...avatar, eyeColor: c })}
                        style={{ backgroundColor: c }}
                        className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                          avatar.eyeColor.toLowerCase() === c ? 'border-white scale-110' : 'border-transparent'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
