import * as THREE from 'three';
import type {
  CargoModifierId,
  CargoModifierProfile,
  CargoProfile,
  CargoSimState,
  CargoType,
  IntegritySample,
  MatchOutcome,
  PlayerInputState,
  PlayerSimState,
  PlayerSlot,
  ProximityEmoteId,
  RouteConfig,
} from '../types/game';
import { CARGO_MODIFIERS, CARGO_PROFILES } from '../data/routes';
import type { CheckpointNode, GeneratedRoute, PlatformKind, PlatformSegment } from './routeGenerator';
import { soundEngine } from '../audio/soundEngine';
import { hapticEngine } from '../audio/hapticEngine';

export interface SimulationCallbacks {
  onDamage?: (severity: number, isGlass: boolean) => void;
  onSparkleEvent?: (count: number) => void;
  onOutcome?: (outcome: MatchOutcome) => void;
}

export interface VerletNode {
  x: number;
  y: number;
  z: number;
  px: number;
  py: number;
  pz: number;
}

export interface VerletRopeChains {
  p1Chain: VerletNode[];
  p2Chain: VerletNode[];
  chainsBySlot: Partial<Record<PlayerSlot, VerletNode[]>>;
  rescueChain: VerletNode[];
}

interface SupportHit {
  platform: PlatformSegment;
  topY: number;
  localX: number;
  localZ: number;
}

const DEFAULT_NEUTRAL_INPUT: PlayerInputState = {
  moveX: 0,
  moveZ: 0,
  jumpHeld: false,
  jumpJustPressed: false,
  isBracing: false,
  seq: 0,
  camYaw: 0,
};

export class CargoPhysicsWorld {
  public route: RouteConfig;
  public cargoProfile: CargoProfile;
  public cargoModifier: CargoModifierId = 'balanced';
  public modifierProfile: CargoModifierProfile = CARGO_MODIFIERS.balanced;
  public playerSlots: PlayerSlot[];
  public players: PlayerSimState[];
  public p1: PlayerSimState;
  public p2: PlayerSimState;
  public cargo: CargoSimState;
  public elapsedSec = 0;
  public outcome: MatchOutcome = 'playing';
  public warningText: string | null = null;
  public maxStressPeak = 0;
  public syncJumps = 0;
  public lastSyncJumpSec = -10;
  public craftOrbs = 0;
  public totalCraftOrbs = 0;
  public currentLevel = 1;
  public levelName = '';
  public levelNotice: string | null = null;
  public checkpointsReached = 0;
  public totalCheckpoints = 0;
  public checkpointNotice: string | null = null;
  public integrityHistory: IntegritySample[] = [
    { progressPct: 0, integrity: 100, stressPct: 0, elapsedSec: 0 },
  ];

  // 20-bucket (5% each) route performance heatmap tracking
  public segmentTimes: number[] = new Array(20).fill(0);
  public segmentIntegrityLoss: number[] = new Array(20).fill(0);
  public segmentBiomes: string[] = new Array(20).fill('');
  public highestReachedSegment = 0;

  // Proximity coordination state & buff
  public proximityEmoteCount = 0;
  public coordinationBoostSec = 0;
  public proximityRewardCooldown = 0;

  public rescueProgress = 0;
  public activeHangingSlot: PlayerSlot | null = null;
  public dynamicPivotPos: { x: number; y: number; z: number } | null = null;
  public pivotDragTension = 0;

  // Frame telemetry for procedural camera-shake controller
  public activeSurfaceKind: PlatformKind | null = null;
  public localPlayerSpeed = 0;
  public localPlayerGrounded = true;
  public lastLandingImpact = 0;
  public slipImpulse = 0;
  public wobbleIntensity = 0;

  private prevJumpTimeBySlot: Record<PlayerSlot, number> = {
    1: -10,
    2: -10,
    3: -10,
    4: -10,
  };
  private damageCooldown = 0;
  private checkpointNoticeTimer = 0;
  private levelNoticeTimer = 0;
  private hazardWarningText: string | null = null;
  private hazardWarningTimer = 0;
  private lastCheckpoint: CheckpointNode | null = null;
  private lastSampleTime = 0;
  private lastSampleProgress = 0;
  private world: GeneratedRoute;
  private callbacks: SimulationCallbacks;
  private localSlot: PlayerSlot;
  private dynamicWindMult = 1;
  private dynamicWindBiasX = 0;
  private dynamicFrictionMult = 1;

  // Spring-based secondary motion state for fragile cargo sway & bounce
  private springX = 0;
  private springVelX = 0;
  private springY = 0;
  private springVelY = 0;
  private springZ = 0;
  private springVelZ = 0;
  private springPitch = 0;
  private springVelPitch = 0;
  private springRoll = 0;
  private springVelRoll = 0;
  private prevAvgVx = 0;
  private prevAvgVz = 0;
  private wobblePitch = 0;
  private wobbleVelPitch = 0;
  private wobbleRoll = 0;
  private wobbleVelRoll = 0;
  private wobblePhase = 0;

  // Pre-allocated Verlet-integration rope simulation chains (9 nodes = 8 segments each, zero GC)
  private readonly verletNodeCount = 9;
  private verletRopes: VerletRopeChains = {
    p1Chain: [],
    p2Chain: [],
    chainsBySlot: {},
    rescueChain: [],
  };
  private readonly _gripLocalVec = new THREE.Vector3();
  private readonly _gripEuler = new THREE.Euler(0, 0, 0, 'XYZ');

  constructor(
    route: RouteConfig,
    cargoType: CargoType,
    world: GeneratedRoute,
    callbacks: SimulationCallbacks = {},
    localSlot: PlayerSlot = 1,
    activeSlots: PlayerSlot[] = [1, 2],
    cargoModifier: CargoModifierId = 'balanced',
  ) {
    this.route = route;
    this.cargoProfile = CARGO_PROFILES[cargoType];
    this.cargoModifier = cargoModifier;
    this.modifierProfile = CARGO_MODIFIERS[cargoModifier] || CARGO_MODIFIERS.balanced;
    this.world = world;
    this.totalCheckpoints = world.checkpoints.length;
    this.totalCraftOrbs = world.orbs.length;
    this.levelName = world.biomeSequence[0]?.levelTitle || route.name;
    this.callbacks = callbacks;
    this.localSlot = localSlot;

    const cleanSlots = Array.from(new Set(activeSlots)).sort((a, b) => a - b) as PlayerSlot[];
    this.playerSlots = cleanSlots.length >= 2 ? cleanSlots : [1, 2];

    const halfSpan = this.cargoProfile.gripSpan / 2;
    const count = this.playerSlots.length;
    this.players = this.playerSlots.map((slot, idx) => {
      const { lx, lz } = this.getSpawnOffset(idx, count, halfSpan);
      return {
        slot,
        pos: { x: lx, y: 0.05, z: 1.5 + lz },
        vel: { x: 0, y: 0, z: 0 },
        yaw: Math.PI,
        grounded: true,
        isBracing: false,
        isHanging: false,
        isPulling: false,
        isResisting: false,
        ledgePos: null,
        expression: 'neutral',
        slipTimer: 0,
        coyoteTimer: 0,
        jumpBufferTimer: 0,
      };
    });

    this.p1 = this.players[0];
    this.p2 = this.players[1] ?? this.players[0];

    this.cargo = {
      pos: { x: 0, y: 1.05, z: 1.5 },
      tiltPitch: 0,
      tiltRoll: 0,
      twistYaw: 0,
      angularVelYaw: 0,
      integrity: 100,
      crackStage: 0,
      stressRatio: 0,
      isRecovering: false,
      springOffsetX: 0,
      springOffsetY: 0,
      springOffsetZ: 0,
      springPitch: 0,
      springRoll: 0,
      wobblePitch: 0,
      wobbleRoll: 0,
      wobbleIntensity: 0,
    };

    for (const slot of this.playerSlots) {
      const chain: VerletNode[] = [];
      for (let i = 0; i < this.verletNodeCount; i++) {
        chain.push({ x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0 });
      }
      this.verletRopes.chainsBySlot[slot] = chain;
      if (slot === 1) this.verletRopes.p1Chain = chain;
      if (slot === 2) this.verletRopes.p2Chain = chain;
    }
    if (this.verletRopes.p1Chain.length === 0) {
      this.verletRopes.p1Chain = this.verletRopes.chainsBySlot[this.players[0].slot] || [];
    }
    if (this.verletRopes.p2Chain.length === 0) {
      this.verletRopes.p2Chain = this.verletRopes.chainsBySlot[this.players[1].slot] || [];
    }
    for (let i = 0; i < this.verletNodeCount; i++) {
      this.verletRopes.rescueChain.push({ x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0 });
    }
    this.resetVerletChains();
  }

  public get p3(): PlayerSimState | undefined {
    return this.players[2];
  }

  public get p4(): PlayerSimState | undefined {
    return this.players[3];
  }

  public getPlayer(slot: PlayerSlot): PlayerSimState | undefined {
    return this.players.find((p) => p.slot === slot);
  }

  private getSpawnOffset(idx: number, count: number, halfSpan: number): { lx: number; lz: number } {
    if (count <= 2) {
      return { lx: idx === 0 ? -halfSpan : halfSpan, lz: 0 };
    }
    if (count === 3) {
      if (idx === 0) return { lx: -halfSpan, lz: -0.38 };
      if (idx === 1) return { lx: halfSpan, lz: -0.38 };
      return { lx: 0, lz: 0.88 };
    }
    const lx = idx % 2 === 0 ? -halfSpan : halfSpan;
    const lz = idx < 2 ? -0.56 : 0.56;
    return { lx, lz };
  }

  private getCargoAnchorLocal(idx: number, count: number): { ax: number; az: number } {
    const halfGrip = this.cargoProfile.gripSpan * 0.46;
    if (count <= 2) {
      return { ax: idx === 0 ? -halfGrip : halfGrip, az: 0 };
    }
    if (count === 3) {
      if (idx === 0) return { ax: -halfGrip, az: -0.22 };
      if (idx === 1) return { ax: halfGrip, az: -0.22 };
      return { ax: 0, az: 0.42 };
    }
    return {
      ax: idx % 2 === 0 ? -halfGrip : halfGrip,
      az: idx < 2 ? -0.32 : 0.32,
    };
  }

