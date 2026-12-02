import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BRIDGE_Z, BRIDGE_HALF_LENGTH, getStreamCenterX } from './MountainStream';
import { sound } from '../audio/SoundEffects';

// 회향교를 건넌 동쪽 마당의 모닥불 중심 좌표
export const CAMPFIRE_CENTER_X = Math.round((getStreamCenterX(BRIDGE_Z) + BRIDGE_HALF_LENGTH + 5.05) * 100) / 100; // 약 22.8
export const CAMPFIRE_CENTER_Z = BRIDGE_Z; // 14.5
export const CAMPFIRE_COLLISION_RADIUS = 1.02; // 화덕 돌 테두리 + 안전 반경

export interface CampfireSeat {
  id: number;
  x: number;
  z: number;
  /** 의자가 중앙 모닥불을 바라보는 Y축 회전각 (캐릭터 +Z 정면 기준) */
  facingRot: number;
}

const SEAT_RADIUS = 2.45;

// 모닥불 주변을 빙 둘러싼 의자 6개 (회향교 방향인 180도 진입 통로가 열리도록 30도 오프셋 배치)
export const CAMPFIRE_SEATS: CampfireSeat[] = Array.from({ length: 6 }, (_, i) => {
  const angle = ((i * 60 + 30) * Math.PI) / 180;
  const x = CAMPFIRE_CENTER_X + Math.cos(angle) * SEAT_RADIUS;
  const z = CAMPFIRE_CENTER_Z + Math.sin(angle) * SEAT_RADIUS;
  const facingRot = Math.atan2(CAMPFIRE_CENTER_X - x, CAMPFIRE_CENTER_Z - z);
  return { id: i, x, z, facingRot };
});

interface EmberParticle {
  life: number;
  speed: number;
  radius: number;
  angle: number;
  swayFreq: number;
  phase: number;
}

