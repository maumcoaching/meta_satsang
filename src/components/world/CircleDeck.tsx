import React, { useMemo, useRef, useEffect, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { MaitreyaStatue } from './MaitreyaStatue';
import {
  WishLanternItem,
  subscribeWishLanterns,
  openWishViewer,
  sharedControls,
} from '../player/usePlayerControls';
import { sound } from '../audio/SoundEffects';

interface Props {
  position?: [number, number, number];
  radius?: number;
}

export const SEOWON_CENTER_X = -24;
export const SEOWON_CENTER_Z = 12;
export const SEOWON_DECK_HEIGHT = 0.18;
export const SEOWON_PILLAR_RING_RADIUS = 12.6; // 금강좌 뒤쪽까지 넉넉히 감싸는 팔각형 기둥 반경
export const SEOWON_PILLAR_HEIGHT = 3.0;       // 기둥 높이 3m
export const SEOWON_PILLAR_RADIUS = 0.15;      // 기둥 지름 0.3m (반지름 0.15m)
export const SEOWON_PILLAR_GRASS_RADIUS = 1.0; // 파란 기둥 지름 2m 잔디 (반지름 1.0m)

// 서원동산 8개 파란 기둥의 로컬/월드 좌표 (22.5도 오프셋으로 기존 등롱과 겹치지 않고 남쪽/동쪽 통로가 시원하게 열림)
export const SEOWON_PILLARS = Array.from({ length: 8 }, (_, i) => {
  const angle = ((i * 45 + 22.5) * Math.PI) / 180;
  const localX = Math.cos(angle) * SEOWON_PILLAR_RING_RADIUS;
  const localZ = Math.sin(angle) * SEOWON_PILLAR_RING_RADIUS;
  return {
    id: i,
    localX,
    localZ,
    worldX: SEOWON_CENTER_X + localX,
    worldZ: SEOWON_CENTER_Z + localZ,
    angle,
  };
});

export interface LanternPlacement {
  index: number;
  spanIndex: number;
  x: number;
  y: number;
  z: number;
  color: THREE.Color;
  phase: number;
}

// 8개 파란 기둥 사이 0.5m 간격 연등 144개의 결정적(Deterministic) 배치 좌표 계산
const PALETTE_HEX = ['#f472b6', '#facc15', '#fb923c', '#4ade80', '#fef3c7', '#60a5fa'];

export const SEOWON_LANTERN_PLACEMENTS: LanternPlacement[] = (() => {
  const placements: LanternPlacement[] = [];
  const paletteColors = PALETTE_HEX.map((hex) => new THREE.Color(hex));
  const attachY = SEOWON_DECK_HEIGHT + SEOWON_PILLAR_HEIGHT - 0.14;
  const sag = 0.28;
  const spacing = 0.5;
  let globalIdx = 0;

  for (let i = 0; i < SEOWON_PILLARS.length; i++) {
    const p1 = SEOWON_PILLARS[i];
    const p2 = SEOWON_PILLARS[(i + 1) % SEOWON_PILLARS.length];
    const start = new THREE.Vector3(p1.localX, attachY, p1.localZ);
    const end = new THREE.Vector3(p2.localX, attachY, p2.localZ);
    const spanLen = start.distanceTo(end);

    const usableLen = spanLen - 0.85;
    const count = Math.floor(usableLen / spacing) + 1;
    const totalSpanForLanterns = (count - 1) * spacing;
    const startDist = (spanLen - totalSpanForLanterns) / 2;

    for (let k = 0; k < count; k++) {
      const dist = startDist + k * spacing;
      const t = dist / spanLen;
      const pt = new THREE.Vector3().lerpVectors(start, end, t);
      pt.y -= 4 * sag * t * (1 - t);

      placements.push({
        index: globalIdx,
        spanIndex: i,
        x: pt.x,
        y: pt.y,
        z: pt.z,
        color: paletteColors[globalIdx % paletteColors.length],
        phase: globalIdx * 0.55,
      });
      globalIdx++;
    }
  }
  return placements;
})();

// 선택한 파란 기둥에서 가장 가까운 빈 연등 슬롯을 자동 배정
export function pickLanternIndexForPillar(
  pillarId: number,
  existingWishes: WishLanternItem[]
): number {
  const pillar = SEOWON_PILLARS[pillarId] || SEOWON_PILLARS[0];
  const used = new Set(existingWishes.map((w) => w.lanternIndex));

  const sorted = [...SEOWON_LANTERN_PLACEMENTS].sort((a, b) => {
    const da = Math.hypot(a.x - pillar.localX, a.z - pillar.localZ);
    const db = Math.hypot(b.x - pillar.localX, b.z - pillar.localZ);
    return da - db;
  });

  const free = sorted.find((lp) => !used.has(lp.index));
  if (free) return free.index;
  return sorted[existingWishes.length % sorted.length].index;
}

// 전통 한지 세로쓰기 소원 띠지 고해상도 캔버스 텍스처 생성
function createWishTagTexture(text: string, author: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // 1. 따뜻한 전통 한지 바탕
    const grad = ctx.createLinearGradient(0, 0, 0, 640);
    grad.addColorStop(0, '#fffdf5');
    grad.addColorStop(0.5, '#fef6dc');
    grad.addColorStop(1, '#fcebc2');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 640);

    // 2. 전통 주홍/금빛 이중 테두리
    ctx.strokeStyle = '#b91c1c';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 236, 620);

    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 3;
    ctx.strokeRect(22, 22, 212, 596);

    // 3. 상단 연꽃 장식 및 '소원성취' 인장 느낌
    ctx.fillStyle = '#b91c1c';
    ctx.font = "700 28px 'Noto Serif KR', serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🪷', 128, 56);

    ctx.beginPath();
    ctx.moveTo(46, 84);
    ctx.lineTo(210, 84);
    ctx.strokeStyle = 'rgba(185, 28, 28, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 4. 소원 본문: 한국 전통 띠지 느낌의 세로쓰기(최대 2~3열 자동 분할)
    const chars = Array.from(text.replace(/\s+/g, ' ').trim());
    const maxCharsPerCol = 10;
    const cols: string[][] = [];
    for (let i = 0; i < chars.length; i += maxCharsPerCol) {
      cols.push(chars.slice(i, i + maxCharsPerCol));
    }
    const visibleCols = cols.slice(0, 3);
    const colCount = visibleCols.length;
    const fontSize = colCount === 1 ? 34 : colCount === 2 ? 30 : 25;
    const lineStep = colCount === 1 ? 41 : colCount === 2 ? 39 : 37;
    const colSpacing = colCount === 1 ? 0 : colCount === 2 ? 64 : 52;

    ctx.fillStyle = '#1c1917';
    ctx.font = `700 ${fontSize}px 'Noto Serif KR', 'Malgun Gothic', serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 전통 세로쓰기는 오른쪽 열에서 왼쪽 열 순서로 배치
    visibleCols.forEach((colChars, cIdx) => {
      const x = 128 + ((colCount - 1) / 2 - cIdx) * colSpacing;
      const startY = 126;
      colChars.forEach((ch, rIdx) => {
        ctx.fillText(ch, x, startY + rIdx * lineStep);
      });
    });

    // 5. 하단 구분선 & 작성자 호칭
    ctx.beginPath();
    ctx.moveTo(46, 540);
    ctx.lineTo(210, 540);
    ctx.strokeStyle = 'rgba(180, 83, 9, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#78350f';
    ctx.font = "600 22px 'Noto Serif KR', 'Malgun Gothic', serif";
    ctx.fillText(author.slice(0, 8), 128, 578);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// 소원이 적힌 개별 연등 3D 한지 띠지 + 금빛 발광 오라 + 클릭 확대 + 근접 미리보기
const WishLanternDisplay: React.FC<{
  wish: WishLanternItem;
  placement: LanternPlacement;
}> = ({ wish, placement }) => {
  const tagGroupRef = useRef<THREE.Group>(null);
  const auraRef = useRef<THREE.Mesh>(null);
  const riseProgressRef = useRef(wish.justCreated ? 0 : 1);
  const [isPlayerClose, setIsPlayerClose] = useState(false);
  const closeRef = useRef(false);

  const tagTexture = useMemo(
    () => createWishTagTexture(wish.text, wish.author),
    [wish.text, wish.author]
  );

  useEffect(() => {
    return () => {
      tagTexture.dispose();
    };
  }, [tagTexture]);

  useFrame((state, delta) => {
    const time = state.clock.getElapsedTime();

    // 방금 단 소원이라면 아래에서 연등으로 부드럽게 떠오르는 연출 (1.5초)
    if (riseProgressRef.current < 1) {
      riseProgressRef.current = Math.min(1, riseProgressRef.current + delta / 1.5);
    }
    const easedRise = THREE.MathUtils.smoothstep(riseProgressRef.current, 0, 1);

    if (tagGroupRef.current) {
      const sway = Math.sin(time * 2.0 + placement.phase) * 0.08;
      const startDrop = (1 - easedRise) * 1.45;
      tagGroupRef.current.position.set(
        placement.x,
        placement.y - 0.64 - startDrop,
        placement.z
      );
      tagGroupRef.current.rotation.set(
        Math.cos(time * 1.6 + placement.phase) * 0.04,
        Math.sin(time * 0.5 + placement.phase) * 0.35,
        sway
      );
    }

    if (auraRef.current) {
      const pulse = 1.0 + Math.sin(time * 3.2 + placement.phase) * 0.14;
      auraRef.current.scale.setScalar(pulse * (0.4 + 0.6 * easedRise));
    }

    // 캐릭터가 이 소원 연등 아래 반경 4.5m 이내로 다가오면 소원 미리보기 배지 표시
    const worldX = SEOWON_CENTER_X + placement.x;
    const worldZ = SEOWON_CENTER_Z + placement.z;
    const dist = Math.hypot(sharedControls.playerX - worldX, sharedControls.playerZ - worldZ);
    const nowClose = dist <= 4.5;
    if (nowClose !== closeRef.current) {
      closeRef.current = nowClose;
      setIsPlayerClose(nowClose);
    }
  });

  const handleOpen = (e?: { stopPropagation?: () => void }) => {
    if (e?.stopPropagation) e.stopPropagation();
    sound.playSingingBowl();
    openWishViewer(wish);
  };

  const previewText = wish.text.length > 14 ? `${wish.text.slice(0, 14)}…` : wish.text;

  return (
    <group>
      {/* 소원이 담긴 연등을 감싸는 따뜻한 금빛 후광 오라 */}
      <mesh
        ref={auraRef}
        position={[placement.x, placement.y - 0.25, placement.z]}
        onClick={handleOpen}
      >
        <sphereGeometry args={[0.24, 14, 12]} />
        <meshBasicMaterial
          color="#fde047"
          transparent
          opacity={0.34}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* 연등 아래 매달린 실제 전통 한지 세로 소원 띠지 (클릭하면 크게 확대) */}
      <group
        ref={tagGroupRef}
        position={[placement.x, placement.y - 0.64, placement.z]}
        onClick={handleOpen}
      >
        {/* 띠지 상단 금빛 매듭 */}
        <mesh position={[0, 0.25, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 0.06, 8]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.4} metalness={0.4} />
        </mesh>

        {/* 전통 한지 소원 띠지 면 (앞뒤 양면 표시) */}
        <mesh>
          <planeGeometry args={[0.20, 0.48]} />
          <meshBasicMaterial map={tagTexture} side={THREE.DoubleSide} />
        </mesh>

        {/* 가까이 다가왔을 때 나타나는 은은한 소원 미리보기 (클릭 시 한지 소원지 전체 확대) */}
        {isPlayerClose && (
          <Html position={[0, -0.34, 0]} center distanceFactor={6.5}>
            <button
              onClick={handleOpen}
              style={{
                padding: '4px 10px',
                borderRadius: 12,
                backgroundColor: 'rgba(255, 251, 235, 0.92)',
                color: '#451a03',
                border: '1.5px solid #d97706',
                boxShadow: '0 3px 10px rgba(0,0,0,0.28)',
                fontSize: 11,
                fontWeight: 700,
                fontFamily: "'Noto Serif KR', serif",
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                pointerEvents: 'auto',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <span>🏮</span>
              <span>{previewText}</span>
            </button>
          </Html>
        )}
      </group>
    </group>
  );
};

export const CircleDeck: React.FC<Props> = ({
  position = [SEOWON_CENTER_X, 0, SEOWON_CENTER_Z],
  radius = 14,
}) => {
  const [centerX, centerY, centerZ] = position;
  const deckHeight = SEOWON_DECK_HEIGHT;

  const [wishes, setWishes] = useState<WishLanternItem[]>([]);

  useEffect(() => {
    return subscribeWishLanterns((list) => {
      setWishes(list);
    });
  }, []);

  const wishLanternIndexSet = useMemo(() => {
    return new Set(wishes.map((w) => w.lanternIndex));
  }, [wishes]);

  const lanternBodyRefs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const lanternPetalRefs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const lanternCapRef = useRef<THREE.InstancedMesh>(null);
  const lanternBottomCapRef = useRef<THREE.InstancedMesh>(null);
  const lanternCordRef = useRef<THREE.InstancedMesh>(null);
  const lanternTagRef = useRef<THREE.InstancedMesh>(null);

  // 연등 6색별 배치 인덱스 분류 (instanceColor 버그 없이 각 색상이 자기 색으로 환하게 발광)
  const lanternsByColor = useMemo(() => {
    const groups: LanternPlacement[][] = PALETTE_HEX.map(() => []);
    SEOWON_LANTERN_PLACEMENTS.forEach((lp) => {
      groups[lp.index % PALETTE_HEX.length].push(lp);
    });
    return groups;
  }, []);

  // 한국 전통 연꽃등(연등) 곡선 실루엣 지오메트리 (LatheGeometry로 풍만한 연꽃등 형태 구현)
  const { lotusBodyGeo, lotusPetalRingGeo } = useMemo(() => {
    // 1. 풍만하고 우아한 전통 연등 몸통 (최대 지름 약 0.30m, 높이 약 0.25m)
    const bodyPts: THREE.Vector2[] = [
      new THREE.Vector2(0.055, -0.125),
      new THREE.Vector2(0.11, -0.105),
      new THREE.Vector2(0.148, -0.055),
      new THREE.Vector2(0.156, 0.0),
      new THREE.Vector2(0.142, 0.06),
      new THREE.Vector2(0.102, 0.105),
      new THREE.Vector2(0.058, 0.125),
    ];
    const bGeo = new THREE.LatheGeometry(bodyPts, 10); // 10각 면 분할로 연등 특유의 주름진 각이 살아남
    bGeo.computeVertexNormals();

    // 2. 연등 허리를 감싸며 위로 피어오른 연꽃잎 띠 실루엣
    const petalPts: THREE.Vector2[] = [
      new THREE.Vector2(0.095, -0.085),
      new THREE.Vector2(0.155, -0.04),
      new THREE.Vector2(0.168, 0.015),
      new THREE.Vector2(0.152, 0.045),
    ];
    const pGeo = new THREE.LatheGeometry(petalPts, 8);
    pGeo.computeVertexNormals();

    return { lotusBodyGeo: bGeo, lotusPetalRingGeo: pGeo };
  }, []);

  // 0. 서원동산 중심 반경 3m & 파란 기둥 지름 2m 자연 잔디 고해상도 캔버스 텍스처
  const centerGrassTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(256, 256, 20, 256, 256, 256);
      grad.addColorStop(0, '#5a8f3d');
      grad.addColorStop(0.65, '#4c7e34');
      grad.addColorStop(1, '#3e6a2a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);

      const grassColors = [
        'rgba(116, 174, 72, 0.55)',
        'rgba(82, 136, 52, 0.50)',
        'rgba(142, 194, 86, 0.42)',
        'rgba(55, 96, 36, 0.45)',
      ];
      for (let i = 0; i < 4200; i++) {
        const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
        const y = (Math.sin(i * 78.233) * 43758.5453) % 1;
        const px = Math.abs(x) * 512;
        const py = Math.abs(y) * 512;
        const len = 4 + (i % 5) * 1.4;
        const tilt = ((i % 7) - 3) * 0.9;

        ctx.strokeStyle = grassColors[i % grassColors.length];
        ctx.lineWidth = 1.2 + (i % 2) * 0.5;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + tilt, py - len);
        ctx.stroke();
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }, []);

  // 1. 연못에서 원형 데크 입구로 이어지는 부드러운 디딤돌 돌길
  const pathStones = useMemo(() => {
    const stones: [number, number, number][] = [];
    const count = 9;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const x = THREE.MathUtils.lerp(-9.8, -14.2, t) + Math.sin(t * Math.PI) * 0.4;
      const z = THREE.MathUtils.lerp(4.8, 9.8, t);
      stones.push([x, 0.04, z]);
    }
    return stones;
  }, []);

  // 2. 데크 둘레를 따라 은은하게 밝히는 낮은 원목 정원등 (8개)
  const lanterns = useMemo(() => {
    const list: [number, number][] = [];
    const count = 8;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const lx = Math.cos(angle) * (radius - 0.6);
      const lz = Math.sin(angle) * (radius - 0.6);
      list.push([lx, lz]);
    }
    return list;
  }, [radius]);

  // 3. 8개 파란 기둥 사이를 잇는 현수선 줄 8개 지오메트리
  const ropeGeometries = useMemo(() => {
    const ropes: THREE.TubeGeometry[] = [];
    const attachY = deckHeight + SEOWON_PILLAR_HEIGHT - 0.14;
    const sag = 0.28;

    for (let i = 0; i < SEOWON_PILLARS.length; i++) {
      const p1 = SEOWON_PILLARS[i];
      const p2 = SEOWON_PILLARS[(i + 1) % SEOWON_PILLARS.length];
      const start = new THREE.Vector3(p1.localX, attachY, p1.localZ);
      const end = new THREE.Vector3(p2.localX, attachY, p2.localZ);

      const curvePts: THREE.Vector3[] = [];
      const segs = 20;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const pt = new THREE.Vector3().lerpVectors(start, end, t);
        pt.y -= 4 * sag * t * (1 - t);
        curvePts.push(pt);
      }
      const curve = new THREE.CatmullRomCurve3(curvePts);
      ropes.push(new THREE.TubeGeometry(curve, 24, 0.014, 6, false));
    }
    return ropes;
  }, [deckHeight]);

  // 4. InstancedMesh 초기 배치 및 색상별 연등 배치 (총 144개 전통 연꽃등)
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    const cap = lanternCapRef.current;
    const bottomCap = lanternBottomCapRef.current;
    const cord = lanternCordRef.current;
    const tag = lanternTagRef.current;
    if (!cap || !bottomCap || !cord || !tag) return;

    SEOWON_LANTERN_PLACEMENTS.forEach((lp, i) => {
      // 줄에서 내려오는 고리줄
      dummy.position.set(lp.x, lp.y - 0.06, lp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cord.setMatrixAt(i, dummy.matrix);

      // 연등 상단 금빛 갓
      dummy.position.set(lp.x, lp.y - 0.125, lp.z);
      dummy.updateMatrix();
      cap.setMatrixAt(i, dummy.matrix);

      // 연등 하단 금빛 받침
      dummy.position.set(lp.x, lp.y - 0.375, lp.z);
      dummy.updateMatrix();
      bottomCap.setMatrixAt(i, dummy.matrix);

      // 소원 띠지가 따로 달린 연등은 기본 작은 꼬리표를 숨김(scale 0)
      if (wishLanternIndexSet.has(i)) {
        dummy.position.set(lp.x, lp.y - 0.48, lp.z);
        dummy.scale.set(0, 0, 0);
      } else {
        dummy.position.set(lp.x, lp.y - 0.48, lp.z);
        dummy.scale.set(1, 1, 1);
      }
      dummy.updateMatrix();
      tag.setMatrixAt(i, dummy.matrix);
    });

    // 6가지 전통 연등 색상 그룹별 몸체 및 연꽃잎 띠 배치
    lanternsByColor.forEach((groupList, colorIdx) => {
      const bodyMesh = lanternBodyRefs.current[colorIdx];
      const petalMesh = lanternPetalRefs.current[colorIdx];
      if (!bodyMesh || !petalMesh) return;

      groupList.forEach((lp, localIdx) => {
        dummy.position.set(lp.x, lp.y - 0.25, lp.z);
        dummy.rotation.set(0, (lp.index * 0.4) % Math.PI, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bodyMesh.setMatrixAt(localIdx, dummy.matrix);

        dummy.rotation.set(0, (lp.index * 0.4 + Math.PI / 8) % Math.PI, 0);
        dummy.updateMatrix();
        petalMesh.setMatrixAt(localIdx, dummy.matrix);
      });

      bodyMesh.instanceMatrix.needsUpdate = true;
      petalMesh.instanceMatrix.needsUpdate = true;
    });

    cord.instanceMatrix.needsUpdate = true;
    cap.instanceMatrix.needsUpdate = true;
    bottomCap.instanceMatrix.needsUpdate = true;
    tag.instanceMatrix.needsUpdate = true;
  }, [dummy, wishLanternIndexSet, lanternsByColor]);

  // 5. 기본 연등 하단 꼬리표가 산들바람에 살랑살랑 흔들리는 애니메이션
  useFrame((state) => {
    const tag = lanternTagRef.current;
    if (!tag) return;
    const time = state.clock.getElapsedTime();

    for (let i = 0; i < SEOWON_LANTERN_PLACEMENTS.length; i++) {
      const lp = SEOWON_LANTERN_PLACEMENTS[i];
      if (wishLanternIndexSet.has(i)) {
        dummy.position.set(lp.x, lp.y - 0.48, lp.z);
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        tag.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const sway = Math.sin(time * 2.1 + lp.phase) * 0.12;
      dummy.position.set(lp.x + sway * 0.04, lp.y - 0.48, lp.z);
      dummy.rotation.set(0, (i * 0.6) % Math.PI, sway);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      tag.setMatrixAt(i, dummy.matrix);
    }
    tag.instanceMatrix.needsUpdate = true;
  });

  // 6. 원형 데크 바닥의 나무 널판 디테일 링 (동심원 줄눈)
  const ringSteps = [3, 6, 9, 12, 13.8];

  return (
    <group position={[centerX, centerY, centerZ]}>
      {/* 1. 메인 원형 밝은 원목 데크 상판 */}
      <mesh position={[0, deckHeight / 2, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[radius, radius + 0.15, deckHeight, 64]} />
        <meshStandardMaterial
          color="#dfc5a4"
          roughness={0.65}
          metalness={0.05}
        />
      </mesh>

      {/* 2. 데크 외곽 테두리 마감 턱 (짙은 원목 코핑) */}
      <mesh position={[0, deckHeight + 0.01, 0]} receiveShadow>
        <ringGeometry args={[radius - 0.35, radius, 64]} />
        <meshStandardMaterial color="#b38a60" roughness={0.7} side={THREE.DoubleSide} />
      </mesh>

      {/* 3. 데크 바닥의 동심원 널판 이음새 라인 */}
      {ringSteps.map((r, idx) => (
        <mesh key={idx} rotation={[-Math.PI / 2, 0, 0]} position={[0, deckHeight + 0.005, 0]}>
          <ringGeometry args={[r - 0.02, r + 0.02, 64]} />
          <meshBasicMaterial color="#bfa17c" />
        </mesh>
      ))}

      {/* 4. 방사형 널판 구분선 (16방위 원목 줄눈) */}
      {Array.from({ length: 16 }).map((_, i) => {
        const rad = (i / 16) * Math.PI * 2;
        return (
          <mesh
            key={i}
            rotation={[-Math.PI / 2, 0, rad]}
            position={[0, deckHeight + 0.006, 0]}
          >
            <planeGeometry args={[0.03, radius * 2 - 0.8]} />
            <meshBasicMaterial color="#bfa17c" />
          </mesh>
        );
      })}

      {/* 4-B. 서원동산 중심 반경 3m 자연 잔디 원판 & 경계 마감 테두리 */}
      <group position={[0, deckHeight, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} receiveShadow>
          <circleGeometry args={[3.0, 56]} />
          <meshStandardMaterial map={centerGrassTexture} roughness={0.94} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.016, 0]} receiveShadow>
          <ringGeometry args={[2.97, 3.07, 56]} />
          <meshStandardMaterial color="#8c6239" roughness={0.82} side={THREE.DoubleSide} />
        </mesh>
      </group>

      {/* 4-C. 서원동산 둘레 파란색 기둥 8개 (높이 3m, 지름 0.3m) + 각 기둥 아래 지름 2m(반경 1m) 소원 잔디 */}
      {SEOWON_PILLARS.map((p) => (
        <group key={p.id} position={[p.localX, deckHeight, p.localZ]}>
          {/* 각 파란 기둥 아래 지름 2m(반지름 1.0m) 원형 잔디 — 위에 올라서면 연등 소원 쓰기 창이 열림 */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.013, 0]} receiveShadow>
            <circleGeometry args={[SEOWON_PILLAR_GRASS_RADIUS, 40]} />
            <meshStandardMaterial map={centerGrassTexture} roughness={0.92} />
          </mesh>
          {/* 지름 2m 잔디 외곽 은은한 원목/황금빛 경계 링 */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.017, 0]} receiveShadow>
            <ringGeometry args={[SEOWON_PILLAR_GRASS_RADIUS - 0.03, SEOWON_PILLAR_GRASS_RADIUS + 0.04, 40]} />
            <meshStandardMaterial color="#a16207" roughness={0.78} side={THREE.DoubleSide} />
          </mesh>

          {/* 기둥 밑동 원형 주춧돌/받침 */}
          <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[SEOWON_PILLAR_RADIUS + 0.04, SEOWON_PILLAR_RADIUS + 0.06, 0.1, 18]} />
            <meshStandardMaterial color="#1e3a8a" roughness={0.6} metalness={0.15} />
          </mesh>

          {/* 메인 파란색 기둥 (높이 3.0m, 지름 0.3m -> 반지름 0.15m) */}
          <mesh position={[0, SEOWON_PILLAR_HEIGHT / 2, 0]} castShadow receiveShadow>
            <cylinderGeometry
              args={[SEOWON_PILLAR_RADIUS, SEOWON_PILLAR_RADIUS, SEOWON_PILLAR_HEIGHT, 20]}
            />
            <meshStandardMaterial color="#2563eb" roughness={0.45} metalness={0.18} />
          </mesh>

          {/* 기둥 꼭대기 마감 캡 & 줄 걸이 장식 */}
          <mesh position={[0, SEOWON_PILLAR_HEIGHT + 0.03, 0]} castShadow>
            <cylinderGeometry args={[SEOWON_PILLAR_RADIUS + 0.03, SEOWON_PILLAR_RADIUS + 0.02, 0.06, 20]} />
            <meshStandardMaterial color="#1d4ed8" roughness={0.4} metalness={0.25} />
          </mesh>
          <mesh position={[0, SEOWON_PILLAR_HEIGHT + 0.09, 0]} castShadow>
            <sphereGeometry args={[0.075, 14, 14]} />
            <meshStandardMaterial color="#93c5fd" roughness={0.3} metalness={0.4} />
          </mesh>
        </group>
      ))}

      {/* 4-D. 8개 기둥 사이를 잇는 현수선 줄 (8구간) */}
      {ropeGeometries.map((geo, idx) => (
        <mesh key={idx} geometry={geo}>
          <meshStandardMaterial color="#334155" roughness={0.7} />
        </mesh>
      ))}

      {/* 4-E. 기둥 사이 줄에 0.5m 간격으로 걸린 오색 전통 연꽃등 (frustumCulled={false}로 어느 각도에서도 항상 선명하게 표시) */}
      <instancedMesh
        ref={lanternCordRef}
        args={[undefined, undefined, SEOWON_LANTERN_PLACEMENTS.length]}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.006, 0.006, 0.12, 6]} />
        <meshBasicMaterial color="#475569" />
      </instancedMesh>

      {/* 연등 상단 금빛 갓 */}
      <instancedMesh
        ref={lanternCapRef}
        args={[undefined, undefined, SEOWON_LANTERN_PLACEMENTS.length]}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.042, 0.088, 0.042, 10]} />
        <meshStandardMaterial color="#d97706" roughness={0.4} metalness={0.35} />
      </instancedMesh>

      {/* 연등 하단 금빛 받침 */}
      <instancedMesh
        ref={lanternBottomCapRef}
        args={[undefined, undefined, SEOWON_LANTERN_PLACEMENTS.length]}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.075, 0.04, 0.036, 10]} />
        <meshStandardMaterial color="#b45309" roughness={0.45} metalness={0.35} />
      </instancedMesh>

      {/* 6가지 전통 사찰 오색 연꽃등 몸체 + 연꽃잎 띠 */}
      {PALETTE_HEX.map((hex, colorIdx) => (
        <React.Fragment key={hex}>
          <instancedMesh
            ref={(el) => {
              lanternBodyRefs.current[colorIdx] = el;
            }}
            args={[lotusBodyGeo, undefined, lanternsByColor[colorIdx].length]}
            frustumCulled={false}
          >
            <meshStandardMaterial
              color={hex}
              emissive={hex}
              emissiveIntensity={0.42}
              roughness={0.42}
              side={THREE.DoubleSide}
            />
          </instancedMesh>
          <instancedMesh
            ref={(el) => {
              lanternPetalRefs.current[colorIdx] = el;
            }}
            args={[lotusPetalRingGeo, undefined, lanternsByColor[colorIdx].length]}
            frustumCulled={false}
          >
            <meshStandardMaterial
              color={hex}
              emissive="#fff7ed"
              emissiveIntensity={0.28}
              roughness={0.5}
              transparent
              opacity={0.9}
              side={THREE.DoubleSide}
            />
          </instancedMesh>
        </React.Fragment>
      ))}

      {/* 기본 연등 하단 노란 꼬리표 */}
      <instancedMesh
        ref={lanternTagRef}
        args={[undefined, undefined, SEOWON_LANTERN_PLACEMENTS.length]}
        frustumCulled={false}
      >
        <boxGeometry args={[0.042, 0.19, 0.006]} />
        <meshStandardMaterial color="#fef08a" emissive="#fde047" emissiveIntensity={0.25} roughness={0.55} />
      </instancedMesh>

      {/* 4-F. 소원이 적힌 연등들의 실제 3D 전통 한지 세로 소원 띠지 & 금빛 오라 */}
      {wishes.map((wish) => {
        const placement = SEOWON_LANTERN_PLACEMENTS[wish.lanternIndex];
        if (!placement) return null;
        return <WishLanternDisplay key={wish.id} wish={wish} placement={placement} />;
      })}

      {/* 5. 데크 가장자리의 아늑한 낮은 원목 등롱 */}
      {lanterns.map(([lx, lz], i) => (
        <group key={i} position={[lx, deckHeight, lz]}>
          <mesh position={[0, 0.12, 0]} castShadow>
            <cylinderGeometry args={[0.18, 0.22, 0.24, 12]} />
            <meshStandardMaterial color="#8a5e38" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.32, 0]}>
            <cylinderGeometry args={[0.14, 0.14, 0.2, 12]} />
            <meshBasicMaterial color="#fef3c7" />
          </mesh>
          <mesh position={[0, 0.46, 0]} castShadow>
            <coneGeometry args={[0.26, 0.14, 12]} />
            <meshStandardMaterial color="#6a4425" roughness={0.8} />
          </mesh>
          {i % 2 === 0 && (
            <pointLight
              position={[0, 0.35, 0]}
              color="#fde047"
              intensity={0.4}
              distance={4.5}
              decay={2}
            />
          )}
        </group>
      ))}

      {/* 6. 서원동산 중앙 금동미륵보살반가사유상 3D 조각상 (금강좌를 등지고 남쪽 정면을 바라봄) */}
      <MaitreyaStatue position={[0, deckHeight, 0]} rotation={[0, 0, 0]} />

      {/* 7. 연못에서 데크로 이어지는 자연스러운 돌길 */}
      <group position={[-centerX, -centerY, -centerZ]}>
        {pathStones.map(([sx, sy, sz], idx) => (
          <mesh
            key={idx}
            position={[sx, sy, sz]}
            rotation={[-Math.PI / 2, 0, idx * 0.4]}
            receiveShadow
            castShadow
          >
            <cylinderGeometry args={[0.42, 0.48, 0.08, 12]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.9} />
          </mesh>
        ))}
      </group>
    </group>
  );
};
