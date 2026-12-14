import React, { useMemo, useRef, useState, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import {
  sharedControls,
  setStreamZoneActive,
  subscribePaperBoat,
} from '../player/usePlayerControls';

export const BRIDGE_Z = 14.5;           // 냇물이 하류(남쪽)로 내려오며 오른쪽(+X)으로 굽이치는 정점 위치
export const BRIDGE_HALF_WIDTH = 1.30;  // 다리 통행 가능 폭 2배 확장 (기존 0.65 -> 1.30, 총 폭 2.6m의 넉넉한 회향교)
export const BRIDGE_HALF_LENGTH = 1.85; // 다리 길이 반경 (총 길이 3.7m)
export const STREAM_BLOCK_HALF_WIDTH = 1.52; // 개울물 진입 차단 반경

// 다리 기준 상류(북쪽) 양쪽 3m 가량 바닥 표시 구역 (z: 10.6 ~ 13.8)
export const UPSTREAM_ZONE_Z_MIN = BRIDGE_Z - BRIDGE_HALF_WIDTH - 3.25; // 10.6
export const UPSTREAM_ZONE_Z_MAX = BRIDGE_Z - BRIDGE_HALF_WIDTH - 0.05; // 13.8
export const UPSTREAM_BANK_INNER = 1.48; // 개천 가장자리 시작 거리
export const UPSTREAM_BANK_OUTER = 4.48; // 양쪽으로 3m 폭 (1.48 ~ 4.48)

// 법당 오른쪽 개천의 중심 X 좌표 (북쪽 z=-36 에서 남쪽 z=+36 으로 구비구비 흐르는 곡선)
export function getStreamCenterX(z: number): number {
  return 13.2 - Math.cos((z - 6.0) * 0.36) * 2.0 + Math.sin((z - 6.0) * 0.18) * 0.7;
}

// 캐릭터가 다리 상류 양쪽 3m 표시 구역 위에 올라섰는지 판정
export function isInUpstreamReleaseZone(x: number, z: number): boolean {
  if (z < UPSTREAM_ZONE_Z_MIN - 0.15 || z > UPSTREAM_ZONE_Z_MAX + 0.15) return false;
  const cx = getStreamCenterX(z);
  const dx = Math.abs(x - cx);
  return dx >= UPSTREAM_BANK_INNER - 0.25 && dx <= UPSTREAM_BANK_OUTER + 0.2;
}

// 다리 위에서의 아치형 바닥 높이 계산
export function getBridgeHeight(x: number, z: number): number {
  if (Math.abs(z - BRIDGE_Z) > BRIDGE_HALF_WIDTH + 0.08) return 0;
  const centerX = getStreamCenterX(BRIDGE_Z);
  const dx = x - centerX;
  if (Math.abs(dx) > BRIDGE_HALF_LENGTH) return 0;
  const norm = dx / BRIDGE_HALF_LENGTH; // -1 ~ 1
  return Math.max(0, (1 - norm * norm) * 0.34);
}

interface PaperBoatItem {
  id: number;
  label: '분노' | '두려움';
  startZ: number;
  elapsed: number;
  seed: number;
}

const BOAT_DRIFT_DURATION = 16.0; // 종이배가 천천히 하류로 흘러가 사라지는 시간 (16초)
const BOAT_DRIFT_DISTANCE = 22.0; // 상류에서 다리 밑을 지나 하류로 흘러가는 거리 (22m)

export const MountainStream: React.FC = () => {
  const waterMatRef = useRef<THREE.ShaderMaterial>(null);

  // 흘러가는 종이배 목록 상태 및 애니메이션 참조
  const [paperBoats, setPaperBoats] = useState<PaperBoatItem[]>([]);
  const boatsRef = useRef<PaperBoatItem[]>([]);
  const boatGroupRefs = useRef<Map<number, THREE.Group>>(new Map());
  const nextBoatIdRef = useRef(1);

  useEffect(() => {
    const unsub = subscribePaperBoat((label) => {
      // 현재 캐릭터의 Z 좌표(상류 표시 구역 내) 근처 물가에서 종이배를 띄움
      const pZ = THREE.MathUtils.clamp(
        sharedControls.playerZ,
        UPSTREAM_ZONE_Z_MIN,
        UPSTREAM_ZONE_Z_MAX
      );
      const newBoat: PaperBoatItem = {
        id: nextBoatIdRef.current++,
        label,
        startZ: pZ,
        elapsed: 0,
        seed: Math.random() * Math.PI * 2,
      };
      boatsRef.current = [...boatsRef.current, newBoat];
      setPaperBoats([...boatsRef.current]);
    });
    return () => {
      unsub();
    };
  }, []);

  // 1. getStreamCenterX(z) 수식을 그대로 따라가는 3D 스플라인 곡선 생성
  const streamCurve = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const steps = 48;
    for (let i = 0; i <= steps; i++) {
      const z = THREE.MathUtils.lerp(-36, 36, i / steps);
      pts.push(new THREE.Vector3(getStreamCenterX(z), 0, z));
    }
    return new THREE.CatmullRomCurve3(pts);
  }, []);

  // 2. 곡선을 따라 평평한 리본 형태의 수면 및 강바닥 메쉬 지오메트리 생성
  const { waterGeometry, bedGeometry, bankRocks } = useMemo(() => {
    const segments = 160;
    const waterHalfWidth = 1.22; // 수면 폭 약 2.44m
    const bedHalfWidth = 1.70;   // 자갈 강바닥 폭 약 3.4m

    const buildRibbon = (halfW: number, yHeight: number, meanderWidthMod: boolean) => {
      const positions = new Float32Array((segments + 1) * 2 * 3);
      const uvs = new Float32Array((segments + 1) * 2 * 2);
      const indices: number[] = [];

      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const pt = streamCurve.getPointAt(t);
        const tangent = streamCurve.getTangentAt(t).normalize();
        const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();

        const widthScale = meanderWidthMod ? 1.0 + Math.sin(t * Math.PI * 9) * 0.14 : 1.0;
        const w = halfW * widthScale;

        const leftPt = pt.clone().addScaledVector(normal, w);
        const rightPt = pt.clone().addScaledVector(normal, -w);

        const vIdx = i * 2;
        positions[vIdx * 3 + 0] = leftPt.x;
        positions[vIdx * 3 + 1] = yHeight;
        positions[vIdx * 3 + 2] = leftPt.z;

        positions[(vIdx + 1) * 3 + 0] = rightPt.x;
        positions[(vIdx + 1) * 3 + 1] = yHeight;
        positions[(vIdx + 1) * 3 + 2] = rightPt.z;

        uvs[vIdx * 2 + 0] = t;
        uvs[vIdx * 2 + 1] = 0;
        uvs[(vIdx + 1) * 2 + 0] = t;
        uvs[(vIdx + 1) * 2 + 1] = 1;

        if (i < segments) {
          const a = i * 2;
          const b = i * 2 + 1;
          const c = (i + 1) * 2;
          const d = (i + 1) * 2 + 1;
          indices.push(a, b, c, b, d, c);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    };

    const wGeo = buildRibbon(waterHalfWidth, 0.032, true);
    const bGeo = buildRibbon(bedHalfWidth, 0.012, true);

    // 개천 양옆 기슭을 따라 자연스럽게 놓인 강돌과 바위들 (다리 입구 구간은 통행을 위해 비워둠)
    const rocks: { pos: [number, number, number]; scale: [number, number, number]; rot: number; color: string }[] = [];
    const rockColors = ['#64748b', '#78716c', '#57534e', '#475569'];
    const rockCount = 72;

    for (let i = 0; i < rockCount; i++) {
      const t = (i + 0.5) / rockCount;
      const pt = streamCurve.getPointAt(t);

      // 작은 다리(회향교) 진입로 및 상류 3m 종이배 띄우기 구역 주변은 바위를 놓지 않아 편하게 서 있을 수 있게 함
      if (pt.z >= UPSTREAM_ZONE_Z_MIN - 0.3 && pt.z <= BRIDGE_Z + BRIDGE_HALF_WIDTH + 0.6) continue;

      const tangent = streamCurve.getTangentAt(t).normalize();
      const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();

      const side = i % 2 === 0 ? 1 : -1;
      const distFromCenter = 1.32 + ((i * 7) % 5) * 0.1;
      const rockPt = pt.clone().addScaledVector(normal, side * distFromCenter);

      const rSize = 0.24 + ((i * 13) % 7) * 0.042;
      rocks.push({
        pos: [rockPt.x, rSize * 0.35, rockPt.z],
        scale: [rSize * 1.2, rSize * 0.65, rSize],
        rot: (i * 1.7) % Math.PI,
        color: rockColors[i % rockColors.length],
      });
    }

    return { waterGeometry: wGeo, bedGeometry: bGeo, bankRocks: rocks };
  }, [streamCurve]);

  // 3. 북쪽(u=0)에서 남쪽(u=1)으로 맑은 물결과 윤슬이 끊임없이 흘러가는 커스텀 워터 셰이더
  const waterShaderMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDeepColor: { value: new THREE.Color('#1e6078') },
        uShallowColor: { value: new THREE.Color('#38a3a5') },
        uFoamColor: { value: new THREE.Color('#e0f2fe') },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uFoamColor;
        varying vec2 vUv;

        void main() {
          float flow1 = sin(vUv.x * 42.0 - uTime * 3.2 + sin(vUv.y * 8.0) * 1.5);
          float flow2 = cos(vUv.x * 68.0 - uTime * 4.6 - cos(vUv.y * 12.0) * 1.8);
          float ripple = (flow1 + flow2) * 0.5;

          float centerFactor = sin(vUv.y * 3.14159265);
          vec3 baseWater = mix(uShallowColor, uDeepColor, pow(centerFactor, 0.7));

          float foamLine = smoothstep(0.62, 0.92, ripple) * centerFactor;
          float bankFoam = smoothstep(0.18, 0.02, abs(vUv.y - 0.5) - 0.36) * 0.25 * (0.5 + 0.5 * flow1);

          vec3 finalColor = mix(baseWater, uFoamColor, clamp(foamLine * 0.55 + bankFoam, 0.0, 0.85));

          float edgeAlpha = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
          gl_FragColor = vec4(finalColor, edgeAlpha * 0.88);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }, []);

  // 4. 개울을 건너는 작은 아치형 원목 다리 (Small Wooden Footbridge) 데이터
  const bridgeCenterX = getStreamCenterX(BRIDGE_Z); // 11.2
  const bridgePlanks = useMemo(() => {
    const list: { x: number; y: number; tilt: number }[] = [];
    const plankCount = 13;
    for (let i = 0; i < plankCount; i++) {
      const norm = -0.92 + (i / (plankCount - 1)) * 1.84; // -0.92 ~ +0.92
      const x = norm * BRIDGE_HALF_LENGTH;
      const y = (1 - norm * norm) * 0.34;
      // 아치 접선 기울기: dy/dx = -2 * norm * 0.34 / BRIDGE_HALF_LENGTH
      const tilt = Math.atan(-2 * norm * (0.34 / BRIDGE_HALF_LENGTH));
      list.push({ x, y, tilt });
    }
    return list;
  }, []);

  // 4-B. 다리 기준 상류(북쪽) 양쪽으로 약 3m 가량 깔리는 싱그러운 자연 잔디 구역 지오메트리 & 텍스처
  const { leftZoneGeo, rightZoneGeo, bankGrassTexture } = useMemo(() => {
    const buildBankStrip = (innerOff: number, outerOff: number, yH: number) => {
      const segs = 28;
      const positions = new Float32Array((segs + 1) * 2 * 3);
      const normals = new Float32Array((segs + 1) * 2 * 3);
      const uvs = new Float32Array((segs + 1) * 2 * 2);
      const indices: number[] = [];

      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const z = THREE.MathUtils.lerp(UPSTREAM_ZONE_Z_MIN, UPSTREAM_ZONE_Z_MAX, u);
        const cx = getStreamCenterX(z);

        const vIdx = i * 2;
        positions[vIdx * 3 + 0] = cx + innerOff;
        positions[vIdx * 3 + 1] = yH;
        positions[vIdx * 3 + 2] = z;

        positions[(vIdx + 1) * 3 + 0] = cx + outerOff;
        positions[(vIdx + 1) * 3 + 1] = yH;
        positions[(vIdx + 1) * 3 + 2] = z;

        // 위쪽(+Y) 정방향 법선 명시 (기존 앞뒷면 중복 인덱스로 법선이 0이 되어 검게 보이던 문제 해결)
        normals[vIdx * 3 + 0] = 0;
        normals[vIdx * 3 + 1] = 1;
        normals[vIdx * 3 + 2] = 0;
        normals[(vIdx + 1) * 3 + 0] = 0;
        normals[(vIdx + 1) * 3 + 1] = 1;
        normals[(vIdx + 1) * 3 + 2] = 0;

        uvs[vIdx * 2 + 0] = 0;
        uvs[vIdx * 2 + 1] = u * 1.4;
        uvs[(vIdx + 1) * 2 + 0] = 1.4;
        uvs[(vIdx + 1) * 2 + 1] = u * 1.4;

        if (i < segs) {
          const a = i * 2;
          const b = i * 2 + 1;
          const c = (i + 1) * 2;
          const d = (i + 1) * 2 + 1;
          indices.push(a, c, b, b, c, d);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      return geo;
    };

    // 싱그러운 강변 명상 잔디 고해상도 캔버스 텍스처
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#4e8436';
      ctx.fillRect(0, 0, 512, 512);

      const grassColors = [
        'rgba(124, 184, 78, 0.56)',
        'rgba(86, 144, 54, 0.50)',
        'rgba(150, 204, 92, 0.44)',
        'rgba(58, 102, 38, 0.45)',
      ];
      for (let i = 0; i < 4200; i++) {
        const x = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1) * 512;
        const y = Math.abs((Math.sin(i * 78.233) * 43758.5453) % 1) * 512;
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
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;

    return {
      leftZoneGeo: buildBankStrip(-UPSTREAM_BANK_OUTER, -UPSTREAM_BANK_INNER, 0.026),
      rightZoneGeo: buildBankStrip(UPSTREAM_BANK_INNER, UPSTREAM_BANK_OUTER, 0.026),
      bankGrassTexture: tex,
    };
  }, []);

  useFrame((state, delta) => {
    const time = state.clock.getElapsedTime();
    waterShaderMaterial.uniforms.uTime.value = time;

    // 1. 캐릭터가 다리 상류 양쪽 3m 표시 바닥 구역에 들어섰는지 실시간 감지
    const inZone = isInUpstreamReleaseZone(sharedControls.playerX, sharedControls.playerZ);
    setStreamZoneActive(inZone);

    // 2. 띄워진 종이배들을 냇물 곡선을 따라 천천히 하류(+Z)로 흘려보내고 서서히 사라지게 함
    if (boatsRef.current.length > 0) {
      let removedAny = false;
      for (const boat of boatsRef.current) {
        boat.elapsed += delta;
        const progress = boat.elapsed / BOAT_DRIFT_DURATION;
        if (progress >= 1.0) {
          removedAny = true;
          continue;
        }

        const currZ = boat.startZ + progress * BOAT_DRIFT_DISTANCE;
        const cx = getStreamCenterX(currZ) + Math.sin(time * 1.4 + boat.seed) * 0.22;
        const nextZ = currZ + 0.35;
        const nextX = getStreamCenterX(nextZ) + Math.sin((time + 0.2) * 1.4 + boat.seed) * 0.22;
        const flowAngle = Math.atan2(nextX - cx, nextZ - currZ);

        const grp = boatGroupRefs.current.get(boat.id);
        if (grp) {
          const bobY = 0.055 + Math.sin(time * 3.5 + boat.seed) * 0.014;
          grp.position.set(cx, bobY, currZ);
          grp.rotation.set(
            Math.sin(time * 2.6 + boat.seed) * 0.06,
            flowAngle,
            Math.cos(time * 2.2 + boat.seed) * 0.08
          );
          // 마지막 25% 구간에서 물결 속으로 천천히 작아지며 사라짐
          const fadeScale = progress > 0.75 ? Math.max(0.01, 1.0 - (progress - 0.75) / 0.25) : 1.0;
          grp.scale.setScalar(fadeScale);
        }
      }

      if (removedAny) {
        boatsRef.current = boatsRef.current.filter((b) => b.elapsed < BOAT_DRIFT_DURATION);
        setPaperBoats([...boatsRef.current]);
      }
    }
  });

  return (
    <group>
      {/* 1. 개천 바닥 자갈/모래층 */}
      <mesh geometry={bedGeometry} receiveShadow>
        <meshStandardMaterial color="#6b6659" roughness={0.95} side={THREE.DoubleSide} />
      </mesh>

      {/* 2. 북쪽에서 남쪽으로 구비구비 흘러내리는 맑은 개천 수면 */}
      <mesh ref={waterMatRef as any} geometry={waterGeometry}>
        <primitive object={waterShaderMaterial} attach="material" />
      </mesh>

      {/* 2-B. 회향교 상류 양쪽 3m 구역 싱그러운 강변 자연 잔디밭 */}
      <mesh geometry={leftZoneGeo} receiveShadow>
        <meshStandardMaterial map={bankGrassTexture} roughness={0.92} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={rightZoneGeo} receiveShadow>
        <meshStandardMaterial map={bankGrassTexture} roughness={0.92} side={THREE.DoubleSide} />
      </mesh>

      {/* 2-C. 냇물을 따라 천천히 하류로 흘러가며 사라지는 물 위 연등(유등: "분노" / "두려움") */}
      {paperBoats.map((boat) => {
        const isAnger = boat.label === '분노';
        const outerPetalColor = isAnger ? '#fb7185' : '#60a5fa';
        const innerPetalColor = isAnger ? '#fda4af' : '#bae6fd';
        return (
          <group
            key={boat.id}
            ref={(el) => {
              if (el) boatGroupRefs.current.set(boat.id, el);
              else boatGroupRefs.current.delete(boat.id);
            }}
            position={[getStreamCenterX(boat.startZ), 0.055, boat.startZ]}
          >
            {/* 물 위에 둥둥 떠 있는 초록 연잎 받침 */}
            <mesh position={[0, 0.01, 0]} receiveShadow castShadow>
              <cylinderGeometry args={[0.25, 0.24, 0.016, 18]} />
              <meshStandardMaterial color="#2f6f3e" roughness={0.75} />
            </mesh>

            {/* 바깥쪽 연꽃잎 8장 (활짝 핀 전통 유등 연꽃) */}
            {Array.from({ length: 8 }).map((_, pIdx) => {
              const ang = (pIdx / 8) * Math.PI * 2;
              return (
                <group key={`outer-${pIdx}`} rotation={[0, ang, 0]}>
                  <mesh position={[0, 0.068, 0.115]} rotation={[0.72, 0, 0]} scale={[0.75, 1.0, 0.45]}>
                    <coneGeometry args={[0.075, 0.16, 6]} />
                    <meshStandardMaterial
                      color={outerPetalColor}
                      emissive={outerPetalColor}
                      emissiveIntensity={0.45}
                      roughness={0.4}
                    />
                  </mesh>
                </group>
              );
            })}

            {/* 안쪽 연꽃잎 6장 (촛불을 감싸며 피어난 속꽃잎) */}
            {Array.from({ length: 6 }).map((_, pIdx) => {
              const ang = (pIdx / 6) * Math.PI * 2 + 0.25;
              return (
                <group key={`inner-${pIdx}`} rotation={[0, ang, 0]}>
                  <mesh position={[0, 0.085, 0.072]} rotation={[0.42, 0, 0]} scale={[0.68, 1.0, 0.42]}>
                    <coneGeometry args={[0.06, 0.145, 6]} />
                    <meshStandardMaterial
                      color={innerPetalColor}
                      emissive={innerPetalColor}
                      emissiveIntensity={0.55}
                      roughness={0.35}
                    />
                  </mesh>
                </group>
              );
            })}

            {/* 연등 가운데 작은 초 & 따뜻한 황금빛 불꽃 + 은은한 빛 오라 */}
            <mesh position={[0, 0.055, 0]}>
              <cylinderGeometry args={[0.022, 0.024, 0.07, 10]} />
              <meshStandardMaterial color="#fffbeb" roughness={0.5} />
            </mesh>
            <mesh position={[0, 0.115, 0]}>
              <coneGeometry args={[0.018, 0.055, 8]} />
              <meshBasicMaterial color="#fef08a" />
            </mesh>
            <mesh position={[0, 0.10, 0]}>
              <sphereGeometry args={[0.14, 12, 10]} />
              <meshBasicMaterial
                color="#fde047"
                transparent
                opacity={0.28}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>

            {/* 연등 위에 선명하게 적힌 글씨 ("분노" 또는 "두려움") */}
            <Html position={[0, 0.36, 0]} center>
              <div
                style={{
                  padding: '3px 10px',
                  borderRadius: 12,
                  backgroundColor: isAnger
                    ? 'rgba(153, 27, 27, 0.88)'
                    : 'rgba(30, 58, 138, 0.88)',
                  color: '#fef3c7',
                  border: '1px solid rgba(254, 243, 199, 0.7)',
                  fontSize: 13,
                  fontWeight: 700,
                  fontFamily: "'Noto Serif KR', serif",
                  whiteSpace: 'nowrap',
                  pointerEvents: 'none',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                }}
              >
                🏮 {boat.label}
              </div>
            </Html>
          </group>
        );
      })}

      {/* 3. 개천 기슭을 따라 놓인 자연석 강돌과 바위들 */}
      {bankRocks.map((rock, idx) => (
        <mesh
          key={idx}
          position={rock.pos}
          scale={rock.scale}
          rotation={[0.1, rock.rot, 0.08]}
          castShadow
          receiveShadow
        >
          <dodecahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color={rock.color} roughness={0.9} />
        </mesh>
      ))}

      {/* 4. 개울을 건너는 아담한 아치형 나무 다리 (중심: x=11.2, z=6.0) */}
      <group position={[bridgeCenterX, 0, BRIDGE_Z]}>
        {/* 다리 바닥 아치형 원목 널빤지들 */}
        {bridgePlanks.map((p, i) => (
          <mesh
            key={i}
            position={[p.x, p.y + 0.02, 0]}
            rotation={[0, 0, p.tilt]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[0.23, 0.045, BRIDGE_HALF_WIDTH * 2]} />
            <meshStandardMaterial color={i % 2 === 0 ? '#8c5a32' : '#7c4d28'} roughness={0.8} />
          </mesh>
        ))}

        {/* 다리 하부 양옆 아치 지지대 보 & 상단 난간 기둥/손잡이 */}
        {[-BRIDGE_HALF_WIDTH + 0.06, BRIDGE_HALF_WIDTH - 0.06].map((rz, sideIdx) => (
          <group key={sideIdx} position={[0, 0, rz]}>
            {/* 난간 기둥 5개 (좌우 끝, 중간, 중앙 정점) */}
            {[-0.85, -0.42, 0, 0.42, 0.85].map((norm, pIdx) => {
              const px = norm * BRIDGE_HALF_LENGTH;
              const py = (1 - norm * norm) * 0.34;
              return (
                <group key={pIdx} position={[px, py, 0]}>
                  {/* 수직 기둥 */}
                  <mesh position={[0, 0.22, 0]} castShadow>
                    <cylinderGeometry args={[0.035, 0.04, 0.44, 10]} />
                    <meshStandardMaterial color="#5c3818" roughness={0.85} />
                  </mesh>
                  {/* 기둥 위 작은 둥근 마감 */}
                  <mesh position={[0, 0.45, 0]} castShadow>
                    <sphereGeometry args={[0.045, 10, 10]} />
                    <meshStandardMaterial color="#45270f" roughness={0.8} />
                  </mesh>
                </group>
              );
            })}

            {/* 아치형 손잡이 난간 가로대 (4구간 연결) */}
            {[
              [-0.85, -0.42],
              [-0.42, 0],
              [0, 0.42],
              [0.42, 0.85],
            ].map(([n1, n2], segIdx) => {
              const x1 = n1 * BRIDGE_HALF_LENGTH;
              const y1 = (1 - n1 * n1) * 0.34 + 0.38;
              const x2 = n2 * BRIDGE_HALF_LENGTH;
              const y2 = (1 - n2 * n2) * 0.34 + 0.38;
              const len = Math.hypot(x2 - x1, y2 - y1);
              const angle = Math.atan2(y2 - y1, x2 - x1);
              return (
                <mesh
                  key={segIdx}
                  position={[(x1 + x2) / 2, (y1 + y2) / 2, 0]}
                  rotation={[0, 0, angle]}
                  castShadow
                >
                  <boxGeometry args={[len + 0.04, 0.045, 0.05]} />
                  <meshStandardMaterial color="#6b4220" roughness={0.8} />
                </mesh>
              );
            })}
          </group>
        ))}

        {/* 다리 이름표: '회향교 (回向橋)' 명패 */}
        <Html position={[0, 1.05, 0]} center distanceFactor={8}>
          <div
            style={{
              backgroundColor: 'rgba(69, 26, 3, 0.88)',
              backdropFilter: 'blur(4px)',
              color: '#fef3c7',
              padding: '4px 12px',
              borderRadius: 12,
              border: '1.5px solid #d97706',
              boxShadow: '0 3px 10px rgba(0, 0, 0, 0.35)',
              fontSize: 13,
              fontWeight: 700,
              fontFamily: "'Noto Serif KR', serif",
              letterSpacing: 2,
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
            }}
          >
            회향교
          </div>
        </Html>
      </group>
    </group>
  );
};