export const CampfireArea: React.FC = () => {
  const fireLightRef = useRef<THREE.PointLight>(null);
  const emberPointsRef = useRef<THREE.Points>(null);
  const lowFlamesRef = useRef<THREE.Group>(null);

  // 1. 이글거리는 참숯 커스텀 셰이더 머티리얼 (겉면은 짙은 숯과 하얀 재, 틈새와 바닥은 붉게 이글거림)
  const charcoalMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vNormal;

        void main() {
          vLocalPos = position;
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vNormal;

        // 부드러운 절차적 3D 노이즈 (숯 표면의 갈라진 틈과 열기 분포 표현)
        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        float noise(vec3 x) {
          vec3 i = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
                mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
            f.z
          );
        }

        void main() {
          vec3 p = vWorldPos * 8.5;
          float n1 = noise(p);
          float n2 = noise(p * 2.3 + vec3(2.1, 1.3, 4.7));
          float cracks = n1 * 0.65 + n2 * 0.35;

          // 바람결에 따라 숨 쉬듯 천천히 이글거리는 파동
          float breath = 0.5 + 0.5 * sin(uTime * 1.9 + vWorldPos.x * 3.1 + vWorldPos.z * 2.7 + n1 * 4.5);
          float deepPulse = 0.5 + 0.5 * sin(uTime * 0.85 - vWorldPos.z * 2.2);

          // 중심과 하단일수록 열기가 더 강함
          float upFace = clamp(vNormal.y, 0.0, 1.0);
          float heatMask = smoothstep(0.28, 0.78, cracks + (1.0 - upFace) * 0.22 + breath * 0.16);

          // 짙은 그을음 숯 -> 가벼운 하얀 숯재 -> 검붉은 열기 -> 시뻘건 참숯 -> 눈부신 주황빛 속불
          vec3 charredWood = vec3(0.08, 0.06, 0.06);
          vec3 ashTint = vec3(0.24, 0.21, 0.20);
          vec3 darkRed = vec3(0.55, 0.05, 0.01);
          vec3 glowingRed = vec3(1.0, 0.22, 0.02);
          vec3 hotOrange = vec3(1.0, 0.62, 0.12);

          // 윗면에 살짝 앉은 하얀 재 느낌
          vec3 baseChar = mix(charredWood, ashTint, smoothstep(0.55, 0.92, upFace * n2 + 0.15));

          // 이글거림 강도
          float glowIntensity = heatMask * (0.68 + 0.32 * breath) * (0.82 + 0.18 * deepPulse);
          vec3 emberColor = mix(darkRed, glowingRed, smoothstep(0.15, 0.6, glowIntensity));
          emberColor = mix(emberColor, hotOrange, smoothstep(0.62, 0.98, glowIntensity));

          vec3 finalColor = mix(baseChar, emberColor, smoothstep(0.12, 0.75, glowIntensity));
          // 강한 이글거림 부위에 은은한 자발광 증폭
          finalColor += emberColor * pow(glowIntensity, 2.2) * 0.75;

          gl_FragColor = vec4(finalColor, 1.0);
        }
      `,
    });
  }, []);

  // 2. 바닥 숯불 베드(이글거리는 잔숯 층) 전용 셰이더
  const emberBedMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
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
        varying vec2 vUv;

        float hash2(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
            mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        void main() {
          vec2 centered = (vUv - 0.5) * 2.0;
          float r = length(centered);
          float radial = 1.0 - smoothstep(0.15, 0.96, r);

          float n = noise2(vUv * 14.0) * 0.6 + noise2(vUv * 29.0 + vec2(3.2, 1.7)) * 0.4;
          float pulse = 0.65 + 0.35 * sin(uTime * 1.7 + n * 6.0 + r * 3.0);

          float heat = radial * (0.45 + 0.55 * n) * pulse;
          vec3 ash = vec3(0.11, 0.09, 0.09);
          vec3 red = vec3(0.95, 0.18, 0.02);
          vec3 orange = vec3(1.0, 0.56, 0.08);

          vec3 col = mix(ash, red, smoothstep(0.12, 0.52, heat));
          col = mix(col, orange, smoothstep(0.55, 0.95, heat));

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }, []);

  // 3. 화덕 테두리 자연석 12개 배치 데이터
  const ringStones = useMemo(() => {
    const colors = ['#57534e', '#44403c', '#64748b', '#52525b'];
    return Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      const r = 0.78 + ((i * 7) % 3) * 0.03;
      const sx = 0.24 + ((i * 5) % 4) * 0.03;
      const sy = 0.16 + ((i * 3) % 3) * 0.025;
      const sz = 0.21 + ((i * 11) % 4) * 0.025;
      return {
        pos: [Math.cos(a) * r, sy * 0.55, Math.sin(a) * r] as [number, number, number],
        scale: [sx, sy, sz] as [number, number, number],
        rot: [((i % 3) - 1) * 0.12, a + 0.4, ((i % 2) - 0.5) * 0.1] as [number, number, number],
        color: colors[i % colors.length],
      };
    });
  }, []);

  // 4. 화덕 안에 수북하게 쌓인 참숯 덩어리 및 숯통나무 데이터
  const charcoalChunks = useMemo(() => {
    const chunks: {
      pos: [number, number, number];
      scale: [number, number, number];
      rot: [number, number, number];
      isLog: boolean;
    }[] = [];

    // 바닥층 큰 참숯 덩어리들 (14개)
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + (i % 2) * 0.18;
      const r = i < 4 ? 0.12 + i * 0.04 : 0.26 + ((i * 7) % 5) * 0.055;
      chunks.push({
        pos: [Math.cos(a) * r, 0.10 + (i < 4 ? 0.07 : (i % 3) * 0.03), Math.sin(a) * r],
        scale: [
          0.14 + (i % 3) * 0.035,
          0.09 + (i % 2) * 0.03,
          0.12 + ((i + 1) % 3) * 0.03,
        ],
        rot: [i * 0.7, a, i * 0.4],
        isLog: false,
      });
    }

    // 위쪽에 엇갈려 타들어가며 숯이 된 장작 5개
    const logAngles = [0.2, 1.35, 2.55, 3.85, 5.1];
    logAngles.forEach((a, idx) => {
      chunks.push({
        pos: [Math.cos(a) * 0.18, 0.18 + (idx % 2) * 0.04, Math.sin(a) * 0.18],
        scale: [0.068, 0.48 + (idx % 2) * 0.08, 0.068],
        rot: [Math.PI / 2 - 0.32 - (idx % 2) * 0.1, a + 0.5, 0.25],
        isLog: true,
      });
    });

    // 맨 위 중심부에 이글거리는 작은 숯 조각들 (7개)
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.5;
      const r = 0.08 + (i % 3) * 0.08;
      chunks.push({
        pos: [Math.cos(a) * r, 0.22 + (i % 2) * 0.045, Math.sin(a) * r],
        scale: [0.10, 0.075, 0.09],
        rot: [i * 1.1, a, i * 0.6],
        isLog: false,
      });
    }

    return chunks;
  }, []);

  // 5. 숯불 위에서 천천히 떠오르는 붉은 불티(Ember Sparks) 입자
  const EMBER_COUNT = 26;
  const { embers, emberPositions, emberSizes, emberAlphas, emberMaterial } = useMemo(() => {
    const list: EmberParticle[] = [];
    const pos = new Float32Array(EMBER_COUNT * 3);
    const sz = new Float32Array(EMBER_COUNT);
    const al = new Float32Array(EMBER_COUNT);

    for (let i = 0; i < EMBER_COUNT; i++) {
      list.push({
        life: i / EMBER_COUNT,
        speed: 0.24 + (i % 5) * 0.055,
        radius: 0.06 + ((i * 13) % 10) * 0.036,
        angle: i * 2.39996,
        swayFreq: 1.6 + (i % 4) * 0.45,
        phase: i * 1.7,
      });
      pos[i * 3 + 1] = 0.25;
      sz[i] = 3.0;
      al[i] = 0.0;
    }

    const mat = new THREE.ShaderMaterial({
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float dist = max(1.0, -mvPosition.z);
          gl_PointSize = clamp(aSize * (18.0 / dist), 1.5, 9.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float core = smoothstep(0.5, 0.05, d);
          vec3 col = mix(vec3(1.0, 0.28, 0.02), vec3(1.0, 0.82, 0.32), core);
          gl_FragColor = vec4(col, core * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    return {
      embers: list,
      emberPositions: pos,
      emberSizes: sz,
      emberAlphas: al,
      emberMaterial: mat,
    };
  }, []);

  // 6. 회향교 동쪽 출구에서 모닥불 쉼터로 이어지는 연결 디딤돌
  const entryStones = useMemo(() => {
    const bridgeEastX = getStreamCenterX(BRIDGE_Z) + BRIDGE_HALF_LENGTH; // ~17.74
    const stones: { x: number; z: number; scale: number; rot: number }[] = [];
    for (let i = 0; i < 4; i++) {
      const t = (i + 0.5) / 4;
      stones.push({
        x: THREE.MathUtils.lerp(bridgeEastX + 0.35, CAMPFIRE_CENTER_X - 3.3, t),
        z: CAMPFIRE_CENTER_Z + Math.sin(i * 1.4) * 0.22,
        scale: 0.62 + (i % 2) * 0.1,
        rot: i * 0.65,
      });
    }
    return stones;
  }, []);

  useFrame((state, delta) => {
    const time = state.clock.getElapsedTime();

    // 숯불 이글거림 셰이더 시간 업데이트
    charcoalMaterial.uniforms.uTime.value = time;
    emberBedMaterial.uniforms.uTime.value = time;

    // 모닥불 주황빛 조명 은은한 맥동
    if (fireLightRef.current) {
      fireLightRef.current.intensity =
        2.35 + Math.sin(time * 3.1) * 0.28 + Math.sin(time * 7.3) * 0.14;
    }

    // 숯 사이에서 아주 낮고 여리게 일렁이는 작은 잔불 애니메이션
    if (lowFlamesRef.current) {
      lowFlamesRef.current.children.forEach((child, idx) => {
        const flicker = 0.72 + Math.sin(time * (4.6 + idx * 1.1) + idx * 1.9) * 0.28;
        const swayX = Math.sin(time * (3.2 + idx * 0.7) + idx) * 0.015;
        child.scale.set(0.85 + flicker * 0.2, flicker, 0.85 + flicker * 0.2);
        child.rotation.z = swayX * 4;
      });
    }

    // 떠오르는 붉은 불티(Embers) 업데이트
    if (emberPointsRef.current) {
      const geo = emberPointsRef.current.geometry;
      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      const szAttr = geo.attributes.aSize as THREE.BufferAttribute;
      const alAttr = geo.attributes.aAlpha as THREE.BufferAttribute;

      const posArr = posAttr.array as Float32Array;
      const szArr = szAttr.array as Float32Array;
      const alArr = alAttr.array as Float32Array;

      for (let i = 0; i < EMBER_COUNT; i++) {
        const e = embers[i];
        e.life += e.speed * delta;
        if (e.life >= 1.0) {
          e.life -= 1.0;
        }
        const l = e.life;
        const drift = Math.sin(time * e.swayFreq + e.phase) * (0.06 + l * 0.18);
        const driftZ = Math.cos(time * (e.swayFreq * 0.85) + e.phase) * (0.06 + l * 0.16);

        posArr[i * 3 + 0] = Math.cos(e.angle) * e.radius * (1.0 - l * 0.25) + drift;
        posArr[i * 3 + 1] = 0.22 + l * 1.35;
        posArr[i * 3 + 2] = Math.sin(e.angle) * e.radius * (1.0 - l * 0.25) + driftZ;

        szArr[i] = (1.0 - l * 0.65) * 3.2;
        const fadeIn = Math.min(1, l / 0.12);
        const fadeOut = 1.0 - Math.max(0, (l - 0.55) / 0.45);
        alArr[i] = fadeIn * fadeOut * 0.92;
      }

      posAttr.needsUpdate = true;
      szAttr.needsUpdate = true;
      alAttr.needsUpdate = true;
    }
  });

  return (
    <group>
      {/* 0. 회향교 동쪽 출구에서 모닥불 쉼터로 이어지는 디딤돌 */}
      {entryStones.map((st, idx) => (
        <mesh
          key={idx}
          position={[st.x, 0.035, st.z]}
          rotation={[0, st.rot, 0]}
          scale={[st.scale, 1, st.scale * 0.82]}
          receiveShadow
          castShadow
        >
          <cylinderGeometry args={[0.38, 0.42, 0.07, 10]} />
          <meshStandardMaterial color="#9ca3af" roughness={0.92} />
        </mesh>
      ))}

      {/* 모닥불 & 6개 의자 원형 쉼터 메인 그룹 */}
      <group position={[CAMPFIRE_CENTER_X, 0, CAMPFIRE_CENTER_Z]}>
        {/* 1. 모닥불 쉼터 원형 다져진 마사토/자갈 바닥 */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} receiveShadow>
          <circleGeometry args={[3.95, 40]} />
          <meshStandardMaterial color="#7b6d5d" roughness={0.95} />
        </mesh>
        {/* 안쪽 화덕 주변 짙은 흙바닥 */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.018, 0]} receiveShadow>
          <circleGeometry args={[1.15, 28]} />
          <meshStandardMaterial color="#3c342e" roughness={0.98} />
        </mesh>

        {/* 2. 중앙 이글거리는 숯불 화덕 (클릭 시 은은한 싱잉볼) */}
        <group
          onClick={(e) => {
            e.stopPropagation();
            sound.playSingingBowl();
          }}
        >
          {/* 화덕 테두리 자연석 12개 */}
          {ringStones.map((stone, idx) => (
            <mesh
              key={idx}
              position={stone.pos}
              scale={stone.scale}
              rotation={stone.rot}
              castShadow
              receiveShadow
            >
              <dodecahedronGeometry args={[1, 0]} />
              <meshStandardMaterial color={stone.color} roughness={0.92} />
            </mesh>
          ))}

          {/* 화덕 바닥 이글거리는 잔숯/재 층 */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
            <circleGeometry args={[0.72, 24]} />
            <primitive object={emberBedMaterial} attach="material" />
          </mesh>

          {/* 수북이 쌓인 이글거리는 참숯 덩어리 & 타들어가는 숯장작 */}
          {charcoalChunks.map((chunk, idx) => (
            <mesh
              key={idx}
              position={chunk.pos}
              scale={chunk.scale}
              rotation={chunk.rot}
              castShadow
            >
              {chunk.isLog ? (
                <cylinderGeometry args={[0.85, 1.0, 1.0, 9]} />
              ) : (
                <dodecahedronGeometry args={[1, 0]} />
              )}
              <primitive object={charcoalMaterial} attach="material" />
            </mesh>
          ))}

          {/* 숯 틈새에서 아주 낮고 여리게 일렁이는 작은 잔불 (활활 타오르는 대신 이글거리는 숯불 분위기 강조) */}
          <group ref={lowFlamesRef}>
            {[
              { pos: [0.0, 0.27, 0.0], r: 0.09, h: 0.20, col: '#ff5a00' },
              { pos: [0.12, 0.23, 0.08], r: 0.065, h: 0.14, col: '#ff7b00' },
              { pos: [-0.11, 0.24, 0.06], r: 0.06, h: 0.15, col: '#ff4500' },
              { pos: [0.03, 0.22, -0.12], r: 0.06, h: 0.13, col: '#ff8c00' },
            ].map((f, idx) => (
              <mesh key={idx} position={f.pos as [number, number, number]}>
                <coneGeometry args={[f.r, f.h, 7]} />
                <meshBasicMaterial
                  color={f.col}
                  transparent
                  opacity={0.42}
                  depthWrite={false}
                  blending={THREE.AdditiveBlending}
                />
              </mesh>
            ))}
          </group>

          {/* 숯불 위에서 천천히 떠오르는 붉은 불티(Ember Sparks) */}
          <points ref={emberPointsRef} material={emberMaterial}>
            <bufferGeometry>
              <bufferAttribute
                attach="attributes-position"
                count={EMBER_COUNT}
                array={emberPositions}
                itemSize={3}
              />
              <bufferAttribute
                attach="attributes-aSize"
                count={EMBER_COUNT}
                array={emberSizes}
                itemSize={1}
              />
              <bufferAttribute
                attach="attributes-aAlpha"
                count={EMBER_COUNT}
                array={emberAlphas}
                itemSize={1}
              />
            </bufferGeometry>
          </points>

          {/* 숯불 주변을 따스하게 감싸는 주황빛 모닥불 조명 */}
          <pointLight
            ref={fireLightRef}
            position={[0, 0.55, 0]}
            color="#ff6b1a"
            intensity={2.35}
            distance={9.5}
            decay={1.8}
          />
        </group>

        {/* 3. 모닥불을 빙 둘러앉는 따뜻한 원목 의자 6개 */}
        {CAMPFIRE_SEATS.map((seat) => {
          const localX = seat.x - CAMPFIRE_CENTER_X;
          const localZ = seat.z - CAMPFIRE_CENTER_Z;
          return (
            <group
              key={seat.id}
              position={[localX, 0, localZ]}
              rotation={[0, seat.facingRot, 0]}
            >
              {/* 의자 좌판 (두툼한 천연 원목) */}
              <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.84, 0.075, 0.50]} />
                <meshStandardMaterial color="#7c4a26" roughness={0.82} />
              </mesh>

              {/* 좌판 위 포근한 방석 (따뜻한 린넨/한지 톤) */}
              <mesh position={[0, 0.475, 0.01]} castShadow receiveShadow>
                <boxGeometry args={[0.66, 0.045, 0.40]} />
                <meshStandardMaterial color="#b45309" roughness={0.9} />
              </mesh>

              {/* 원목 다리 4개 */}
              {[
                [-0.34, 0.21, -0.18],
                [0.34, 0.21, -0.18],
                [-0.34, 0.21, 0.18],
                [0.34, 0.21, 0.18],
              ].map(([lx, ly, lz], lIdx) => (
                <mesh key={lIdx} position={[lx, ly, lz]} castShadow receiveShadow>
                  <cylinderGeometry args={[0.042, 0.048, 0.42, 10]} />
                  <meshStandardMaterial color="#5c3518" roughness={0.88} />
                </mesh>
              ))}

              {/* 하단 다리 연결 보강대 (가로/세로) */}
              <mesh position={[0, 0.14, -0.18]} castShadow>
                <boxGeometry args={[0.68, 0.04, 0.04]} />
                <meshStandardMaterial color="#5c3518" roughness={0.88} />
              </mesh>
              <mesh position={[-0.34, 0.14, 0]} castShadow>
                <boxGeometry args={[0.04, 0.04, 0.36]} />
                <meshStandardMaterial color="#5c3518" roughness={0.88} />
              </mesh>
              <mesh position={[0.34, 0.14, 0]} castShadow>
                <boxGeometry args={[0.04, 0.04, 0.36]} />
                <meshStandardMaterial color="#5c3518" roughness={0.88} />
              </mesh>

              {/* 편안하게 기댈 수 있는 원목 등받이 기둥 2개 (모닥불 반대쪽 -Z 방향) */}
              {[-0.34, 0.34].map((bx, bIdx) => (
                <mesh
                  key={bIdx}
                  position={[bx, 0.67, -0.22]}
                  rotation={[-0.14, 0, 0]}
                  castShadow
                >
                  <cylinderGeometry args={[0.036, 0.04, 0.50, 10]} />
                  <meshStandardMaterial color="#5c3518" roughness={0.86} />
                </mesh>
              ))}

              {/* 원목 등받이 가로 널빤지 (2단) */}
              <mesh position={[0, 0.84, -0.245]} rotation={[-0.14, 0, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.82, 0.12, 0.045]} />
                <meshStandardMaterial color="#7c4a26" roughness={0.82} />
              </mesh>
              <mesh position={[0, 0.67, -0.22]} rotation={[-0.14, 0, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.76, 0.08, 0.04]} />
                <meshStandardMaterial color="#6b3e1e" roughness={0.84} />
              </mesh>
            </group>
          );
        })}
      </group>
    </group>
  );
};
