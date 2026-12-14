import React, { useMemo, useRef, useState, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { sound } from '../audio/SoundEffects';
import {
  WishCandleItem,
  subscribeWishCandles,
  openCandleViewer,
  sharedControls,
} from '../player/usePlayerControls';

interface Props {
  position?: [number, number, number];
  rotation?: [number, number, number];
}

export const GEUMGANG_WORLD_X = -24;
export const GEUMGANG_WORLD_Z = 3.5;

// 금강좌 앞 노란 단상(폭 4.5m x 깊이 0.85m) 바로 앞에 같은 사이즈로 깔리는 발원초 잔디 영역 (월드 좌표)
export const GEUMGANG_CANDLE_GRASS_BOUNDS = {
  minX: GEUMGANG_WORLD_X - 2.3, // -26.3
  maxX: GEUMGANG_WORLD_X + 2.3, // -21.7
  minZ: GEUMGANG_WORLD_Z + 2.32, // 5.82
  maxZ: GEUMGANG_WORLD_Z + 3.42, // 6.92
};

// 노란 단상 상단(y=1.50m) 위 발원초 24개 배치 슬롯 (중앙부터 좌우로 예쁘게 채워지도록 정렬)
export const CANDLE_SLOTS: { x: number; z: number }[] = (() => {
  const cols = 12;
  const xs = Array.from({ length: cols }, (_, i) => -1.925 + (i / (cols - 1)) * 3.85);
  // 중앙에서 바깥쪽 순서 인덱스: 5, 6, 4, 7, 3, 8, ...
  const centerOrder = [5, 6, 4, 7, 3, 8, 2, 9, 1, 10, 0, 11];
  const slots: { x: number; z: number }[] = [];
  // 앞줄 12개 (z = 1.88) -> 뒷줄 12개 (z = 1.44)
  for (const z of [1.88, 1.44]) {
    for (const cIdx of centerOrder) {
      slots.push({ x: xs[cIdx], z });
    }
  }
  return slots;
})();

export function pickNextCandleSlot(existing: WishCandleItem[]): number {
  const used = new Set(existing.map((c) => c.slotIndex));
  for (let i = 0; i < CANDLE_SLOTS.length; i++) {
    if (!used.has(i)) return i;
  }
  // 24개가 모두 찼다면 가장 오래된 초의 슬롯을 재사용
  let oldest = existing[0];
  for (const c of existing) {
    if (c.createdAt < oldest.createdAt) oldest = c;
  }
  return oldest ? oldest.slotIndex : 0;
}

// 연등 띠지 방식의 전통 한지 발원초 띠지 캔버스 텍스처 생성
function createCandleWishTexture(text: string, author: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // 1. 따뜻한 밀랍 초 바탕
    const waxGrad = ctx.createLinearGradient(0, 0, 0, 512);
    waxGrad.addColorStop(0, '#fffef7');
    waxGrad.addColorStop(0.5, '#fef3c7');
    waxGrad.addColorStop(1, '#fde68a');
    ctx.fillStyle = waxGrad;
    ctx.fillRect(0, 0, 512, 512);

    // 2. 정면 중앙에 감긴 전통 한지 발원 띠지 영역 (u = 0.22 ~ 0.78)
    const bx = 104;
    const bw = 304;
    const by = 44;
    const bh = 424;

    const paperGrad = ctx.createLinearGradient(bx, by, bx, by + bh);
    paperGrad.addColorStop(0, '#fffdf5');
    paperGrad.addColorStop(1, '#fcebc2');
    ctx.fillStyle = paperGrad;
    ctx.fillRect(bx, by, bw, bh);

    // 주홍/금빛 이중 테두리
    ctx.strokeStyle = '#b91c1c';
    ctx.lineWidth = 7;
    ctx.strokeRect(bx + 6, by + 6, bw - 12, bh - 12);

    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 3;
    ctx.strokeRect(bx + 16, by + 16, bw - 32, bh - 32);

    // 상단 연꽃 문양
    ctx.fillStyle = '#b91c1c';
    ctx.font = "700 28px 'Noto Serif KR', serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🪷', 256, by + 44);

    // 소원 본문: 세로쓰기(최대 3열 자동 분할)
    const chars = Array.from(text.replace(/\s+/g, ' ').trim());
    const maxPerCol = 8;
    const cols: string[][] = [];
    for (let i = 0; i < chars.length; i += maxPerCol) {
      cols.push(chars.slice(i, i + maxPerCol));
    }
    const visibleCols = cols.slice(0, 3);
    const colCount = visibleCols.length;
    const fontSize = colCount === 1 ? 30 : colCount === 2 ? 26 : 22;
    const lineStep = colCount === 1 ? 34 : colCount === 2 ? 32 : 30;
    const colSpacing = colCount === 1 ? 0 : colCount === 2 ? 66 : 56;

    ctx.fillStyle = '#1c1917';
    ctx.font = `700 ${fontSize}px 'Noto Serif KR', 'Malgun Gothic', serif`;
    visibleCols.forEach((colChars, cIdx) => {
      const x = 256 + ((colCount - 1) / 2 - cIdx) * colSpacing;
      const startY = by + 92;
      colChars.forEach((ch, rIdx) => {
        ctx.fillText(ch, x, startY + rIdx * lineStep);
      });
    });

    // 하단 작성자 호칭
    ctx.fillStyle = '#78350f';
    ctx.font = "600 22px 'Noto Serif KR', 'Malgun Gothic', serif";
    ctx.fillText(author.slice(0, 8), 256, by + bh - 34);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// 단상 위에 세워지는 개별 불 밝혀진 발원초 3D 컴포넌트
const WishCandleMesh: React.FC<{
  candle: WishCandleItem;
  slot: { x: number; z: number };
  baseY: number;
}> = ({ candle, slot, baseY }) => {
  const groupRef = useRef<THREE.Group>(null);
  const outerFlameRef = useRef<THREE.Mesh>(null);
  const innerFlameRef = useRef<THREE.Mesh>(null);
  const auraRef = useRef<THREE.Mesh>(null);
  const riseRef = useRef(candle.justCreated ? 0 : 1);
  const [isPlayerNear, setIsPlayerNear] = useState(false);
  const nearRef = useRef(false);

  const labelTexture = useMemo(
    () => createCandleWishTexture(candle.text, candle.author),
    [candle.text, candle.author]
  );

  useEffect(() => {
    return () => {
      labelTexture.dispose();
    };
  }, [labelTexture]);

  useFrame((state, delta) => {
    const time = state.clock.getElapsedTime();

    if (riseRef.current < 1) {
      riseRef.current = Math.min(1, riseRef.current + delta / 1.1);
    }
    const eased = THREE.MathUtils.smoothstep(riseRef.current, 0, 1);

    if (groupRef.current) {
      groupRef.current.position.set(slot.x, baseY - (1 - eased) * 0.22, slot.z);
      groupRef.current.scale.setScalar(0.5 + 0.5 * eased);
    }

    // 촛불 불꽃 자연스러운 일렁임
    const phase = candle.slotIndex * 1.37;
    const flicker = 0.88 + Math.sin(time * 9.5 + phase) * 0.14 + Math.cos(time * 16.0 + phase) * 0.08;
    const sway = Math.sin(time * 5.2 + phase) * 0.08;

    if (outerFlameRef.current) {
      outerFlameRef.current.scale.set(0.95 + flicker * 0.08, flicker * 1.15, 0.95 + flicker * 0.08);
      outerFlameRef.current.rotation.z = sway;
    }
    if (innerFlameRef.current) {
      innerFlameRef.current.scale.set(1, flicker, 1);
      innerFlameRef.current.rotation.z = sway * 0.6;
    }
    if (auraRef.current) {
      auraRef.current.scale.setScalar((0.92 + Math.sin(time * 6.0 + phase) * 0.12) * eased);
    }

    // 캐릭터가 금강좌 노란 단상 앞에 가까이(4.2m 이내) 있을 때 소원 미리보기 표시
    const worldX = GEUMGANG_WORLD_X + slot.x;
    const worldZ = GEUMGANG_WORLD_Z + slot.z;
    const dist = Math.hypot(sharedControls.playerX - worldX, sharedControls.playerZ - worldZ);
    const nowNear = dist <= 3.6;
    if (nowNear !== nearRef.current) {
      nearRef.current = nowNear;
      setIsPlayerNear(nowNear);
    }
  });

  const handleOpen = (e?: { stopPropagation?: () => void }) => {
    if (e?.stopPropagation) e.stopPropagation();
    sound.playSingingBowl();
    openCandleViewer(candle);
  };

  const previewText = candle.text.length > 10 ? `${candle.text.slice(0, 10)}…` : candle.text;

  return (
    <group ref={groupRef} position={[slot.x, baseY, slot.z]} onClick={handleOpen}>
      {/* 황동 연꽃 촛대 받침 */}
      <mesh position={[0, 0.018, 0]} castShadow>
        <cylinderGeometry args={[0.105, 0.12, 0.036, 14]} />
        <meshStandardMaterial color="#ca8a04" metalness={0.65} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.04, 0]}>
        <cylinderGeometry args={[0.088, 0.095, 0.016, 14]} />
        <meshStandardMaterial color="#eab308" metalness={0.55} roughness={0.35} />
      </mesh>

      {/* 소원 한지 띠지가 감긴 두툼한 발원초 몸통 (정면이 남쪽 +Z를 향하도록 회전) */}
      <mesh position={[0, 0.21, 0]} rotation={[0, -Math.PI / 2, 0]} castShadow>
        <cylinderGeometry args={[0.074, 0.078, 0.34, 18]} />
        <meshStandardMaterial
          map={labelTexture}
          emissive="#fef08a"
          emissiveIntensity={0.22}
          roughness={0.5}
        />
      </mesh>

      {/* 초 심지 */}
      <mesh position={[0, 0.39, 0]}>
        <cylinderGeometry args={[0.005, 0.005, 0.03, 6]} />
        <meshBasicMaterial color="#1c1917" />
      </mesh>

      {/* 활짝 타오르는 주황빛 바깥 불꽃 */}
      <mesh ref={outerFlameRef} position={[0, 0.445, 0]}>
        <coneGeometry args={[0.032, 0.105, 10]} />
        <meshBasicMaterial
          color="#ff7b00"
          transparent
          opacity={0.92}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* 눈부신 황금빛 안쪽 심지 불꽃 */}
      <mesh ref={innerFlameRef} position={[0, 0.43, 0]}>
        <coneGeometry args={[0.017, 0.068, 8]} />
        <meshBasicMaterial color="#fef9c3" />
      </mesh>

      {/* 불꽃을 감싸는 따뜻한 빛 후광 오라 */}
      <mesh ref={auraRef} position={[0, 0.44, 0]}>
        <sphereGeometry args={[0.13, 12, 10]} />
        <meshBasicMaterial
          color="#fde047"
          transparent
          opacity={0.32}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* 가까이 다가왔을 때 보이는 소원 미리보기 배지 (클릭 시 한지 발원지 확대) */}
      {isPlayerNear && (
        <Html position={[0, 0.62, 0]} center distanceFactor={5.8}>
          <button
            onClick={handleOpen}
            style={{
              padding: '3px 9px',
              borderRadius: 10,
              backgroundColor: 'rgba(255, 251, 235, 0.92)',
              color: '#451a03',
              border: '1.5px solid #d97706',
              boxShadow: '0 2px 8px rgba(0,0,0,0.28)',
              fontSize: 10.5,
              fontWeight: 700,
              fontFamily: "'Noto Serif KR', serif",
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              pointerEvents: 'auto',
              display: 'flex',
              alignItems: 'center',
              gap: 3,
            }}
          >
            <span>🕯️</span>
            <span>{previewText}</span>
          </button>
        </Html>
      )}
    </group>
  );
};

