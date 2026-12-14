import React, { useMemo, useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MaitreyaStatue } from './MaitreyaStatue';

interface Props {
  position?: [number, number, number];
  radius?: number;
}

export const SEOWON_CENTER_X = -24;
export const SEOWON_CENTER_Z = 12;
export const SEOWON_PILLAR_RING_RADIUS = 12.6; // 금강좌 뒤쪽까지 넉넉히 감싸는 팔각형 기둥 반경
export const SEOWON_PILLAR_HEIGHT = 3.0;       // 기둥 높이 3m
export const SEOWON_PILLAR_RADIUS = 0.15;      // 기둥 지름 0.3m (반지름 0.15m)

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

interface LanternPlacement {
  x: number;
  y: number;
  z: number;
  color: THREE.Color;
  phase: number;
}

export const CircleDeck: React.FC<Props> = ({
  position = [SEOWON_CENTER_X, 0, SEOWON_CENTER_Z],
  radius = 14,
}) => {
  const [centerX, centerY, centerZ] = position;
  const deckHeight = 0.18;

  const lanternBodyRef = useRef<THREE.InstancedMesh>(null);
  const lanternCapRef = useRef<THREE.InstancedMesh>(null);
  const lanternCordRef = useRef<THREE.InstancedMesh>(null);
  const lanternTagRef = useRef<THREE.InstancedMesh>(null);

  // 0. 서원동산 중심 반경 3m 자연 잔디 고해상도 캔버스 텍스처
  const centerGrassTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // 화사하고 생기 있는 잔디 그라데이션 바탕
      const grad = ctx.createRadialGradient(256, 256, 20, 256, 256, 256);
      grad.addColorStop(0, '#5a8f3d');
      grad.addColorStop(0.65, '#4c7e34');
      grad.addColorStop(1, '#3e6a2a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);

      // 촘촘하고 자연스러운 풀잎 결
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

  // 3. 8개 파란 기둥 사이를 잇는 현수선 줄 8개 & 0.5m 간격 연등 배치 좌표 계산
  const { ropeGeometries, lanternPlacements } = useMemo(() => {
    const ropes: THREE.TubeGeometry[] = [];
    const placements: LanternPlacement[] = [];

    // 사찰 전통 오색 연등 팔레트 (분홍, 연노랑, 주황, 연초록, 백색, 하늘빛)
    const paletteHex = ['#f472b6', '#facc15', '#fb923c', '#4ade80', '#fef3c7', '#60a5fa'];
    const paletteColors = paletteHex.map((hex) => new THREE.Color(hex));

    const attachY = deckHeight + SEOWON_PILLAR_HEIGHT - 0.14; // 기둥 상단 고리 높이 (deckHeight + 2.86m)
    const sag = 0.28; // 줄이 가운데로 자연스럽게 살짝 처지는 깊이
    const spacing = 0.5; // 요청된 연등 간격 0.5m

    let globalIdx = 0;

    for (let i = 0; i < SEOWON_PILLARS.length; i++) {
      const p1 = SEOWON_PILLARS[i];
      const p2 = SEOWON_PILLARS[(i + 1) % SEOWON_PILLARS.length];

      const start = new THREE.Vector3(p1.localX, attachY, p1.localZ);
      const end = new THREE.Vector3(p2.localX, attachY, p2.localZ);
      const spanLen = start.distanceTo(end); // 약 9.64m

      // 현수선 곡선 점 생성 (줄 메쉬용)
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

      // 기둥 표면에서 여유를 두고 정확히 0.5m 간격으로 연등 배치
      const usableLen = spanLen - 0.85; // 양끝 기둥 반경(0.15m) + 여유
      const count = Math.floor(usableLen / spacing) + 1;
      const totalSpanForLanterns = (count - 1) * spacing;
      const startDist = (spanLen - totalSpanForLanterns) / 2;

      for (let k = 0; k < count; k++) {
        const dist = startDist + k * spacing;
        const t = dist / spanLen;
        const pt = new THREE.Vector3().lerpVectors(start, end, t);
        pt.y -= 4 * sag * t * (1 - t);

        placements.push({
          x: pt.x,
          y: pt.y,
          z: pt.z,
          color: paletteColors[globalIdx % paletteColors.length],
          phase: globalIdx * 0.55,
        });
        globalIdx++;
      }
    }

    return { ropeGeometries: ropes, lanternPlacements: placements };
  }, [deckHeight]);

  // 4. InstancedMesh 초기 배치 및 색상 설정 (총 144개 연등을 4개 드로우 콜로 60fps 렌더링)
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    const body = lanternBodyRef.current;
    const cap = lanternCapRef.current;
    const cord = lanternCordRef.current;
    const tag = lanternTagRef.current;
    if (!body || !cap || !cord || !tag) return;

    lanternPlacements.forEach((lp, i) => {
      // 줄에서 내려오는 고리줄
      dummy.position.set(lp.x, lp.y - 0.06, lp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cord.setMatrixAt(i, dummy.matrix);

      // 연등 상단 갓
      dummy.position.set(lp.x, lp.y - 0.125, lp.z);
      dummy.updateMatrix();
      cap.setMatrixAt(i, dummy.matrix);

      // 연꽃 연등 몸체 (살짝 납작한 둥근 연꽃등 실루엣)
      dummy.position.set(lp.x, lp.y - 0.23, lp.z);
      dummy.scale.set(1.0, 0.86, 1.0);
      dummy.updateMatrix();
      body.setMatrixAt(i, dummy.matrix);
      body.setColorAt(i, lp.color);

      // 연등 하단 소원 꼬리표(술)
      dummy.position.set(lp.x, lp.y - 0.42, lp.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      tag.setMatrixAt(i, dummy.matrix);
    });

    cord.instanceMatrix.needsUpdate = true;
    cap.instanceMatrix.needsUpdate = true;
    body.instanceMatrix.needsUpdate = true;
    if (body.instanceColor) body.instanceColor.needsUpdate = true;
    tag.instanceMatrix.needsUpdate = true;
  }, [lanternPlacements, dummy]);

  // 5. 연등 하단 소원지(술)가 산들바람에 살랑살랑 흔들리는 애니메이션
  useFrame((state) => {
    const tag = lanternTagRef.current;
    if (!tag) return;
    const time = state.clock.getElapsedTime();

    for (let i = 0; i < lanternPlacements.length; i++) {
      const lp = lanternPlacements[i];
      const sway = Math.sin(time * 2.1 + lp.phase) * 0.12;
      dummy.position.set(lp.x + sway * 0.04, lp.y - 0.42, lp.z);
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
          color="#dfc5a4" // 따뜻하고 화사한 밝은 자작나무/오크 원목 톤
          roughness={0.65}
          metalness={0.05}
        />
      </mesh>

      {/* 2. 데크 외곽 테두리 마감 턱 (짙은 원목 코핑) */}
      <mesh position={[0, deckHeight + 0.01, 0]} receiveShadow>
        <ringGeometry args={[radius - 0.35, radius, 64]} />
        <meshStandardMaterial color="#b38a60" roughness={0.7} side={THREE.DoubleSide} />
      </mesh>

      {/* 3. 데크 바닥의 동심원 널판 이음새 라인 (고급스러운 원목 마루 질감) */}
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
        {/* 잔디 원판 외곽 낮은 원목 화단 테두리 */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.016, 0]} receiveShadow>
          <ringGeometry args={[2.97, 3.07, 56]} />
          <meshStandardMaterial color="#8c6239" roughness={0.82} side={THREE.DoubleSide} />
        </mesh>
      </group>

      {/* 4-C. 서원동산 둘레 파란색 기둥 8개 (높이 3m, 지름 0.3m) */}
      {SEOWON_PILLARS.map((p) => (
        <group key={p.id} position={[p.localX, deckHeight, p.localZ]}>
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

          {/* 기둥 꼭대기 마감 캡 & 줄 걸이 링 */}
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

      {/* 4-E. 기둥 사이 줄에 0.5m 간격으로 걸린 오색 전통 연등 (InstancedMesh 고성능 렌더링) */}
      {/* 고리 줄 */}
      <instancedMesh
        ref={lanternCordRef}
        args={[undefined, undefined, lanternPlacements.length]}
      >
        <cylinderGeometry args={[0.005, 0.005, 0.12, 5]} />
        <meshBasicMaterial color="#475569" />
      </instancedMesh>

      {/* 연등 상단 갓 */}
      <instancedMesh
        ref={lanternCapRef}
        args={[undefined, undefined, lanternPlacements.length]}
      >
        <cylinderGeometry args={[0.04, 0.075, 0.035, 10]} />
        <meshStandardMaterial color="#d97706" roughness={0.45} metalness={0.35} />
      </instancedMesh>

      {/* 연꽃 연등 몸체 (화사한 전통 오색 & 은은한 발광) */}
      <instancedMesh
        ref={lanternBodyRef}
        args={[undefined, undefined, lanternPlacements.length]}
      >
        <sphereGeometry args={[0.125, 12, 10]} />
        <meshStandardMaterial
          color="#ffffff"
          emissive="#fff3d6"
          emissiveIntensity={0.35}
          roughness={0.45}
        />
      </instancedMesh>

      {/* 연등 아래 산들바람에 흔들리는 소원 꼬리표(술) */}
      <instancedMesh
        ref={lanternTagRef}
        args={[undefined, undefined, lanternPlacements.length]}
      >
        <boxGeometry args={[0.035, 0.17, 0.005]} />
        <meshStandardMaterial color="#fef08a" emissive="#fde047" emissiveIntensity={0.2} roughness={0.6} />
      </instancedMesh>

      {/* 5. 데크 가장자리의 아늑한 낮은 원목 등롱 */}
      {lanterns.map(([lx, lz], i) => (
        <group key={i} position={[lx, deckHeight, lz]}>
          {/* 나무 받침 */}
          <mesh position={[0, 0.12, 0]} castShadow>
            <cylinderGeometry args={[0.18, 0.22, 0.24, 12]} />
            <meshStandardMaterial color="#8a5e38" roughness={0.8} />
          </mesh>
          {/* 한지 갓 & 온화한 호롱불빛 */}
          <mesh position={[0, 0.32, 0]}>
            <cylinderGeometry args={[0.14, 0.14, 0.2, 12]} />
            <meshBasicMaterial color="#fef3c7" />
          </mesh>
          {/* 갓 지붕 */}
          <mesh position={[0, 0.46, 0]} castShadow>
            <coneGeometry args={[0.26, 0.14, 12]} />
            <meshStandardMaterial color="#6a4425" roughness={0.8} />
          </mesh>
          {/* 은은한 앰비언트 포인트 광원 (4개만 배치하여 성능 최적화) */}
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