  private initChainLine(
    chain: VerletNode[],
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
  ) {
    const n = chain.length - 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t - Math.sin(t * Math.PI) * 0.14;
      const z = az + (bz - az) * t;
      const node = chain[i];
      node.x = x;
      node.y = y;
      node.z = z;
      node.px = x;
      node.py = y;
      node.pz = z;
    }
  }

  private resetVerletChains() {
    const cosY = Math.cos(this.cargo.twistYaw);
    const sinY = Math.sin(this.cargo.twistYaw);
    const count = this.players.length;

    for (let i = 0; i < count; i++) {
      const pl = this.players[i];
      const chain = this.verletRopes.chainsBySlot[pl.slot];
      if (!chain) continue;
      const { ax, az } = this.getCargoAnchorLocal(i, count);
      const gx = cosY * ax + sinY * az;
      const gz = -sinY * ax + cosY * az;
      this.initChainLine(
        chain,
        pl.pos.x,
        pl.pos.y + 0.78,
        pl.pos.z,
        this.cargo.pos.x + gx,
        this.cargo.pos.y - 0.08,
        this.cargo.pos.z + gz,
      );
    }

    this.initChainLine(
      this.verletRopes.rescueChain,
      this.p1.pos.x,
      this.p1.pos.y + 0.86,
      this.p1.pos.z,
      this.p2.pos.x,
      this.p2.pos.y + 0.86,
      this.p2.pos.z,
    );
  }

  private solveVerletChain(
    chain: VerletNode[],
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    targetTotalLen: number,
    floorMinY: number,
    dt: number,
    stressRatio = 0,
  ) {
    const last = chain.length - 1;
    const n0 = chain[0];
    const nL = chain[last];

    // Soft-reinitialize if endpoints jumped abruptly (e.g., checkpoint respawn or initial frame)
    if (
      Math.hypot(ax - n0.x, ay - n0.y, az - n0.z) > 1.35 ||
      Math.hypot(bx - nL.x, by - nL.y, bz - nL.z) > 1.35
    ) {
      this.initChainLine(chain, ax, ay, az, bx, by, bz);
      return;
    }

    const clampStress = THREE.MathUtils.clamp(stressRatio, 0, 1);
    const dtSq = dt * dt;
    // Higher cargo stress applies stronger Verlet damping & tighter step clamping to eliminate rope jitter
    const damping = THREE.MathUtils.lerp(0.84, 0.62, clampStress);
    const gravityDtSq = -11.5 * dtSq;
    const windDtSq = this.dynamicWindBiasX * 0.04 * (1 - clampStress * 0.5) * dtSq;
    const maxNodeStep = THREE.MathUtils.lerp(0.2, 0.12, clampStress);

    for (let i = 1; i < last; i++) {
      const node = chain[i];
      const vx = THREE.MathUtils.clamp((node.x - node.px) * damping, -maxNodeStep, maxNodeStep);
      const vy = THREE.MathUtils.clamp((node.y - node.py) * damping, -maxNodeStep, maxNodeStep);
      const vz = THREE.MathUtils.clamp((node.z - node.pz) * damping, -maxNodeStep, maxNodeStep);
      node.px = node.x;
      node.py = node.y;
      node.pz = node.z;
      node.x += vx + windDtSq;
      node.y += vy + gravityDtSq;
      node.z += vz;
      if (node.y < floorMinY) node.y = floorMinY;
    }

    n0.x = ax; n0.y = ay; n0.z = az;
    n0.px = ax; n0.py = ay; n0.pz = az;

    nL.x = bx; nL.y = by; nL.z = bz;
    nL.px = bx; nL.py = by; nL.pz = bz;

    const endDist = Math.hypot(bx - ax, by - ay, bz - az);
    const effectiveLen = Math.max(endDist * 1.01, targetTotalLen);
    const segLen = effectiveLen / last;
    const iterations = clampStress > 0.45 ? 10 : 8;

    for (let iter = 0; iter < iterations; iter++) {
      chain[0].x = ax; chain[0].y = ay; chain[0].z = az;
      chain[last].x = bx; chain[last].y = by; chain[last].z = bz;

      for (let i = 0; i < last; i++) {
        const a = chain[i];
        const b = chain[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dy, dz) || 0.0001;
        const diff = (d - segLen) / d;

        if (i === 0) {
          b.x -= dx * diff; b.y -= dy * diff; b.z -= dz * diff;
        } else if (i + 1 === last) {
          a.x += dx * diff; a.y += dy * diff; a.z += dz * diff;
        } else {
          const half = diff * 0.5;
          a.x += dx * half; a.y += dy * half; a.z += dz * half;
          b.x -= dx * half; b.y -= dy * half; b.z -= dz * half;
        }
        if (a.y < floorMinY) a.y = floorMinY;
        if (b.y < floorMinY) b.y = floorMinY;
      }
    }
  }

  public stepVisualVerletRopes(dt: number) {
    if (this.cargoProfile.id !== 'rope') return;
    const safeDt = Math.min(Math.max(dt, 0.001), 0.035);
    const count = this.players.length;
    const isFlexibleRope = true;

    const sx = this.cargo.springOffsetX || 0;
    const sy = this.cargo.springOffsetY || 0;
    const sz = this.cargo.springOffsetZ || 0;
    const pitch = this.cargo.tiltPitch + (this.cargo.springPitch || 0);
    const yaw = this.cargo.twistYaw;
    const roll = this.cargo.tiltRoll + (this.cargo.springRoll || 0);
    this._gripEuler.set(pitch, yaw, roll, 'XYZ');

    let minPlayerY = this.players[0].pos.y;
    for (let i = 1; i < count; i++) {
      if (this.players[i].pos.y < minPlayerY) minPlayerY = this.players[i].pos.y;
    }

    let hungPlayer: PlayerSimState | null = null;
    let closestRescuer: PlayerSimState | null = null;
    let bestRescuerDist = Infinity;

    for (let i = 0; i < count; i++) {
      const pl = this.players[i];
      if (pl.isHanging) hungPlayer = pl;
      const chain = this.verletRopes.chainsBySlot[pl.slot];
      if (!chain) continue;

      const { ax, az } = this.getCargoAnchorLocal(i, count);
      // Match cargoRig.meshGroup grip handle world position cleanly
      this._gripLocalVec.set(ax, -0.1, az).applyEuler(this._gripEuler);
      const cx = this.cargo.pos.x + sx + this._gripLocalVec.x;
      const cy = this.cargo.pos.y + sy + this._gripLocalVec.y;
      const cz = this.cargo.pos.z + sz + this._gripLocalVec.z;

      // Anchor player end at extended hand/grip position pointing toward cargo handle rather than torso core
      const toCargoX = cx - pl.pos.x;
      const toCargoZ = cz - pl.pos.z;
      const planarD = Math.hypot(toCargoX, toCargoZ);
      const dirX = planarD > 0.05 ? toCargoX / planarD : Math.sin(pl.yaw);
      const dirZ = planarD > 0.05 ? toCargoZ / planarD : Math.cos(pl.yaw);
      const handForward = pl.isHanging ? 0.14 : 0.24;
      const handHeight = pl.isHanging ? 1.06 : pl.isBracing ? 0.74 : 0.85;
      const px = pl.pos.x + dirX * handForward;
      const py = pl.pos.y + handHeight;
      const pz = pl.pos.z + dirZ * handForward;

      const stress = THREE.MathUtils.clamp(this.cargo.stressRatio, 0, 1);
      const pDist = Math.hypot(cx - px, cy - py, cz - pz);
      const baseSlack = isFlexibleRope ? Math.max(0.05, 0.42 - pDist * 0.14) : Math.max(0.02, 0.18 - pDist * 0.08);
      const extraSlack = baseSlack * (1 - Math.min(0.85, stress * 0.85));
      const maxChain = isFlexibleRope ? 3.1 : 2.35;
      const rest = THREE.MathUtils.clamp(pDist + extraSlack, 0.35, maxChain);
      const localFloor = pl.isHanging
        ? Math.min(py, cy) - 0.8
        : Math.max(minPlayerY + 0.05, Math.min(py, cy) - (isFlexibleRope ? 0.42 : 0.24));
      this.solveVerletChain(chain, px, py, pz, cx, cy, cz, rest, localFloor, safeDt, stress);
    }

    if (hungPlayer) {
      for (const pl of this.players) {
        if (pl.slot === hungPlayer.slot || pl.isHanging) continue;
        const d = Math.hypot(pl.pos.x - hungPlayer.pos.x, pl.pos.z - hungPlayer.pos.z);
        if (d < bestRescuerDist) {
          bestRescuerDist = d;
          closestRescuer = pl;
        }
      }
      if (closestRescuer) {
        const span = Math.hypot(
          closestRescuer.pos.x - hungPlayer.pos.x,
          closestRescuer.pos.y - hungPlayer.pos.y,
          closestRescuer.pos.z - hungPlayer.pos.z,
        );
        const rescueRest = Math.max(span * 1.03, this.cargoProfile.gripSpan * 0.85);
        this.solveVerletChain(
          this.verletRopes.rescueChain,
          hungPlayer.pos.x,
          hungPlayer.pos.y + 1.06,
          hungPlayer.pos.z,
          closestRescuer.pos.x,
          closestRescuer.pos.y + 0.86,
          closestRescuer.pos.z,
          rescueRest,
          Math.min(hungPlayer.pos.y, closestRescuer.pos.y) - 0.65,
          safeDt,
          Math.max(0.55, this.cargo.stressRatio),
        );

        // Bend mid-node across Dynamic Pivot Point at the chasm rim so rope visibly hooks over the ledge lip
        if (this.dynamicPivotPos) {
          const midIdx = Math.floor(this.verletRopes.rescueChain.length / 2);
          const pivotNode = this.verletRopes.rescueChain[midIdx];
          if (pivotNode) {
            pivotNode.x = THREE.MathUtils.lerp(pivotNode.x, this.dynamicPivotPos.x, 0.72);
            pivotNode.y = Math.max(pivotNode.y, this.dynamicPivotPos.y + 0.09);
            pivotNode.z = THREE.MathUtils.lerp(pivotNode.z, this.dynamicPivotPos.z, 0.72);
          }
        }
      }
    }
  }

  public getCargoWeightProfile(): { weightFactor: number; isFragile: boolean } {
    const id = this.cargoProfile.id;
    if (id === 'rope') return { weightFactor: 0.52, isFragile: false };
    if (id === 'glass') return { weightFactor: 0.78, isFragile: true };
    if (id === 'crystal') return { weightFactor: 0.85, isFragile: true };
    if (id === 'timber') return { weightFactor: 1.14, isFragile: false };
    if (id === 'barrel') return { weightFactor: 1.22, isFragile: false };
    return { weightFactor: 1.42, isFragile: false };
  }

  public getCargoGroundSurface(): { y: number; kind: PlatformKind } | null {
    const hit = this.findSupportingPlatform(
      this.cargo.pos.x,
      this.cargo.pos.y + 0.55,
      this.cargo.pos.z,
    );
    return hit ? { y: hit.topY, kind: hit.platform.kind } : null;
  }

  public getVerletRopes(): VerletRopeChains {
    return this.verletRopes;
  }

  public setDynamicWeather(windMult: number, frictionMult: number, windBiasX = 0) {
    this.dynamicWindMult = windMult;
    this.dynamicFrictionMult = frictionMult;
    this.dynamicWindBiasX = windBiasX;
  }

  public getProximityDist(): number {
    let minD = Infinity;
    for (let i = 0; i < this.players.length; i++) {
      for (let j = i + 1; j < this.players.length; j++) {
        const d = Math.hypot(
          this.players[j].pos.x - this.players[i].pos.x,
          this.players[j].pos.z - this.players[i].pos.z,
        );
        if (d < minD) minD = d;
      }
    }
    return Number.isFinite(minD) ? minD : 0;
  }

  public isInProximityRange(): boolean {
    const dist = this.getProximityDist();
    return dist <= this.cargoProfile.gripSpan + 0.25 && this.players.some((p) => p.grounded);
  }

  public applyProximityCoordinationReward(emoteLabel: string, emoteId?: ProximityEmoteId): boolean {
    if (!this.isInProximityRange()) return false;
    this.proximityEmoteCount++;
    this.callbacks.onSparkleEvent?.(16);

    let healPct = 4.0;
    let boostSec = 4.0;
    let feedbackMsg = `Koordinasi Kompak (${emoteLabel}) · +4% Utuh & Stabil!`;

    if (emoteId === 'high_five') {
      healPct = 3.5;
      boostSec = 4.5;
      this.wobblePitch *= 0.55;
      this.wobbleRoll *= 0.55;
      this.wobbleVelPitch *= 0.45;
      this.wobbleVelRoll *= 0.45;
      feedbackMsg = `High-Five! +3.5% Utuh & Stabil Tim!`;
    } else if (emoteId === 'pat_back') {
      healPct = 4.0;
      boostSec = 5.0;
      this.wobblePitch *= 0.25;
      this.wobbleRoll *= 0.25;
      this.wobbleVelPitch *= 0.2;
      this.wobbleVelRoll *= 0.2;
      this.wobbleIntensity *= 0.3;
      this.springVelPitch *= 0.35;
      this.springVelRoll *= 0.35;
      feedbackMsg = `Tepuk Bahu! Guncangan Redam & +4% Utuh!`;
    } else if (emoteId === 'panic_flail') {
      healPct = 2.0;
      boostSec = 4.5;
      this.springVelRoll += (Math.random() > 0.5 ? 1 : -1) * 1.35;
      this.wobbleVelPitch += 0.65;
      feedbackMsg = `Panik Kocak! +2% Utuh & Semangat Tim!`;
    }

    this.coordinationBoostSec = Math.max(this.coordinationBoostSec, boostSec);
    const rewarded = this.proximityRewardCooldown <= 0;
    if (rewarded) {
      this.cargo.integrity = Math.min(100, this.cargo.integrity + healPct);
      this.proximityRewardCooldown = 9.0;
      this.checkpointNotice = feedbackMsg;
      this.checkpointNoticeTimer = 2.8;
    } else {
      this.checkpointNotice =
        emoteId === 'pat_back'
          ? `Tepuk Bahu · Ayunan Diredam!`
          : `Sinergi Tim (${emoteLabel}) · Fokus Stabil +25%!`;
      this.checkpointNoticeTimer = 2.0;
    }
    return rewarded;
  }

  public isPlayerIdle(slot: PlayerSlot): boolean {
    const p = this.getPlayer(slot) ?? this.p1;
    return p.grounded && Math.hypot(p.vel.x, p.vel.z) < 0.55;
  }

  private computePlatformTopY(p: PlatformSegment, localX: number, localZ: number): number {
    let topY = p.currY;
    if (p.slopeX) {
      topY += -localZ * Math.tan(p.slopeX);
    }
    if (p.kind === 'seesaw') {
      topY += localX * Math.sin(p.currRoll);
    } else if (p.kind === 'roller_beam') {
      const rNorm = Math.min(1, Math.abs(localX) / Math.max(0.45, p.width * 0.5));
      topY -= (1 - Math.sqrt(Math.max(0, 1 - rNorm * rNorm))) * 0.42;
    }
    return topY;
  }

  private clampToPlatformFootprint(
    pos: { x: number; y: number; z: number },
    p: PlatformSegment,
    margin = 0.28,
  ): number {
    const dx = pos.x - p.currX;
    const dz = pos.z - p.currZ;

    if (p.kind === 'turntable' || p.kind === 'stone_pillar') {
      const safeR = Math.max(0.35, p.width * 0.5 - margin);
      const r = Math.hypot(dx, dz);
      if (r > safeR && r > 0.001) {
        pos.x = p.currX + (dx / r) * safeR;
        pos.z = p.currZ + (dz / r) * safeR;
      }
      return p.currY;
    }

    const cosH = Math.cos(p.headingYaw);
    const sinH = Math.sin(p.headingYaw);
    let localX = dx * cosH - dz * sinH;
    let localZ = dx * sinH + dz * cosH;

    const safeW = Math.max(0.25, p.width * 0.5 - margin);
    const safeD = Math.max(0.25, p.depth * 0.5 - margin);
    localX = THREE.MathUtils.clamp(localX, -safeW, safeW);
    localZ = THREE.MathUtils.clamp(localZ, -safeD, safeD);

    pos.x = p.currX + (localX * cosH + localZ * sinH);
    pos.z = p.currZ + (-localX * sinH + localZ * cosH);
    return this.computePlatformTopY(p, localX, localZ);
  }

  private findSupportingPlatform(x: number, y: number, z: number, prevY?: number): SupportHit | null {
    let best: SupportHit | null = null;
    let bestTop = -999;
    const upperY = prevY !== undefined ? Math.max(y, prevY) : y;

    for (const p of this.world.platforms) {
      if (!p.active) continue;
      const dx = x - p.currX;
      const dz = z - p.currZ;
      if (Math.abs(dx) > 12 || Math.abs(dz) > 12) continue;

      if (p.kind === 'turntable' || p.kind === 'stone_pillar') {
        const r = Math.hypot(dx, dz);
        if (r <= p.width * 0.52 + 0.24) {
          const topY = p.currY;
          if (upperY >= topY - 0.95 && y <= topY + 0.5 && topY > bestTop) {
            bestTop = topY;
            best = { platform: p, topY, localX: dx, localZ: dz };
          }
        }
        continue;
      }

      const cosH = Math.cos(p.headingYaw);
      const sinH = Math.sin(p.headingYaw);
      const localX = dx * cosH - dz * sinH;
      const localZ = dx * sinH + dz * cosH;

      const halfW = p.width / 2 + 0.22;
      const halfD = p.depth / 2 + 0.24;
      if (Math.abs(localX) <= halfW && Math.abs(localZ) <= halfD) {
        const topY = this.computePlatformTopY(p, localX, localZ);
        if (upperY >= topY - 0.95 && y <= topY + 0.5 && topY > bestTop) {
          bestTop = topY;
          best = { platform: p, topY, localX, localZ };
        }
      }
    }
    return best;
  }

  private enforcePlatformClearance(
    pos: { x: number; y: number; z: number },
    playerRadius = 0.36,
    isHangingState = false,
  ) {
    const checkTopOffset = isHangingState ? 0.95 : 1.05;
    const checkBottomOffset = 0.02;

    for (const p of this.world.platforms) {
      if (!p.active) continue;
      const dx = pos.x - p.currX;
      const dz = pos.z - p.currZ;
      if (Math.abs(dx) > 13 || Math.abs(dz) > 13) continue;

      if (p.kind === 'turntable' || p.kind === 'stone_pillar') {
        const slabBottom = p.currY - p.height - 0.2;
        const slabTop = p.currY - 0.12;
        if (pos.y + checkBottomOffset >= slabTop || pos.y + checkTopOffset <= slabBottom) continue;

        const minR = p.width * 0.5 + playerRadius;
        const r = Math.hypot(dx, dz);
        if (r < minR) {
          const inv = r > 0.001 ? 1 / r : 1;
          const nx = r > 0.001 ? dx * inv : 1;
          const nz = r > 0.001 ? dz * inv : 0;
          pos.x = p.currX + nx * minR;
          pos.z = p.currZ + nz * minR;
        }
        continue;
      }

      const cosH = Math.cos(p.headingYaw);
      const sinH = Math.sin(p.headingYaw);
      let localX = dx * cosH - dz * sinH;
      let localZ = dx * sinH + dz * cosH;

      const limitW = p.width * 0.5 + playerRadius;
      const limitD = p.depth * 0.5 + playerRadius;

      if (Math.abs(localX) < limitW && Math.abs(localZ) < limitD) {
        const surfaceY = this.computePlatformTopY(p, localX, localZ);
        const slabTop = surfaceY - 0.12;
        const slabBottom = surfaceY - p.height - 0.2;
        if (pos.y + checkBottomOffset >= slabTop || pos.y + checkTopOffset <= slabBottom) continue;

        const penX = limitW - Math.abs(localX);
        const penZ = limitD - Math.abs(localZ);
        if (penX < penZ) {
          localX = (localX >= 0 ? 1 : -1) * limitW;
        } else {
          localZ = (localZ >= 0 ? 1 : -1) * limitD;
        }
        pos.x = p.currX + (localX * cosH + localZ * sinH);
        pos.z = p.currZ + (-localX * sinH + localZ * cosH);
      }
    }
  }

  private updatePlayer(
    player: PlayerSimState,
    input: PlayerInputState,
    dt: number,
    gravity: number,
  ): { landedImpact: number; onHazard: boolean; jumped: boolean } {
    const camYaw = input.camYaw || 0;
    const sinY = Math.sin(camYaw);
    const cosY = Math.cos(camYaw);

    const worldDirX = input.moveX * cosY + input.moveZ * sinY;
    const worldDirZ = -input.moveX * sinY + input.moveZ * cosY;

    const wasBracing = player.isBracing;
    player.isBracing = input.isBracing;
    if (!wasBracing && player.isBracing && player.slot === this.localSlot) {
      soundEngine.playBrace();
      hapticEngine.triggerBrace();
    }
    const maxSpeed = (player.isBracing ? 2.55 : 4.75) * this.modifierProfile.speedMult;
    const targetVx = worldDirX * maxSpeed;
    const targetVz = worldDirZ * maxSpeed;

    const supportHit = this.findSupportingPlatform(player.pos.x, player.pos.y, player.pos.z);
    let localFriction = this.route.friction * this.dynamicFrictionMult;
    let slopePushX = 0;
    let slopePushZ = 0;

    if (supportHit) {
      const support = supportHit.platform;
      if (support.kind === 'ice') localFriction = 0.16;
      else if (support.kind === 'puddle') localFriction = 0.26;
      if (support.kind === 'turntable' && support.spinSpeed) {
        const dAng = support.spinSpeed * dt;
        const rX = player.pos.x - support.currX;
        const rZ = player.pos.z - support.currZ;
        player.pos.x = support.currX + (rX * Math.cos(dAng) - rZ * Math.sin(dAng));
        player.pos.z = support.currZ + (rX * Math.sin(dAng) + rZ * Math.cos(dAng));
      } else if (support.kind === 'roller_beam' && support.spinSpeed) {
        const rollPush = support.spinSpeed * 1.48;
        player.vel.x += Math.cos(support.headingYaw) * rollPush * dt * 4.5;
        player.vel.z += -Math.sin(support.headingYaw) * rollPush * dt * 4.5;
        localFriction = Math.min(localFriction, 0.52);
      }
      if (support.slopeX) {
        const slopeSign = support.slopeX > 0 ? 1 : -1;
        const pushMag = this.cargoProfile.slopePushFactor * 2.2;
        slopePushX = Math.sin(support.headingYaw) * slopeSign * pushMag;
        slopePushZ = Math.cos(support.headingYaw) * slopeSign * pushMag;
      }
      if (support.kind === 'fragile' && support.fragileTimer === 0) {
        support.fragileTimer = 0.01;
      }
      if (support.kind === 'seesaw') {
        const torqueOffset = -supportHit.localX * 0.24;
        support.currRoll = THREE.MathUtils.clamp(
          THREE.MathUtils.damp(support.currRoll, torqueOffset, 3.2, dt),
          -0.25,
          0.25,
        );
      }
    }

    const accelRate = player.grounded ? 10.5 * localFriction : 5.8;
    player.vel.x = THREE.MathUtils.damp(player.vel.x, targetVx + slopePushX, accelRate, dt);
    player.vel.z = THREE.MathUtils.damp(player.vel.z, targetVz + slopePushZ, accelRate, dt);

    const baseWind =
      Math.sin(this.elapsedSec * this.route.windFrequency * 2.2) *
      this.route.windStrength *
      this.dynamicWindMult;
    const windX = (baseWind + this.dynamicWindBiasX) * (player.isBracing ? 0.35 : 0.78);
    player.vel.x += windX * dt;

    if (player.grounded) {
      player.coyoteTimer = 0.11;
    } else {
      player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
    }

    if (input.jumpJustPressed) {
      player.jumpBufferTimer = 0.12;
    } else {
      player.jumpBufferTimer = Math.max(0, player.jumpBufferTimer - dt);
    }

    let jumped = false;
    if (player.jumpBufferTimer > 0 && player.coyoteTimer > 0) {
      player.vel.y = 7.45 * Math.sqrt(this.route.gravityScale);
      player.grounded = false;
      player.coyoteTimer = 0;
      player.jumpBufferTimer = 0;
      jumped = true;

      this.prevJumpTimeBySlot[player.slot] = this.elapsedSec;
      let isSync = false;
      for (const other of this.players) {
        if (other.slot === player.slot) continue;
        if (Math.abs(this.elapsedSec - this.prevJumpTimeBySlot[other.slot]) < 0.26) {
          isSync = true;
          break;
        }
      }
      if (isSync && this.elapsedSec - this.lastSyncJumpSec > 0.32) {
        this.syncJumps++;
        this.lastSyncJumpSec = this.elapsedSec;
        this.callbacks.onSparkleEvent?.(16);
      }
      soundEngine.playJump(isSync);
      if (player.slot === this.localSlot) {
        hapticEngine.triggerJump(isSync);
      }
    }

    player.vel.y -= gravity * dt;

    const prevY = player.pos.y;
    player.pos.x += player.vel.x * dt;
    player.pos.y += player.vel.y * dt;
    player.pos.z += player.vel.z * dt;

    const horizSpeed = Math.hypot(player.vel.x, player.vel.z);
    if (horizSpeed > 0.35) {
      const targetYaw = Math.atan2(player.vel.x, player.vel.z);
      let diff = targetYaw - player.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      player.yaw += diff * Math.min(1, dt * 10);
    }

    let landedImpact = 0;
    let onHazard = false;
    const postHit = this.findSupportingPlatform(player.pos.x, player.pos.y, player.pos.z, prevY);

    if (postHit && player.vel.y <= 0) {
      const surfaceY = postHit.topY;
      if (player.pos.y <= surfaceY + 0.12) {
        if (!player.grounded) {
          landedImpact = Math.abs(player.vel.y);
        }
        player.pos.y = surfaceY;
        player.vel.y = 0;
        player.grounded = true;

        if (postHit.platform.kind === 'bounce') {
          player.vel.y = 10.6;
          player.grounded = false;
          soundEngine.playJump(true);
        } else if (postHit.platform.kind === 'fragile' || postHit.platform.telegraphing) {
          onHazard = true;
        }
      }
    } else if (!postHit && player.grounded) {
      player.grounded = false;
    }

    if (!postHit || player.vel.y > 0) {
      this.enforcePlatformClearance(player.pos, 0.34, false);
    }

    if (player.slipTimer > 0) player.slipTimer -= dt;
    if (localFriction < 0.3 && horizSpeed > 3.1) {
      player.slipTimer = 0.25;
    }

    return { landedImpact, onHazard, jumped };
  }

  public step(input1: PlayerInputState, input2: PlayerInputState, rawDt: number) {
    this.stepMulti({ 1: input1, 2: input2 }, rawDt);
  }

  public stepMulti(inputsBySlot: Partial<Record<PlayerSlot, PlayerInputState>>, rawDt: number) {
    if (this.outcome !== 'playing') return;
    const dt = Math.min(rawDt, 0.05);
    this.elapsedSec += dt;
    if (this.damageCooldown > 0) this.damageCooldown -= dt;
    if (this.coordinationBoostSec > 0) this.coordinationBoostSec = Math.max(0, this.coordinationBoostSec - dt);
    if (this.proximityRewardCooldown > 0) this.proximityRewardCooldown = Math.max(0, this.proximityRewardCooldown - dt);
    if (this.checkpointNoticeTimer > 0) {
      this.checkpointNoticeTimer -= dt;
      if (this.checkpointNoticeTimer <= 0) {
        this.checkpointNotice = null;
      }
    }
    if (this.levelNoticeTimer > 0) {
      this.levelNoticeTimer -= dt;
      if (this.levelNoticeTimer <= 0) {
        this.levelNotice = null;
      }
    }
    if (this.hazardWarningTimer > 0) {
      this.hazardWarningTimer -= dt;
      if (this.hazardWarningTimer <= 0) {
        this.hazardWarningText = null;
      }
    }

    const gravity = 18.5 * this.route.gravityScale;
    const count = this.players.length;
    this.lastLandingImpact = 0;
    this.slipImpulse = 0;
    for (const pl of this.players) {
      pl.isPulling = false;
      pl.isResisting = false;
    }

    const stepResults = this.players.map((pl) => {
      if (pl.isHanging) return { landedImpact: 0, onHazard: false, jumped: false };
      return this.updatePlayer(pl, inputsBySlot[pl.slot] ?? DEFAULT_NEUTRAL_INPUT, dt, gravity);
    });

    const sups = this.players.map((pl) =>
      this.findSupportingPlatform(pl.pos.x, pl.pos.y, pl.pos.z),
    );

    const localIdx = Math.max(0, this.players.findIndex((p) => p.slot === this.localSlot));
    const localPl = this.players[localIdx] ?? this.p1;
    const localSup = sups[localIdx] ?? sups.find((s) => s !== null) ?? null;
    this.activeSurfaceKind = localSup ? localSup.platform.kind : null;
    this.localPlayerSpeed = Math.hypot(localPl.vel.x, localPl.vel.z);
    this.localPlayerGrounded = localPl.grounded;
    this.lastLandingImpact = stepResults.reduce((m, r) => Math.max(m, r.landedImpact), 0);
    if (localSup?.platform.kind === 'bounce' && !localPl.grounded && localPl.vel.y > 7) {
      this.lastLandingImpact = Math.max(this.lastLandingImpact, 5.5);
    }
    if (localPl.slipTimer > 0.2) {
      this.slipImpulse = Math.max(this.slipImpulse, 0.38);
    }

    // 1. Cliff-Hang Detection (supports 2-4 players; rescuer can ALSO slip & fall off edge!)
    const anyAlreadyHanging = this.players.some((p) => p.isHanging);
    if (!anyAlreadyHanging) {
      const groundedAnchorIdx = this.players.findIndex((p, i) => p.grounded && sups[i] !== null);
      if (groundedAnchorIdx !== -1) {
        const anchor = this.players[groundedAnchorIdx];
        for (let i = 0; i < count; i++) {
          const pl = this.players[i];
          if (i === groundedAnchorIdx) continue;
          if (!sups[i] && !pl.grounded && pl.pos.y < anchor.pos.y - 0.48) {
            pl.isHanging = true;
            pl.vel = { x: 0, y: 0, z: 0 };
            pl.ledgePos = { ...anchor.pos };
            this.rescueProgress = 0.14;
            this.activeHangingSlot = pl.slot;
            this.warningText = `P${pl.slot} Bergantung! Dekati & Tahan untuk Menarik!`;
            break;
          }
        }
      }
    }

    const hungIdx = this.players.findIndex((p) => p.isHanging);
    if (hungIdx !== -1) {
      const hung = this.players[hungIdx];
      this.activeHangingSlot = hung.slot;

      // Closest standing partner acts as primary rescuer, but ANY standing teammates contribute
      let primaryRescuerIdx = -1;
      let bestDist = Infinity;
      for (let i = 0; i < count; i++) {
        if (i === hungIdx || this.players[i].isHanging) continue;
        const cand = this.players[i];
        if (!sups[i] && !cand.grounded && cand.pos.y < hung.pos.y + 0.15) continue;
        const d = Math.hypot(cand.pos.x - hung.pos.x, cand.pos.z - hung.pos.z);
        if (d < bestDist) {
          bestDist = d;
          primaryRescuerIdx = i;
        }
      }

      if (primaryRescuerIdx === -1) {
        // Every standing rescuer fell off the ledge too!
        hung.isHanging = false;
        this.activeHangingSlot = null;
        this.dynamicPivotPos = null;
        this.pivotDragTension = 0;
        this.rescueProgress = 0;
      } else {
        const rescuer = this.players[primaryRescuerIdx];
        const rescuerSup = sups[primaryRescuerIdx];
        const rescuerInput = inputsBySlot[rescuer.slot] ?? DEFAULT_NEUTRAL_INPUT;
        const hungInput = inputsBySlot[hung.slot] ?? DEFAULT_NEUTRAL_INPUT;

        // Compute Dynamic Pivot Point at the chasm/ledge rim between standing rescuer & hanging partner
        const toHungX = hung.pos.x - rescuer.pos.x;
        const toHungZ = hung.pos.z - rescuer.pos.z;
        const dH = Math.max(0.05, Math.hypot(toHungX, toHungZ));
        const baseEdgeDist = THREE.MathUtils.clamp(this.cargoProfile.gripSpan * 0.72, 1.35, 2.25);

        let pivotX = (rescuer.pos.x + hung.pos.x) * 0.5;
        let pivotZ = (rescuer.pos.z + hung.pos.z) * 0.5;
        const ledgeTopY = rescuerSup ? rescuerSup.topY : rescuer.pos.y;
        if (rescuerSup) {
          const edgeProbe = { x: hung.pos.x, y: ledgeTopY, z: hung.pos.z };
          this.clampToPlatformFootprint(edgeProbe, rescuerSup.platform, 0.06);
          pivotX = edgeProbe.x;
          pivotZ = edgeProbe.z;
        } else if (hung.ledgePos) {
          pivotX = hung.ledgePos.x;
          pivotZ = hung.ledgePos.z;
        }
        this.dynamicPivotPos = { x: pivotX, y: ledgeTopY, z: pivotZ };

        // Hanging partner retains responsive joystick & directional-key swing + scramble-climb control
        const camYawH = hungInput.camYaw || 0;
        const hDirX = hungInput.moveX * Math.cos(camYawH) + hungInput.moveZ * Math.sin(camYawH);
        const hDirZ = -hungInput.moveX * Math.sin(camYawH) + hungInput.moveZ * Math.cos(camYawH);
        const hInputMag = Math.hypot(hDirX, hDirZ);

        const radX = toHungX / dH;
        const radZ = toHungZ / dH;
        const tanX = -radZ;
        const tanZ = radX;
        const tangDot = hDirX * tanX + hDirZ * tanZ;
        const towardRescuerDot = -(hDirX * radX + hDirZ * radZ);

        const swingAngle = tangDot * 2.35 * dt;
        const cosSw = Math.cos(swingAngle);
        const sinSw = Math.sin(swingAngle);
        const swungX = radX * cosSw - radZ * sinSw;
        const swungZ = radX * sinSw + radZ * cosSw;
        const effEdgeDist = THREE.MathUtils.clamp(
          baseEdgeDist * (1 - towardRescuerDot * 0.24),
          1.12,
          2.35,
        );

        hung.pos.x = rescuer.pos.x + swungX * effEdgeDist;
        hung.pos.z = rescuer.pos.z + swungZ * effEdgeDist;
        hung.pos.y =
          THREE.MathUtils.lerp(ledgeTopY - 0.94, ledgeTopY + 0.08, this.rescueProgress) +
          Math.sin(this.elapsedSec * 5.2) * 0.03;
        hung.vel.x = tanX * tangDot * 2.4;
        hung.vel.y = 0;
        hung.vel.z = tanZ * tangDot * 2.4;
        hung.yaw = Math.atan2(-swungX, -swungZ);

        this.enforcePlatformClearance(hung.pos, 0.4, true);

        const camYawR = rescuerInput.camYaw || 0;
        const wDirX = rescuerInput.moveX * Math.cos(camYawR) + rescuerInput.moveZ * Math.sin(camYawR);
        const wDirZ = -rescuerInput.moveX * Math.sin(camYawR) + rescuerInput.moveZ * Math.cos(camYawR);
        const dotDir = wDirX * swungX + wDirZ * swungZ;
        // Negative dotDir means rescuer actively pulls BACK away from the chasm edge
        const pullBackEffort = Math.max(0, -dotDir);
        const activeAssistMove = Math.abs(dotDir) > 0.14;
        const activelyHoisting =
          rescuer.isBracing || pullBackEffort > 0.14 || rescuerInput.jumpJustPressed;
        const hungSelfAssist =
          hInputMag > 0.16 || hungInput.isBracing || hungInput.jumpHeld || hungInput.jumpJustPressed;

        // Dynamic Pivot Point Drag: automatically drags standing player(s) toward the chasm rim unless resisting!
        const stressFactor = 1 + THREE.MathUtils.clamp(this.cargo.stressRatio, 0, 1) * 0.48;
        const toPivotX = pivotX - rescuer.pos.x;
        const toPivotZ = pivotZ - rescuer.pos.z;
        const pDist = Math.max(0.05, Math.hypot(toPivotX, toPivotZ));
        const dragDirX = pDist > 0.12 ? toPivotX / pDist : swungX;
        const dragDirZ = pDist > 0.12 ? toPivotZ / pDist : swungZ;

        const isResistingPivot = rescuer.isBracing || pullBackEffort > 0.15;
        rescuer.isResisting = isResistingPivot;
        rescuer.isPulling = true;

        const baseDragAccel = (rescuer.grounded ? 4.85 : 5.65) * stressFactor;
        const resistMitigation = rescuer.isBracing && pullBackEffort > 0.2
          ? 0.14
          : rescuer.isBracing
            ? 0.32
            : pullBackEffort > 0.2
              ? 0.42
              : 1.0;
        const netDragAccel = baseDragAccel * resistMitigation * dt;
        rescuer.vel.x += dragDirX * netDragAccel;
        rescuer.vel.z += dragDirZ * netDragAccel;

        const edgeDangerProx = 1 - THREE.MathUtils.clamp((pDist - 0.15) / 2.2, 0, 1);
        this.pivotDragTension = THREE.MathUtils.clamp(
          0.42 + edgeDangerProx * 0.4 + (isResistingPivot ? 0.16 : 0.04) + (stressFactor - 1) * 0.35,
          0,
          1,
        );
        this.warningText = isResistingPivot
          ? `Menahan Tarikan Jurang (${Math.round(this.rescueProgress * 100)}%)!`
          : `P${hung.slot} Menarik ke Jurang! Tahan Stabilkan / Tarik Mundur!`;

        if (hungInput.jumpJustPressed) {
          this.rescueProgress = Math.min(1, this.rescueProgress + 0.09);
          soundEngine.playRopeStrain();
        }

        // Rescuer keeps eyes/hands locked toward the chasm pivot while bracing-resistance / bracing-heave runs
        if (isResistingPivot || Math.hypot(rescuer.vel.x, rescuer.vel.z) < 1.35) {
          const facePartnerYaw = Math.atan2(swungX, swungZ);
          let yDiff = facePartnerYaw - rescuer.yaw;
          while (yDiff > Math.PI) yDiff -= Math.PI * 2;
          while (yDiff < -Math.PI) yDiff += Math.PI * 2;
          rescuer.yaw += yDiff * Math.min(1, dt * 10);
        }

        // Any other standing players nearby also experience milder pivot drag & can resist/help pull
        let pullingCount = activelyHoisting ? 1 : 0;
        for (let i = 0; i < count; i++) {
          if (i === hungIdx || i === primaryRescuerIdx || this.players[i].isHanging) continue;
          const helper = this.players[i];
          const hInput = inputsBySlot[helper.slot] ?? DEFAULT_NEUTRAL_INPUT;
          const distToPivot = Math.hypot(pivotX - helper.pos.x, pivotZ - helper.pos.z);
          if (distToPivot < baseEdgeDist + 2.8) {
            const hCam = hInput.camYaw || 0;
            const hwX = hInput.moveX * Math.cos(hCam) + hInput.moveZ * Math.sin(hCam);
            const hwZ = -hInput.moveX * Math.sin(hCam) + hInput.moveZ * Math.cos(hCam);
            const hDotEdge = hwX * swungX + hwZ * swungZ;
            const helperResisting = hInput.isBracing || hDotEdge < -0.15;
            const hDragDirX = (pivotX - helper.pos.x) / Math.max(0.1, distToPivot);
            const hDragDirZ = (pivotZ - helper.pos.z) / Math.max(0.1, distToPivot);
            const hDrag = 2.6 * stressFactor * (helperResisting ? 0.25 : 0.85) * dt;
            helper.vel.x += hDragDirX * hDrag;
            helper.vel.z += hDragDirZ * hDrag;
            helper.isResisting = helperResisting;
            helper.isPulling = true;
            if (helperResisting || Math.hypot(hInput.moveX, hInput.moveZ) > 0.18) {
              pullingCount++;
            }
          }
        }

        if (pullingCount > 0 || hungSelfAssist) {
          const rescuerRate =
            pullingCount > 0
              ? (rescuer.isBracing ? 0.94 : pullBackEffort > 0.14 ? 0.8 : activeAssistMove ? 0.62 : 0.42) *
                (1 + Math.max(0, pullingCount - 1) * 0.35)
              : 0;
          const selfRate = hungSelfAssist
            ? (hungInput.isBracing || hungInput.jumpHeld ? 0.44 : 0.34) + Math.max(0, towardRescuerDot) * 0.18
            : 0;
          this.rescueProgress = Math.min(1, this.rescueProgress + (rescuerRate + selfRate) * dt);
          if (rescuer.isBracing || activeAssistMove || hungInput.isBracing) {
            soundEngine.playRopeStrain();
          }
        } else {
          this.rescueProgress = Math.max(0.08, this.rescueProgress - 0.04 * dt);
        }

        if (this.rescueProgress >= 1) {
          hung.isHanging = false;
          hung.ledgePos = null;
          hung.grounded = true;
          hung.vel = { x: 0, y: 0, z: 0 };
          this.activeHangingSlot = null;
          this.dynamicPivotPos = null;
          this.pivotDragTension = 0;

          if (rescuerSup) {
            const p = rescuerSup.platform;
            const toCenterX = p.currX - rescuer.pos.x;
            const toCenterZ = p.currZ - rescuer.pos.z;
            const cDist = Math.hypot(toCenterX, toCenterZ);
            const stepX = cDist > 0.1 ? (toCenterX / cDist) * 0.78 : -(toHungX / dH) * 0.75;
            const stepZ = cDist > 0.1 ? (toCenterZ / cDist) * 0.78 : -(toHungZ / dH) * 0.75;
            hung.pos.x = rescuer.pos.x + stepX;
            hung.pos.z = rescuer.pos.z + stepZ;

            let landedY = this.clampToPlatformFootprint(hung.pos, p, 0.34);
            const sepX = hung.pos.x - rescuer.pos.x;
            const sepZ = hung.pos.z - rescuer.pos.z;
            const sepDist = Math.hypot(sepX, sepZ);
            if (sepDist < 0.72) {
              const nx = sepDist > 0.01 ? sepX / sepDist : -(toHungX / dH);
              const nz = sepDist > 0.01 ? sepZ / sepDist : -(toHungZ / dH);
              hung.pos.x = rescuer.pos.x + nx * 0.72;
              hung.pos.z = rescuer.pos.z + nz * 0.72;
              landedY = this.clampToPlatformFootprint(hung.pos, p, 0.3);
            }
            const verifiedSup = this.findSupportingPlatform(hung.pos.x, landedY + 0.45, hung.pos.z);
            hung.pos.y = verifiedSup ? verifiedSup.topY : landedY;
            this.enforcePlatformClearance(hung.pos, 0.34, false);
          } else {
            hung.pos.x = rescuer.pos.x - (toHungX / dH) * 0.75;
            hung.pos.z = rescuer.pos.z - (toHungZ / dH) * 0.75;
            hung.pos.y = rescuer.pos.y + 0.08;
            this.enforcePlatformClearance(hung.pos, 0.34, false);
          }

          for (const pl of this.players) {
            pl.isPulling = false;
            pl.isResisting = false;
          }
          this.rescueProgress = 0;
          this.callbacks.onSparkleEvent?.(14);
          soundEngine.playJump(true);
          hapticEngine.triggerJump(true);
          this.checkpointNotice = 'Partner Berhasil Ditarik Naik!';
          this.checkpointNoticeTimer = 2.6;
        }
      }
    } else {
      this.activeHangingSlot = null;
      this.dynamicPivotPos = null;
      this.pivotDragTension = 0;
    }

    // 1b. Flexible Elastic Tether Constraint (True slack range for 'rope' + 2–4 player cohesion)
    const onNarrowBeam = sups.some(
      (s) => s?.platform.kind === 'narrow_beam' || s?.platform.kind === 'winding_ridge',
    );
    const isFlexibleRope = this.cargoProfile.id === 'rope';
    const targetSpan = this.cargoProfile.gripSpan;
    const minSlack = isFlexibleRope ? 0.35 : 0.55;
    const maxSlack = isFlexibleRope ? 4.8 : onNarrowBeam ? targetSpan + 2.05 : targetSpan + 1.85;
    const softSlackStart = isFlexibleRope ? 4.35 : maxSlack - 0.42;

    const dx12 = this.p2.pos.x - this.p1.pos.x;
    const dz12 = this.p2.pos.z - this.p1.pos.z;
    const dist12XZ = Math.max(0.001, Math.hypot(dx12, dz12));

    const stressNorm = THREE.MathUtils.clamp(this.cargo.stressRatio, 0, 1);
    let maxPairDistXZ = dist12XZ;
    if (!this.players.some((p) => p.isHanging)) {
      for (let i = 0; i < count; i++) {
        for (let j = i + 1; j < count; j++) {
          const a = this.players[i];
          const b = this.players[j];
          const dx = b.pos.x - a.pos.x;
          const dz = b.pos.z - a.pos.z;
          const dXZ = Math.max(0.001, Math.hypot(dx, dz));
          if (dXZ > maxPairDistXZ) maxPairDistXZ = dXZ;

          if (dXZ > softSlackStart && dXZ <= maxSlack) {
            const tension = (dXZ - softSlackStart) / Math.max(0.15, maxSlack - softSlackStart);
            const nx = dx / dXZ;
            const nz = dz / dXZ;
            const relDot = (b.vel.x - a.vel.x) * nx + (b.vel.z - a.vel.z) * nz;
            const springPull = tension * (isFlexibleRope ? 6.8 : 9.5) * dt;
            const dampPull = relDot * (0.28 + stressNorm * 0.45) * dt * 8.0;
            const netPull = springPull + dampPull;
            a.vel.x += nx * netPull;
            a.vel.z += nz * netPull;
            b.vel.x -= nx * netPull;
            b.vel.z -= nz * netPull;
          } else if (dXZ > maxSlack || dXZ < minSlack) {
            const clampedDist = dXZ > maxSlack ? maxSlack : minSlack;
            const err = (dXZ - clampedDist) * 0.5;
            const nx = dx / dXZ;
            const nz = dz / dXZ;
            a.pos.x += nx * err;
            a.pos.z += nz * err;
            b.pos.x -= nx * err;
            b.pos.z -= nz * err;

            const relOut = (b.vel.x - a.vel.x) * nx + (b.vel.z - a.vel.z) * nz;
            if ((dXZ > maxSlack && relOut > 0) || (dXZ < minSlack && relOut < 0)) {
              const dampVel = relOut * (0.42 + stressNorm * 0.35);
              a.vel.x += nx * dampVel;
              a.vel.z += nz * dampVel;
              b.vel.x -= nx * dampVel;
              b.vel.z -= nz * dampVel;
            }
          }
        }
      }

      for (const pl of this.players) {
        this.enforcePlatformClearance(pl.pos, 0.34, false);
        if (pl.grounded) {
          const postSup = this.findSupportingPlatform(pl.pos.x, pl.pos.y + 0.35, pl.pos.z);
          if (postSup) {
            pl.pos.y = postSup.topY;
          } else {
            pl.grounded = false;
          }
        }
      }
    }

    // 2. Cargo Centroid, Coupled Tilt / Twist / Inertia & Spring-Based Secondary Motion
    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;
    let sumVx = 0;
    let sumVz = 0;
    let maxY = -999;
    let minY = 999;
    let avgWalkSpeed = 0;

    for (const pl of this.players) {
      sumX += pl.pos.x;
      sumY += pl.pos.y;
      sumZ += pl.pos.z;
      sumVx += pl.vel.x;
      sumVz += pl.vel.z;
      if (pl.pos.y > maxY) maxY = pl.pos.y;
      if (pl.pos.y < minY) minY = pl.pos.y;
      if (pl.grounded) avgWalkSpeed += Math.hypot(pl.vel.x, pl.vel.z);
    }
    avgWalkSpeed /= count;

    const midX = sumX / count;
    const slackDip = Math.max(0, targetSpan - dist12XZ) * 0.08;
    const midY = sumY / count + 0.96 - slackDip;
    const midZ = sumZ / count;

    this.cargo.pos.x = THREE.MathUtils.damp(this.cargo.pos.x, midX, 16, dt);
    this.cargo.pos.y = THREE.MathUtils.damp(this.cargo.pos.y, midY, 16, dt);
    this.cargo.pos.z = THREE.MathUtils.damp(this.cargo.pos.z, midZ, 16, dt);

    const heightDiff = count === 2 ? this.p2.pos.y - this.p1.pos.y : (maxY - minY) * 0.72 * Math.sign(this.p2.pos.y - this.p1.pos.y || 1);
    const targetRoll = Math.atan2(heightDiff, Math.max(1.0, dist12XZ));
    const targetYaw = Math.atan2(-(this.p2.pos.z - this.p1.pos.z), this.p2.pos.x - this.p1.pos.x);

    const braceActive = this.players.some((p) => p.isBracing);
    const braceDamp = braceActive ? 1.65 : 1.0;

    const prevRoll = this.cargo.tiltRoll;
    this.cargo.tiltRoll = THREE.MathUtils.damp(
      this.cargo.tiltRoll,
      targetRoll,
      (12 - this.cargoProfile.inertiaFactor * 5) * braceDamp,
      dt,
    );

    const avgVx = sumVx / count;
    const avgVz = sumVz / count;
    const fwdVel = avgVx * -Math.sin(this.cargo.twistYaw) + avgVz * -Math.cos(this.cargo.twistYaw);
    const targetPitch = THREE.MathUtils.clamp(
      -fwdVel * 0.045 * (1 + this.cargoProfile.slopePushFactor * 0.4),
      -0.35,
      0.35,
    );
    this.cargo.tiltPitch = THREE.MathUtils.damp(this.cargo.tiltPitch, targetPitch, 8 * braceDamp, dt);

    let yawDiff = targetYaw - this.cargo.twistYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

    const yawStiffness = (14 - this.cargoProfile.inertiaFactor * 7) * braceDamp;
    this.cargo.angularVelYaw = THREE.MathUtils.damp(this.cargo.angularVelYaw, yawDiff * yawStiffness, 9, dt);
    this.cargo.twistYaw += this.cargo.angularVelYaw * dt;

    // 2b. Spring-based secondary motion (step cadence bob, accel jerk sway, jump kick, landing compression & fragile wobble)
    const landingPeak = stepResults.reduce((acc, r) => Math.max(acc, r.landedImpact), 0);
    const anyJumped = stepResults.some((r) => r.jumped);
    const fragileBoost =
      this.cargoProfile.id === 'glass' || this.cargoProfile.id === 'crystal'
        ? 1.32
        : this.cargoProfile.id === 'rope'
          ? 1.24
          : 1.0;

    // Velocity change drives horizontal lag & rotational tilt spring impulses
    const invDt = 1 / Math.max(0.008, dt);
    const accelX = THREE.MathUtils.clamp((avgVx - this.prevAvgVx) * invDt, -26, 26);
    const accelZ = THREE.MathUtils.clamp((avgVz - this.prevAvgVz) * invDt, -26, 26);
    this.prevAvgVx = avgVx;
    this.prevAvgVz = avgVz;

    const cosYaw = Math.cos(this.cargo.twistYaw);
    const sinYaw = Math.sin(this.cargo.twistYaw);
    const latAccel = accelX * cosYaw - accelZ * sinYaw;
    const fwdAccel = accelX * -sinYaw + accelZ * -cosYaw;

    this.springVelX += -accelX * 0.055 * fragileBoost * dt;
    this.springVelZ += -accelZ * 0.055 * fragileBoost * dt;
    this.springVelRoll += latAccel * 0.075 * fragileBoost * dt;
    this.springVelPitch += -fwdAccel * 0.075 * fragileBoost * dt;

    if (landingPeak > 1.2) {
      this.springVelY -= Math.min(3.1, landingPeak * 0.27 * fragileBoost);
      this.springVelPitch += (Math.random() - 0.5) * 1.65 * fragileBoost;
      this.springVelRoll += (Math.random() - 0.5) * 1.75 * fragileBoost;
    }
    if (anyJumped) {
      this.springVelY += 1.05 * fragileBoost;
    }

    const walkExciter =
      avgWalkSpeed > 0.65 ? Math.sin(this.elapsedSec * 11.2) * Math.min(1, avgWalkSpeed / 4.2) * 0.52 * fragileBoost : 0;
    const springK = braceActive ? 148 : Math.round(92 / fragileBoost);
    const springDamp = braceActive ? 14.5 : 8.2;

    const accX = -88 * this.springX - (braceActive ? 13 : 8.4) * this.springVelX;
    const accZ = -88 * this.springZ - (braceActive ? 13 : 8.4) * this.springVelZ;
    const accY = -springK * this.springY - springDamp * this.springVelY + walkExciter * 5.2;

    this.springVelX += accX * dt;
    this.springVelZ += accZ * dt;
    this.springVelY += accY * dt;
    this.springX = THREE.MathUtils.clamp(this.springX + this.springVelX * dt, -0.14, 0.14);
    this.springZ = THREE.MathUtils.clamp(this.springZ + this.springVelZ * dt, -0.14, 0.14);
    this.springY = THREE.MathUtils.clamp(this.springY + this.springVelY * dt, -0.15, 0.15);

    const swayTargetP = avgWalkSpeed > 0.7 ? Math.cos(this.elapsedSec * 5.6) * 0.048 * fragileBoost : 0;
    const swayTargetR = avgWalkSpeed > 0.7 ? Math.sin(this.elapsedSec * 5.6) * 0.058 * fragileBoost : 0;
    const rotK = braceActive ? 115 : 74;
    const rotD = braceActive ? 12.2 : 7.8;
    const accP = -rotK * (this.springPitch - swayTargetP) - rotD * this.springVelPitch;
    const accR = -rotK * (this.springRoll - swayTargetR) - rotD * this.springVelRoll;
    this.springVelPitch += accP * dt;
    this.springVelRoll += accR * dt;
    this.springPitch = THREE.MathUtils.clamp(this.springPitch + this.springVelPitch * dt, -0.22, 0.22);
    this.springRoll = THREE.MathUtils.clamp(this.springRoll + this.springVelRoll * dt, -0.24, 0.24);

    // 2c. Unstable 'Wobble Physics' from sudden acceleration/turns & critical cargo integrity
    this.wobblePhase += dt * (4.8 + avgWalkSpeed * 0.9);
    const accelMag = Math.hypot(accelX, accelZ);
    const yawRate = Math.abs(this.cargo.angularVelYaw);
    const wobbleSens = fragileBoost * (0.75 + this.cargoProfile.inertiaFactor * 0.65) * this.modifierProfile.wobbleSensMult;

    if (accelMag > 7.8) {
      const jerkFactor = Math.min(2.6, (accelMag - 7.8) * 0.14) * wobbleSens;
      this.wobbleVelRoll += Math.sign(latAccel || Math.sin(this.wobblePhase)) * jerkFactor * 1.15;
      this.wobbleVelPitch += Math.sign(-fwdAccel || Math.cos(this.wobblePhase)) * jerkFactor * 0.9;
    }
    if (yawRate > 1.35) {
      this.wobbleVelRoll +=
        Math.sign(this.cargo.angularVelYaw) * Math.min(1.6, (yawRate - 1.35) * 0.48) * wobbleSens;
    }

    const critInstability = THREE.MathUtils.clamp((48 - this.cargo.integrity) / 48, 0, 1);
    const severeCrit = THREE.MathUtils.clamp((28 - this.cargo.integrity) / 28, 0, 1);
    const coordStab = this.coordinationBoostSec > 0 ? 0.65 : 1.0;

    if (critInstability > 0.02) {
      const autoDrive = (1.6 + severeCrit * 2.8) * critInstability * wobbleSens * coordStab;
      const swayTorqueR = (Math.sin(this.wobblePhase * 1.15) + Math.sin(this.wobblePhase * 2.35) * 0.45) * autoDrive;
      const swayTorqueP = Math.cos(this.wobblePhase * 0.95) * autoDrive * 0.72;
      this.wobbleVelRoll += swayTorqueR * dt;
      this.wobbleVelPitch += swayTorqueP * dt;
    }

    const wobbleK = braceActive ? 54 : Math.max(15, 34 - critInstability * 15);
    const wobbleD = braceActive ? 13.8 : Math.max(2.6, 5.4 - critInstability * 2.1);
    const wAccR = -wobbleK * this.wobbleRoll - wobbleD * this.wobbleVelRoll;
    const wAccP = -wobbleK * this.wobblePitch - wobbleD * this.wobbleVelPitch;
    this.wobbleVelRoll += wAccR * dt;
    this.wobbleVelPitch += wAccP * dt;
    this.wobbleRoll = THREE.MathUtils.clamp(this.wobbleRoll + this.wobbleVelRoll * dt, -0.34, 0.34);
    this.wobblePitch = THREE.MathUtils.clamp(this.wobblePitch + this.wobbleVelPitch * dt, -0.34, 0.34);
    this.wobbleIntensity = THREE.MathUtils.clamp(
      Math.hypot(this.wobblePitch, this.wobbleRoll) / 0.26,
      0,
      1,
    );

    if (this.wobbleIntensity > 0.24 && !braceActive && !anyAlreadyHanging) {
      const driftPush = this.wobbleRoll * (1.25 + severeCrit * 1.45) * coordStab * dt;
      for (const pl of this.players) {
        if (!pl.grounded || pl.isHanging) continue;
        pl.vel.x += cosYaw * driftPush;
        pl.vel.z += -sinYaw * driftPush;
      }
    }

    this.cargo.springOffsetX = this.springX;
    this.cargo.springOffsetY = this.springY;
    this.cargo.springOffsetZ = this.springZ;
    this.cargo.springPitch = THREE.MathUtils.clamp(this.springPitch + this.wobblePitch, -0.44, 0.44);
    this.cargo.springRoll = THREE.MathUtils.clamp(this.springRoll + this.wobbleRoll, -0.46, 0.46);
    this.cargo.wobblePitch = this.wobblePitch;
    this.cargo.wobbleRoll = this.wobbleRoll;
    this.cargo.wobbleIntensity = this.wobbleIntensity;

    // Step Verlet-integration rope chains after player & cargo positions resolve
    this.stepVisualVerletRopes(dt);

    // 3. Obstacle Collisions (classic + fantasy + screenshot hazards + cargo-damage road objects)
    let obstacleImpact = 0;
    let directHazardDmg = 0;
    let directHazardNotice: string | null = null;
    const cargoHalfLen = this.cargoProfile.dimensions[0] * 0.5;
    const cosT = Math.cos(this.cargo.twistYaw);
    const sinT = Math.sin(this.cargo.twistYaw);

    const knockTeam = (dirX: number, dirZ: number, speedPush: number) => {
      for (const pl of this.players) {
        pl.vel.x += dirX * speedPush;
        pl.vel.z += dirZ * speedPush;
        pl.slipTimer = 0.35;
      }
      this.slipImpulse = Math.max(this.slipImpulse, 0.78);
      this.springVelRoll += (Math.random() > 0.5 ? 1 : -1) * 2.1;
    };

    for (const obs of this.world.obstacles) {
      if (Math.abs(this.cargo.pos.x - obs.currX) > 9 || Math.abs(this.cargo.pos.z - obs.currZ) > 9) {
        continue;
      }
      if (obs.kind === 'damage_pad' || obs.kind === 'damage_crate') {
        const hitPadR = obs.radius + (obs.kind === 'damage_pad' ? 0.55 : 0.45);
        let touched = false;
        if (
          Math.hypot(this.cargo.pos.x - obs.currX, this.cargo.pos.z - obs.currZ) < hitPadR &&
          Math.abs(this.cargo.pos.y - obs.currY) < 1.35
        ) {
          touched = true;
        } else {
          for (const pl of this.players) {
            if (
              Math.hypot(pl.pos.x - obs.currX, pl.pos.z - obs.currZ) < hitPadR &&
              Math.abs(pl.pos.y - obs.currY) < 1.1
            ) {
              touched = true;
              break;
            }
          }
        }
        if (touched) {
          const dmgVal = obs.damagePct ?? 12;
          if (dmgVal > directHazardDmg) {
            directHazardDmg = dmgVal;
            directHazardNotice =
              obs.kind === 'damage_crate'
                ? `Peti Bahaya! Kargo Terluka (-${dmgVal}%)`
                : `Panel Kejut Jalan! Kargo Rusak (-${dmgVal}%)`;
          }
          if (obs.kind === 'damage_crate') {
            const dxH = this.cargo.pos.x - obs.currX;
            const dzH = this.cargo.pos.z - obs.currZ;
            const invH = 1 / Math.max(0.05, Math.hypot(dxH, dzH));
            knockTeam(dxH * invH, dzH * invH, 2.35);
          }
        }
        continue;
      }

      if (obs.kind === 'hammer_gantry') {
        const hitR = obs.radius + 0.52;
        let hitHammer = false;
        for (const sample of [-cargoHalfLen * 0.75, 0, cargoHalfLen * 0.75]) {
          const sx = this.cargo.pos.x + cosT * sample;
          const sz = this.cargo.pos.z - sinT * sample;
          if (Math.hypot(sx - obs.currX, sz - obs.currZ) < hitR && Math.abs(this.cargo.pos.y - obs.currY) < 1.05) {
            hitHammer = true;
            break;
          }
        }
        if (!hitHammer) {
          for (const pl of this.players) {
            if (Math.hypot(pl.pos.x - obs.currX, pl.pos.z - obs.currZ) < hitR && Math.abs(pl.pos.y + 0.75 - obs.currY) < 1.0) {
              hitHammer = true;
              break;
            }
          }
        }
        if (hitHammer) {
          obstacleImpact = Math.max(obstacleImpact, 10.4);
          const dxH = this.cargo.pos.x - obs.currX;
          const dzH = this.cargo.pos.z - obs.currZ;
          const dH = Math.hypot(dxH, dzH);
          const kx = dH > 0.05 ? dxH / dH : Math.cos(obs.headingYaw);
          const kz = dH > 0.05 ? dzH / dH : -Math.sin(obs.headingYaw);
          knockTeam(kx, kz, 4.1);
        }
        continue;
      }

      if (obs.kind === 'spin_gate' || obs.kind === 'crystal_spinner') {
        const dY = Math.abs(this.cargo.pos.y - obs.currY);
        if (dY < 1.05) {
          const halfBar = obs.length * 0.5;
          const cosA = Math.cos(obs.currAngle);
          const sinA = Math.sin(obs.currAngle);
          for (const armOff of [-halfBar * 0.75, 0, halfBar * 0.75]) {
            const ax = obs.currX + cosA * armOff;
            const az = obs.currZ - sinA * armOff;
            const dX = this.cargo.pos.x - ax;
            const dZ = this.cargo.pos.z - az;
            const dXZ = Math.hypot(dX, dZ);
            if (dXZ < obs.radius + 0.85) {
              obstacleImpact = Math.max(obstacleImpact, obs.kind === 'crystal_spinner' ? 9.8 : 9.0);
              const invD = 1 / Math.max(0.01, dXZ);
              knockTeam(dX * invD, dZ * invD, 3.4);
              break;
            }
          }
        }
        continue;
      }

      if (obs.kind === 'rune_pulse_pillar') {
        // Active only when pulsed out above deck
        if (obs.currY < obs.baseY - 0.5) continue;
      }

      for (const sample of [-cargoHalfLen * 0.85, 0, cargoHalfLen * 0.85]) {
        const sx = this.cargo.pos.x + cosT * sample;
        const sz = this.cargo.pos.z - sinT * sample;
        const dX = sx - obs.currX;
        const dZ = sz - obs.currZ;
        const dXZ = Math.hypot(dX, dZ);
        const dY = Math.abs(this.cargo.pos.y - obs.currY);
        if (dXZ < obs.radius + 0.48 && dY < 0.95) {
          obstacleImpact = Math.max(obstacleImpact, obs.kind === 'arcane_pendulum' ? 9.5 : 8.5);
          const invD = 1 / Math.max(0.01, dXZ);
          knockTeam(dX * invD, dZ * invD, 3.2);
        }
      }
    }

    // 3b. Collectible Craft Orb Pickup
    for (const orb of this.world.orbs) {
      if (orb.collected) continue;
      if (
        Math.abs(this.cargo.pos.x - orb.x) <= 2.45 &&
        Math.abs(this.cargo.pos.z - orb.z) <= 2.45 &&
        Math.abs(this.cargo.pos.y - orb.y) <= 2.2
      ) {
        this.world.collectOrb(orb);
        this.craftOrbs++;
        soundEngine.playOrbCollect();
        this.callbacks.onSparkleEvent?.(12);
      }
    }

    // 3b-2. Collectible Snow Hazard Pickup (adds +10% cargo damage)
    let snowHazardDmgThisStep = 0;
    for (const sh of this.world.snowHazards) {
      if (sh.collected) continue;
      let hit =
        Math.abs(this.cargo.pos.x - sh.x) <= 2.15 &&
        Math.abs(this.cargo.pos.z - sh.z) <= 2.15 &&
        Math.abs(this.cargo.pos.y - sh.y) <= 2.0;
      if (!hit) {
        for (const pl of this.players) {
          if (
            Math.abs(pl.pos.x - sh.x) <= 1.25 &&
            Math.abs(pl.pos.z - sh.z) <= 1.25 &&
            Math.abs(pl.pos.y + 0.65 - sh.y) <= 1.55
          ) {
            hit = true;
            break;
          }
        }
      }
      if (hit) {
        this.world.collectSnowHazard(sh);
        const dmg = sh.damagePct * this.modifierProfile.damageTakenMult;
        snowHazardDmgThisStep += dmg;
        this.springVelRoll += (Math.random() > 0.5 ? 1 : -1) * 1.85;
        this.wobbleVelPitch += 1.05;
      }
    }

    // 3c. Checkpoint & Level Gate Activation
    for (const cp of this.world.checkpoints) {
      if (!cp.reached && Math.hypot(this.cargo.pos.x - cp.x, this.cargo.pos.z - cp.z) <= 4.7) {
        cp.reached = true;
        cp.ringMat.color.set('#10b981');
        cp.flagMat.color.set('#10b981');
        cp.flagMat.emissive.set('#059669');
        this.lastCheckpoint = cp;
        this.checkpointsReached = this.world.checkpoints.filter((c) => c.reached).length;
        this.cargo.integrity = Math.min(100, this.cargo.integrity + 8);
        this.checkpointNotice = `Checkpoint ${cp.index}/${this.totalCheckpoints} · ${cp.biomeName} (+8% Utuh)`;
        this.checkpointNoticeTimer = 3.6;
        this.callbacks.onSparkleEvent?.(18);
        if (cp.isLevelGate || cp.levelNum > this.currentLevel) {
          this.currentLevel = cp.levelNum;
          this.levelName = cp.levelTitle;
          this.levelNotice = `LEVEL ${cp.levelNum}/6 · ${cp.levelTitle}`;
          this.levelNoticeTimer = 4.2;
          soundEngine.playLevelUp();
        } else {
          soundEngine.playCheckpoint();
        }
        hapticEngine.triggerJump(true);
      }
    }

    // 4. Impact & Stress Evaluation
    const rollSpeed = Math.abs(this.cargo.tiltRoll - prevRoll) / Math.max(0.008, dt);
    const rawImpact = (landingPeak + obstacleImpact + rollSpeed * 1.4) * (braceActive ? 0.45 : 1.0);

    const coordRelief = this.coordinationBoostSec > 0 ? 0.75 : 1.0;
    const hangRelief = this.activeHangingSlot !== null ? 0.45 : 1.0;
    const tiltRatio = (Math.abs(this.cargo.tiltRoll) / this.cargoProfile.maxTiltRad) * coordRelief * hangRelief;
    const twistRatio = (Math.abs(yawDiff) / this.cargoProfile.maxTwistRad) * coordRelief;
    // Flexible rope has zero artificial stress inside [0.35, 4.35], only when truly taut near 4.8m
    const stressStart = isFlexibleRope ? 4.35 : maxSlack - 0.32;
    const overStretch = Math.max(0, maxPairDistXZ - stressStart);
    const spanError = overStretch / 0.45;
    const rawStress = Math.max(tiltRatio, twistRatio, spanError * 0.78, this.wobbleIntensity * 0.34);
    this.cargo.stressRatio = THREE.MathUtils.clamp(
      THREE.MathUtils.damp(this.cargo.stressRatio, rawStress, 9, dt),
      0,
      1.2,
    );
    this.maxStressPeak = Math.max(this.maxStressPeak, this.cargo.stressRatio);

    const pathInfo = this.world.computePathProgress(this.cargo.pos);
    const currentProgressPct = pathInfo.progressPct;
    const computedLevel = Math.min(6, Math.max(1, Math.floor((currentProgressPct / 100) * 6) + 1));
    if (computedLevel > this.currentLevel) {
      const b = this.world.biomeSequence[computedLevel - 1];
      this.currentLevel = computedLevel;
      this.levelName = b?.levelTitle || this.levelName;
      this.levelNotice = `LEVEL ${computedLevel}/6 · ${this.levelName}`;
      this.levelNoticeTimer = 4.2;
      soundEngine.playLevelUp();
    }

    const segIdx = Math.min(19, Math.max(0, Math.floor(currentProgressPct / 5)));
    this.segmentTimes[segIdx] += dt;
    this.highestReachedSegment = Math.max(this.highestReachedSegment, segIdx);
    const biomeZoneIdx = Math.min(5, Math.floor((currentProgressPct / 100) * 6));
    if (!this.segmentBiomes[segIdx]) {
      this.segmentBiomes[segIdx] = this.world.biomeSequence[biomeZoneIdx]?.name || '';
    }

    let hadImpactSample = false;

    this.warningText = null;
    const effectiveImpactThreshold = this.cargoProfile.impactThreshold * this.modifierProfile.impactThresholdMult;
    if (snowHazardDmgThisStep > 0) {
      this.cargo.integrity = Math.max(0, this.cargo.integrity - snowHazardDmgThisStep);
      this.segmentIntegrityLoss[segIdx] += snowHazardDmgThisStep;
      this.callbacks.onDamage?.(0.55, false);
      soundEngine.playImpact(0.55, false);
      hapticEngine.triggerImpact(0.55, true);
      this.hazardWarningText = `Salju Beku! Kerusakan Kargo +${Math.round(snowHazardDmgThisStep)}%`;
      this.hazardWarningTimer = 2.3;
      this.warningText = this.hazardWarningText;
      this.integrityHistory.push({
        progressPct: Math.round(currentProgressPct * 10) / 10,
        integrity: Math.round(this.cargo.integrity * 10) / 10,
        stressPct: Math.min(100, Math.round(this.cargo.stressRatio * 100)),
        elapsedSec: Math.round(this.elapsedSec * 10) / 10,
        impact: true,
      });
      hadImpactSample = true;
      this.lastSampleTime = this.elapsedSec;
      this.lastSampleProgress = currentProgressPct;
    } else if (directHazardDmg > 0 && this.damageCooldown <= 0) {
      const dmg = directHazardDmg * coordRelief * this.modifierProfile.damageTakenMult;
      this.cargo.integrity = Math.max(0, this.cargo.integrity - dmg);
      this.segmentIntegrityLoss[segIdx] += dmg;
      this.damageCooldown = 0.7;
      const severity = Math.min(1, dmg / 24);
      this.callbacks.onDamage?.(severity, this.cargoProfile.id === 'glass');
      soundEngine.playImpact(dmg / 20, this.cargoProfile.id === 'glass');
      hapticEngine.triggerImpact(severity, true);
      this.warningText = directHazardNotice || `Kargo Terkena Rintangan (-${Math.round(dmg)}%)`;
      this.integrityHistory.push({
        progressPct: Math.round(currentProgressPct * 10) / 10,
        integrity: Math.round(this.cargo.integrity * 10) / 10,
        stressPct: Math.min(100, Math.round(this.cargo.stressRatio * 100)),
        elapsedSec: Math.round(this.elapsedSec * 10) / 10,
        impact: true,
      });
      hadImpactSample = true;
      this.lastSampleTime = this.elapsedSec;
      this.lastSampleProgress = currentProgressPct;
    } else if (rawImpact > effectiveImpactThreshold && this.damageCooldown <= 0) {
      const dmg =
        Math.min(36, (rawImpact - effectiveImpactThreshold) * 5.2) *
        coordRelief *
        this.modifierProfile.damageTakenMult;
      this.cargo.integrity = Math.max(0, this.cargo.integrity - dmg);
      this.segmentIntegrityLoss[segIdx] += dmg;
      this.damageCooldown = 0.55;
      const severity = dmg / 30;
      this.callbacks.onDamage?.(severity, this.cargoProfile.id === 'glass');
      soundEngine.playImpact(dmg / 25, this.cargoProfile.id === 'glass');
      hapticEngine.triggerImpact(severity, false);
      this.warningText = this.cargoProfile.id === 'glass' ? 'Kaca Terguncang!' : 'Benturan Keras!';
      this.integrityHistory.push({
        progressPct: Math.round(currentProgressPct * 10) / 10,
        integrity: Math.round(this.cargo.integrity * 10) / 10,
        stressPct: Math.min(100, Math.round(this.cargo.stressRatio * 100)),
        elapsedSec: Math.round(this.elapsedSec * 10) / 10,
        impact: true,
      });
      hadImpactSample = true;
      this.lastSampleTime = this.elapsedSec;
      this.lastSampleProgress = currentProgressPct;
    } else if (this.cargo.stressRatio > 0.86) {
      const drain =
        (this.cargo.stressRatio - 0.86) *
        14 *
        (braceActive ? 0.3 : 1.0) *
        this.modifierProfile.damageTakenMult *
        dt;
      this.cargo.integrity = Math.max(0, this.cargo.integrity - drain);
      this.segmentIntegrityLoss[segIdx] += drain;
      this.warningText = braceActive ? 'Menahan Keseimbangan...' : 'Miring! Tekan Stabilkan!';
    } else if (braceActive && this.cargo.integrity > 0 && this.cargo.stressRatio < 0.45) {
      this.cargo.isRecovering = true;
    } else {
      this.cargo.isRecovering = false;
    }

    if (!this.warningText && this.hazardWarningText) {
      this.warningText = this.hazardWarningText;
    }
    if (!this.warningText && this.wobbleIntensity > 0.54) {
      this.warningText = braceActive ? 'Menyeimbangkan Guncangan...' : 'Muatan Oleng! Seimbangkan Posisi!';
    }

    if (
      !hadImpactSample &&
      (this.elapsedSec - this.lastSampleTime >= 0.45 || Math.abs(currentProgressPct - this.lastSampleProgress) >= 3)
    ) {
      this.integrityHistory.push({
        progressPct: Math.round(currentProgressPct * 10) / 10,
        integrity: Math.round(this.cargo.integrity * 10) / 10,
        stressPct: Math.min(100, Math.round(this.cargo.stressRatio * 100)),
        elapsedSec: Math.round(this.elapsedSec * 10) / 10,
      });
      this.lastSampleTime = this.elapsedSec;
      this.lastSampleProgress = currentProgressPct;
    }

    if (this.cargoProfile.id === 'glass') {
      if (this.cargo.integrity <= 25) this.cargo.crackStage = 3;
      else if (this.cargo.integrity <= 55) this.cargo.crackStage = 2;
      else if (this.cargo.integrity <= 82) this.cargo.crackStage = 1;
      else this.cargo.crackStage = 0;
    }

    for (let i = 0; i < count; i++) {
      const pl = this.players[i];
      if (pl.slipTimer > 0) {
        pl.expression = 'shock';
      } else if (pl.isHanging || stepResults[i].onHazard || this.cargo.stressRatio > 0.68 || this.cargo.crackStage >= 2) {
        pl.expression = 'panic';
      } else if (pl.isBracing || pl.isPulling || this.cargo.stressRatio > 0.42) {
        pl.expression = 'focus';
      } else {
        pl.expression = 'neutral';
      }
    }

    const recordFinalSample = () => {
      this.integrityHistory.push({
        progressPct: Math.round(currentProgressPct * 10) / 10,
        integrity: Math.round(this.cargo.integrity * 10) / 10,
        stressPct: Math.min(100, Math.round(this.cargo.stressRatio * 100)),
        elapsedSec: Math.round(this.elapsedSec * 10) / 10,
      });
    };

    if (this.cargo.integrity <= 0) {
      this.outcome = 'broken';
      recordFinalSample();
      soundEngine.playFail();
      hapticEngine.triggerOutcome(false);
      this.callbacks.onOutcome?.('broken');
      return;
    }

    const fallFloor = Math.min(this.world.minPlatformY, pathInfo.nearestY) - 6.8;
    const anyFell = this.players.some((pl) => !pl.isHanging && pl.pos.y < fallFloor);
    if (anyFell) {
      if (this.lastCheckpoint && this.cargo.integrity > 20) {
        const cp = this.lastCheckpoint;
        const cosCp = Math.cos(cp.yaw);
        const sinCp = Math.sin(cp.yaw);
        const halfSpan = this.cargoProfile.gripSpan * 0.5;
        this.players.forEach((pl, idx) => {
          const { lx, lz } = this.getSpawnOffset(idx, count, halfSpan);
          const wx = cosCp * lx + sinCp * lz;
          const wz = -sinCp * lx + cosCp * lz;
          pl.pos = { x: cp.x + wx, y: cp.y + 0.15, z: cp.z + wz };
          pl.vel = { x: 0, y: 0, z: 0 };
          pl.grounded = true;
          pl.isHanging = false;
          pl.isPulling = false;
          pl.isResisting = false;
          pl.ledgePos = null;
        });
        this.activeHangingSlot = null;
        this.dynamicPivotPos = null;
        this.pivotDragTension = 0;
        this.rescueProgress = 0;
        this.cargo.pos = { x: cp.x, y: cp.y + 1.05, z: cp.z };
        this.cargo.tiltPitch = 0;
        this.cargo.tiltRoll = 0;
        this.cargo.twistYaw = cp.yaw;
        this.cargo.angularVelYaw = 0;
        this.springY = 0;
        this.springVelY = 0;
        this.wobblePitch = 0;
        this.wobbleVelPitch = 0;
        this.wobbleRoll = 0;
        this.wobbleVelRoll = 0;
        this.wobbleIntensity = 0;
        this.cargo.wobblePitch = 0;
        this.cargo.wobbleRoll = 0;
        this.cargo.wobbleIntensity = 0;
        this.resetVerletChains();
        this.cargo.integrity = Math.max(1, this.cargo.integrity - 18);
        this.checkpointNotice = `Respawn Checkpoint #${cp.index} (-18% Utuh)`;
        this.checkpointNoticeTimer = 3.0;
        soundEngine.playImpact(0.7, false);
        hapticEngine.triggerImpact(0.75);
        return;
      }

      this.outcome = 'dropped';
      recordFinalSample();
      soundEngine.playFail();
      hapticEngine.triggerOutcome(false);
      this.callbacks.onOutcome?.('dropped');
      return;
    }

    if (pathInfo.distToGoal <= 4.8 && currentProgressPct >= 88) {
      this.outcome = 'victory';
      for (const pl of this.players) {
        pl.expression = 'celebrate';
      }
      recordFinalSample();
      soundEngine.playVictory();
      hapticEngine.triggerOutcome(true);
      this.callbacks.onOutcome?.('victory');
    }
  }
}