export const Geumgangjwa: React.FC<Props> = ({
  position = [GEUMGANG_WORLD_X, 0.18, GEUMGANG_WORLD_Z], // 서원동산 안쪽 (북쪽에 넉넉한 순례 보행로 확보)
  rotation = [0, 0, 0],                                  // 남쪽(서원동산 중심)을 향해 웅장하게 서도록 배치
}) => {
  const [candles, setCandles] = useState<WishCandleItem[]>([]);
  const altarLightRef = useRef<THREE.PointLight>(null);

  useEffect(() => {
    return subscribeWishCandles((list) => {
      setCandles(list);
    });
  }, []);

  // 1. 전면 및 후면: 새로 적용된 금강좌 자연석 바위 고화질 텍스처
  const frontTexture = useMemo(() => {
    const loader = new THREE.TextureLoader();
    const tex = loader.load('/geumgangjwa/geumgang_cutout.png');
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 16;
    return tex;
  }, []);

  // 1-B. 노란 단상 앞 잔디(가로 4.5m x 깊이 0.95m) 고해상도 자연 잔디 텍스처
  const frontGrassTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#4e8436';
      ctx.fillRect(0, 0, 512, 256);

      const grassColors = [
        'rgba(124, 184, 78, 0.56)',
        'rgba(86, 144, 54, 0.50)',
        'rgba(150, 204, 92, 0.44)',
        'rgba(58, 102, 38, 0.45)',
      ];
      for (let i = 0; i < 3200; i++) {
        const x = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1) * 512;
        const y = Math.abs((Math.sin(i * 78.233) * 43758.5453) % 1) * 256;
        const len = 4 + (i % 5) * 1.4;
        const tilt = ((i % 7) - 3) * 0.9;
        ctx.strokeStyle = grassColors[i % grassColors.length];
        ctx.lineWidth = 1.2 + (i % 2) * 0.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + tilt, y - len);
        ctx.stroke();
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }, []);

  // 2. 단단한 화강암 기단석 재질
  const graniteMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#8b95a5',
        roughness: 0.9,
        metalness: 0.05,
      }),
    []
  );

  // 3. 참배 촛대 기도대 노란색 원목 재질
  const altarWoodMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#eab308',
        roughness: 0.45,
        metalness: 0.15,
      }),
    []
  );

  useFrame((state) => {
    if (altarLightRef.current) {
      const time = state.clock.getElapsedTime();
      const baseIntensity = candles.length > 0 ? Math.min(2.4, 0.9 + candles.length * 0.25) : 0;
      altarLightRef.current.intensity =
        baseIntensity > 0 ? baseIntensity + Math.sin(time * 7.5) * 0.15 : 0;
    }
  });

  // 규격: 사람 키(1.75m)의 4배 높이 7.0m, 새 금강좌 자연석 비율에 맞춘 가로 폭 9.85m
  const rockHeight = 7.0;
  const rockWidth = 9.85;
  const rockDepth = 1.5;
  const basePlinthHeight = 0.52;
  const altarTopY = basePlinthHeight + 0.98; // 1.50m (노란 단상 지붕 상단)

  return (
    <group
      position={position}
      rotation={rotation}
      onClick={(e) => {
        e.stopPropagation();
        sound.playSingingBowl();
      }}
    >
      {/* ========================================================
          1. 하단 2단 화강암 장대석 기단 (Plinth Foundation)
         ======================================================== */}
      <mesh position={[0, 0.14, 0]} receiveShadow castShadow material={graniteMaterial}>
        <boxGeometry args={[12.2, 0.28, 3.8]} />
      </mesh>
      <mesh position={[0, basePlinthHeight - 0.12, 0]} receiveShadow castShadow material={graniteMaterial}>
        <boxGeometry args={[11.5, 0.24, 3.2]} />
      </mesh>

      {/* ========================================================
          2. 정면: 금강경 전문 및 황금 원형 경구 자연석 바위 (남쪽을 바라봄)
         ======================================================== */}
      <mesh position={[0, basePlinthHeight + rockHeight / 2, 0]} castShadow>
        <planeGeometry args={[rockWidth, rockHeight]} />
        <meshBasicMaterial
          map={frontTexture}
          transparent
          alphaTest={0.05}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* ========================================================
          3. 전면: 노란 단상(참배 촛대 기도대) & 노란 단상 위 불 밝혀진 발원초들
         ======================================================== */}
      <group position={[0, basePlinthHeight, rockDepth / 2 + 0.9]}>
        {/* 기도대 노란색 원목 몸체 */}
        <mesh position={[0, 0.42, 0]} castShadow material={altarWoodMaterial}>
          <boxGeometry args={[4.2, 0.84, 0.65]} />
        </mesh>
        {/* 기도대 상판(발원초를 올려두는 노란 단상 윗면: 가로 4.5m x 깊이 0.85m) */}
        <mesh position={[0, 0.92, 0]} castShadow receiveShadow material={altarWoodMaterial}>
          <boxGeometry args={[4.5, 0.12, 0.85]} />
        </mesh>
        {/* 전면 투명 유리창 케이스 */}
        <mesh position={[0, 0.48, 0.33]}>
          <planeGeometry args={[3.8, 0.65]} />
          <meshStandardMaterial color="#ffffff" transparent opacity={0.35} roughness={0.1} />
        </mesh>
        {/* 기본 내부 촛불 램프들 */}
        {[-1.5, -0.9, -0.3, 0.3, 0.9, 1.5].map((cx, idx) => (
          <group key={idx} position={[cx, 0.42, 0.1]}>
            <mesh>
              <cylinderGeometry args={[0.04, 0.04, 0.16, 8]} />
              <meshBasicMaterial color="#fef08a" />
            </mesh>
            <mesh position={[0, 0.1, 0]}>
              <sphereGeometry args={[0.02, 6, 6]} />
              <meshBasicMaterial color="#f59e0b" />
            </mesh>
          </group>
        ))}
      </group>

      {/* 노란 단상 위에 불 밝혀진 사용자 발원초들 (소원 한지 띠지 + 일렁이는 불꽃) */}
      {candles.map((candle) => {
        const slot = CANDLE_SLOTS[candle.slotIndex];
        if (!slot) return null;
        return <WishCandleMesh key={candle.id} candle={candle} slot={slot} baseY={altarTopY} />;
      })}

      {/* 발원초가 밝혀졌을 때 노란 단상 위를 따스하게 비추는 촛불 조명 */}
      <pointLight
        ref={altarLightRef}
        position={[0, altarTopY + 0.75, 1.8]}
        color="#ffb703"
        intensity={0}
        distance={7.5}
        decay={1.8}
      />

      {/* ========================================================
          4. 노란 단상 바로 앞에 같은 사이즈(4.5m x 0.95m)로 깔린 '발원초 밝히기' 잔디
         ======================================================== */}
      <group position={[0, 0, 2.87]}>
        {/* 싱그러운 자연 잔디 매트 (서원동산 원목 데크 위) */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]} receiveShadow>
          <planeGeometry args={[4.5, 0.95]} />
          <meshStandardMaterial map={frontGrassTexture} roughness={0.92} />
        </mesh>
        {/* 잔디 테두리 원목 마감 몰딩 (4면) */}
        <mesh position={[0, 0.018, -0.49]} receiveShadow>
          <boxGeometry args={[4.6, 0.02, 0.05]} />
          <meshStandardMaterial color="#a16207" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.018, 0.49]} receiveShadow>
          <boxGeometry args={[4.6, 0.02, 0.05]} />
          <meshStandardMaterial color="#a16207" roughness={0.8} />
        </mesh>
        <mesh position={[-2.275, 0.018, 0]} receiveShadow>
          <boxGeometry args={[0.05, 0.02, 1.03]} />
          <meshStandardMaterial color="#a16207" roughness={0.8} />
        </mesh>
        <mesh position={[2.275, 0.018, 0]} receiveShadow>
          <boxGeometry args={[0.05, 0.02, 1.03]} />
          <meshStandardMaterial color="#a16207" roughness={0.8} />
        </mesh>
      </group>

      {/* ========================================================
          5. 후면: 뒤편 참배객을 위한 노란색 촛대 기도대
         ======================================================== */}
      <group position={[0, basePlinthHeight, -rockDepth / 2 - 0.85]} rotation={[0, Math.PI, 0]}>
        <mesh position={[0, 0.38, 0]} castShadow material={altarWoodMaterial}>
          <boxGeometry args={[3.6, 0.76, 0.55]} />
        </mesh>
        <mesh position={[0, 0.84, 0]} castShadow material={altarWoodMaterial}>
          <boxGeometry args={[3.9, 0.1, 0.75]} />
        </mesh>
        {[-1.2, -0.6, 0, 0.6, 1.2].map((cx, idx) => (
          <group key={idx} position={[cx, 0.38, 0.08]}>
            <mesh>
              <cylinderGeometry args={[0.035, 0.035, 0.14, 8]} />
              <meshBasicMaterial color="#fef08a" />
            </mesh>
            <mesh position={[0, 0.09, 0]}>
              <sphereGeometry args={[0.018, 6, 6]} />
              <meshBasicMaterial color="#f59e0b" />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
};
