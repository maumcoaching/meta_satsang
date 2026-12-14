import React, { useMemo, useRef, useState, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BRIDGE_Z, BRIDGE_HALF_LENGTH, getStreamCenterX } from './MountainStream';
import { sound } from '../audio/SoundEffects';
import { subscribeBurnTissue, BurnTissuePayload } from '../player/usePlayerControls';

// 회향교를 건넌 동쪽 마당의 모닥불 중심 좌표
export const CAMPFIRE_CENTER_X = Math.round((getStreamCenterX(BRIDGE_Z) + BRIDGE_HALF_LENGTH + 5.25) * 100) / 100; // 약 23.0
export const CAMPFIRE_CENTER_Z = BRIDGE_Z; // 14.5
export const CAMPFIRE_COLLISION_RADIUS = 1.32; // 더 커진 화덕 돌 테두리 + 안전 반경

export interface CampfireSeat {
  id: number;
  x: number;
  z: number;
  /** 의자가 중앙 모닥불을 바라보는 Y축 회전각 (캐릭터 +Z 정면 기준) */
  facingRot: number;
}

const SEAT_RADIUS = 2.75;

// 모닥불 주변을 빙 둘러싼 큰 나무 둥치 의자 6개 (회향교 방향인 180도 진입 통로가 열리도록 30도 오프셋 배치)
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

interface ActiveTissue extends BurnTissuePayload {
  id: number;
  elapsed: number;
  chimed: boolean;
}

const TISSUE_TOTAL_DURATION = 6.3;

export const CampfireArea: React.FC = () => {
  const fireLightRef = useRef<THREE.PointLight>(null);
  const emberPointsRef = useRef<THREE.Points>(null);
  const lowFlamesRef = useRef<THREE.Group>(null);

  // 모닥불에 태우는 '짜증' 티슈 목록 및 레퍼런스
  const [tissues, setTissues] = useState<ActiveTissue[]>([]);
  const tissuesRef = useRef<ActiveTissue[]>([]);
  const tissueGroupRefs = useRef<Map<number, THREE.Group>>(new Map());
  const tissueFlameRefs = useRef<Map<number, THREE.Mesh>>(new Map());
  const tissueMatRefs = useRef<Map<number, THREE.ShaderMaterial>>(new Map());
  const nextTissueIdRef = useRef(1);

  useEffect(() => {
    const unsub = subscribeBurnTissue((payload) => {
      const item: ActiveTissue = {
        ...payload,
        id: nextTissueIdRef.current++,
        elapsed: 0,
        chimed: false,
      };
      tissuesRef.current = [...tissuesRef.current, item];
      setTissues([...tissuesRef.current]);
    });
    return () => {
      unsub();
    };
  }, []);

  // 0-A. 큰 나무 둥치 윗면(나이테) 고해상도 캔버스 텍스처
  const stumpTopTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const cx = 256;
      const cy = 256;

      // 바깥 짙은 나무껍질 테두리
      ctx.fillStyle = '#3f2a1d';
      ctx.fillRect(0, 0, 512, 512);

      // 따뜻한 나무 속살 베이스 그라데이션
      const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 240);
      grad.addColorStop(0, '#c89b6e');
      grad.addColorStop(0.55, '#d8b084');
      grad.addColorStop(0.86, '#bc8e5e');
      grad.addColorStop(0.95, '#593c28');
      grad.addColorStop(1, '#3b2618');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, 250, 0, Math.PI * 2);
      ctx.fill();

      // 유기적으로 약간 흔들리는 나이테 동심원 18겹
      for (let r = 14; r < 228; r += 11) {
        ctx.beginPath();
        for (let deg = 0; deg <= 360; deg += 5) {
          const rad = (deg * Math.PI) / 180;
          const wobble =
            Math.sin(rad * 3 + r * 0.08) * 3.2 +
            Math.cos(rad * 5 - r * 0.05) * 1.8;
          const rr = r + wobble;
          const x = cx + Math.cos(rad) * rr;
          const y = cy + Math.sin(rad) * rr;
          if (deg === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = r % 22 === 0 ? 'rgba(92, 58, 33, 0.48)' : 'rgba(120, 78, 45, 0.30)';
        ctx.lineWidth = r % 33 === 0 ? 2.4 : 1.4;
        ctx.stroke();
      }

      // 자연스러운 방사형 나무 건조 갈라짐 4줄
      const cracks = [0.4, 2.1, 3.9, 5.2];
      cracks.forEach((ang, idx) => {
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * 10, cy + Math.sin(ang) * 10);
        const len = 115 + idx * 24;
        ctx.lineTo(cx + Math.cos(ang + 0.03) * len, cy + Math.sin(ang + 0.03) * len);
        ctx.strokeStyle = 'rgba(66, 38, 20, 0.45)';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      });
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }, []);

  // 0-A2. 나무 둥치 의자 윗부분에 깔리는 싱그러운 자연 잔디 텍스처 (상호작용 가능 신호)
  const stumpGrassTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(256, 256, 16, 256, 256, 256);
      grad.addColorStop(0, '#629c42');
      grad.addColorStop(0.68, '#4e8436');
      grad.addColorStop(1, '#3d6b29');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);

      const grassColors = [
        'rgba(134, 194, 84, 0.58)',
        'rgba(90, 150, 56, 0.52)',
        'rgba(160, 212, 98, 0.46)',
        'rgba(56, 100, 36, 0.45)',
      ];
      for (let i = 0; i < 3600; i++) {
        const px = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1) * 512;
        const py = Math.abs((Math.sin(i * 78.233) * 43758.5453) % 1) * 512;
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

  // 0-B. 큰 나무 둥치 옆면(거친 나무껍질 결) 캔버스 텍스처
  const stumpBarkTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#4b3324';
      ctx.fillRect(0, 0, 512, 256);

      // 거친 세로 껍질 골 및 결
      for (let i = 0; i < 160; i++) {
        const x = (i * 3.2) % 512;
        const w = 2 + (i % 5) * 1.6;
        const dark = i % 3 === 0;
        ctx.fillStyle = dark ? 'rgba(38, 23, 14, 0.55)' : 'rgba(104, 74, 52, 0.38)';
        ctx.fillRect(x, 0, w, 256);
      }
      // 자연스러운 가로 옹이/균열 음영
      for (let j = 0; j < 45; j++) {
        const x = ((j * 73) % 480);
        const y = ((j * 41) % 240);
        ctx.fillStyle = j % 2 === 0 ? 'rgba(32, 19, 12, 0.45)' : 'rgba(122, 92, 68, 0.25)';
        ctx.fillRect(x, y, 22 + (j % 4) * 8, 3 + (j % 3));
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    return tex;
  }, []);

  // 0-C. '짜증' / '자책' 등 감정 글씨가 선명하게 적힌 부드러운 흰 티슈 텍스처 생성 및 캐시
  const tissueTextureCache = useMemo(() => {
    const buildTex = (label: string) => {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 420;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        // 부드러운 흰색/미색 티슈 바탕
        const bg = ctx.createRadialGradient(256, 210, 20, 256, 210, 320);
        bg.addColorStop(0, '#fffefb');
        bg.addColorStop(0.75, '#f6f2e8');
        bg.addColorStop(1, '#eae3d5');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, 512, 420);

        // 미세한 티슈 엠보싱 / 섬유 주름선
        ctx.strokeStyle = 'rgba(180, 170, 155, 0.18)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 16; i++) {
          ctx.beginPath();
          ctx.moveTo(0, i * 28 + 10);
          ctx.bezierCurveTo(170, i * 28 + 20, 340, i * 28, 512, i * 28 + 12);
          ctx.stroke();
        }

        // 은은한 테두리
        ctx.strokeStyle = 'rgba(168, 162, 158, 0.35)';
        ctx.lineWidth = 6;
        ctx.strokeRect(14, 14, 484, 392);

        // 정중앙에 붓글씨/손글씨 느낌의 또렷한 감정 글씨 ('짜증' / '자책')
        ctx.fillStyle = '#1c1917';
        ctx.font = "700 132px 'Noto Serif KR', 'Malgun Gothic', serif";
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, 256, 218);
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      return tex;
    };

    const map = new Map<string, THREE.CanvasTexture>();
    map.set('짜증', buildTex('짜증'));
    map.set('자책', buildTex('자책'));
    return {
      get: (label: string) => {
        let tex = map.get(label);
        if (!tex) {
          tex = buildTex(label);
          map.set(label, tex);
        }
        return tex;
      },
    };
  }, []);

  // 티슈가 불에 타들어가는 커스텀 버닝 디졸브 셰이더 팩토리
  const createTissueBurnMaterial = (label: string) => {
    return new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: tissueTextureCache.get(label) },
        uTime: { value: 0 },
        uBurn: { value: 0 },
        uOpacity: { value: 1 },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uBurn;
        varying vec2 vUv;

        void main() {
          vUv = uv;
          vec3 pos = position;
          // 부드러운 티슈의 나풀거리는 자연스러운 곡면 주름
          float wave = sin(pos.x * 9.5 + uTime * 3.8) * 0.018 + cos(pos.y * 8.0 - uTime * 3.1) * 0.014;
          // 탈 때 종이가 안쪽으로 살짝 오그라드는 느낌
          float curl = uBurn * (pos.x * pos.x + pos.y * pos.y) * 0.85;
          pos.z += wave + curl;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uBurn;
        uniform float uOpacity;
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
          vec4 texCol = texture2D(uMap, vUv);

          // 가장자리부터 불규칙하게 중앙으로 타들어가는 마스크 생성
          float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)) * 2.0; // 0(가장자리) ~ 1(중앙)
          float n = noise2(vUv * 7.5) * 0.65 + noise2(vUv * 18.0 + vec2(2.3, 5.1)) * 0.35;
          float burnField = edgeDist * 0.62 + n * 0.38;

          float burnThreshold = uBurn * 1.18;
          if (uBurn > 0.001 && burnField < burnThreshold) {
            discard;
          }

          vec3 col = texCol.rgb;
          if (uBurn > 0.001) {
            float diff = burnField - burnThreshold;
            // 시뻘건 주황~황금빛 불꽃 테두리 -> 검게 그을린 탄 자국
            float charBand = 1.0 - smoothstep(0.06, 0.19, diff);
            float fireBand = 1.0 - smoothstep(0.0, 0.085, diff);
            float brightCore = 1.0 - smoothstep(0.0, 0.032, diff);

            vec3 charred = vec3(0.09, 0.07, 0.06);
            vec3 emberRed = vec3(1.0, 0.24, 0.02);
            vec3 flameGold = vec3(1.0, 0.85, 0.25);

            col = mix(col, charred, charBand * 0.92);
            col = mix(col, emberRed, fireBand);
            col = mix(col, flameGold, brightCore);
            col += emberRed * fireBand * 0.85;
          }

          gl_FragColor = vec4(col, texCol.a * uOpacity);
        }
      `,
      transparent: true,
      side: THREE.DoubleSide,
    });
  };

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
          vec3 p = vWorldPos * 7.2;
          float n1 = noise(p);
          float n2 = noise(p * 2.3 + vec3(2.1, 1.3, 4.7));
          float cracks = n1 * 0.65 + n2 * 0.35;

          float breath = 0.5 + 0.5 * sin(uTime * 1.9 + vWorldPos.x * 2.8 + vWorldPos.z * 2.4 + n1 * 4.5);
          float deepPulse = 0.5 + 0.5 * sin(uTime * 0.85 - vWorldPos.z * 2.0);

          float upFace = clamp(vNormal.y, 0.0, 1.0);
          float heatMask = smoothstep(0.25, 0.76, cracks + (1.0 - upFace) * 0.24 + breath * 0.18);

          vec3 charredWood = vec3(0.08, 0.06, 0.06);
          vec3 ashTint = vec3(0.24, 0.21, 0.20);
          vec3 darkRed = vec3(0.58, 0.05, 0.01);
          vec3 glowingRed = vec3(1.0, 0.24, 0.02);
          vec3 hotOrange = vec3(1.0, 0.64, 0.12);

          vec3 baseChar = mix(charredWood, ashTint, smoothstep(0.55, 0.92, upFace * n2 + 0.15));

          float glowIntensity = heatMask * (0.70 + 0.30 * breath) * (0.84 + 0.16 * deepPulse);
          vec3 emberColor = mix(darkRed, glowingRed, smoothstep(0.14, 0.58, glowIntensity));
          emberColor = mix(emberColor, hotOrange, smoothstep(0.60, 0.98, glowIntensity));

          vec3 finalColor = mix(baseChar, emberColor, smoothstep(0.10, 0.72, glowIntensity));
          finalColor += emberColor * pow(glowIntensity, 2.1) * 0.82;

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
          float radial = 1.0 - smoothstep(0.18, 0.96, r);

          float n = noise2(vUv * 15.0) * 0.6 + noise2(vUv * 31.0 + vec2(3.2, 1.7)) * 0.4;
          float pulse = 0.68 + 0.32 * sin(uTime * 1.7 + n * 6.0 + r * 3.0);

          float heat = radial * (0.48 + 0.52 * n) * pulse;
          vec3 ash = vec3(0.11, 0.09, 0.09);
          vec3 red = vec3(0.98, 0.19, 0.02);
          vec3 orange = vec3(1.0, 0.58, 0.09);

          vec3 col = mix(ash, red, smoothstep(0.10, 0.50, heat));
          col = mix(col, orange, smoothstep(0.52, 0.94, heat));

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }, []);

  // 3. 더 커진 화덕 테두리 자연석 14개 배치 데이터 (반경 1.05m)
  const ringStones = useMemo(() => {
    const colors = ['#57534e', '#44403c', '#64748b', '#52525b'];
    return Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * Math.PI * 2;
      const r = 1.05 + ((i * 7) % 3) * 0.035;
      const sx = 0.30 + ((i * 5) % 4) * 0.035;
      const sy = 0.21 + ((i * 3) % 3) * 0.03;
      const sz = 0.26 + ((i * 11) % 4) * 0.03;
      return {
        pos: [Math.cos(a) * r, sy * 0.56, Math.sin(a) * r] as [number, number, number],
        scale: [sx, sy, sz] as [number, number, number],
        rot: [((i % 3) - 1) * 0.12, a + 0.4, ((i % 2) - 0.5) * 0.1] as [number, number, number],
        color: colors[i % colors.length],
      };
    });
  }, []);

  // 4. 화덕 안에 더 풍성하게 쌓인 참숯 덩어리 및 숯통나무 데이터
  const charcoalChunks = useMemo(() => {
    const chunks: {
      pos: [number, number, number];
      scale: [number, number, number];
      rot: [number, number, number];
      isLog: boolean;
    }[] = [];

    // 바닥층 큰 참숯 덩어리들 (20개)
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + (i % 2) * 0.16;
      const r = i < 6 ? 0.16 + i * 0.045 : 0.36 + ((i * 7) % 5) * 0.075;
      chunks.push({
        pos: [Math.cos(a) * r, 0.12 + (i < 6 ? 0.09 : (i % 3) * 0.04), Math.sin(a) * r],
        scale: [
          0.18 + (i % 3) * 0.045,
          0.12 + (i % 2) * 0.038,
          0.16 + ((i + 1) % 3) * 0.04,
        ],
        rot: [i * 0.7, a, i * 0.4],
        isLog: false,
      });
    }

    // 위쪽에 엇갈려 타들어가며 숯이 된 장작 6개
    const logAngles = [0.15, 1.18, 2.22, 3.28, 4.35, 5.4];
    logAngles.forEach((a, idx) => {
      chunks.push({
        pos: [Math.cos(a) * 0.25, 0.23 + (idx % 2) * 0.05, Math.sin(a) * 0.25],
        scale: [0.09, 0.66 + (idx % 2) * 0.1, 0.09],
        rot: [Math.PI / 2 - 0.34 - (idx % 2) * 0.1, a + 0.5, 0.25],
        isLog: true,
      });
    });

    // 맨 위 중심부에 이글거리는 작은 숯 조각들 (10개)
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.4;
      const r = 0.10 + (i % 3) * 0.11;
      chunks.push({
        pos: [Math.cos(a) * r, 0.29 + (i % 2) * 0.055, Math.sin(a) * r],
        scale: [0.13, 0.095, 0.12],
        rot: [i * 1.1, a, i * 0.6],
        isLog: false,
      });
    }

    return chunks;
  }, []);

  // 5. 숯불 위에서 천천히 떠오르는 붉은 불티(Ember Sparks) 입자
  const EMBER_COUNT = 36;
  const { embers, emberPositions, emberSizes, emberAlphas, emberMaterial } = useMemo(() => {
    const list: EmberParticle[] = [];
    const pos = new Float32Array(EMBER_COUNT * 3);
    const sz = new Float32Array(EMBER_COUNT);
    const al = new Float32Array(EMBER_COUNT);

    for (let i = 0; i < EMBER_COUNT; i++) {
      list.push({
        life: i / EMBER_COUNT,
        speed: 0.24 + (i % 5) * 0.055,
        radius: 0.08 + ((i * 13) % 10) * 0.052,
        angle: i * 2.39996,
        swayFreq: 1.6 + (i % 4) * 0.45,
        phase: i * 1.7,
      });
      pos[i * 3 + 1] = 0.30;
      sz[i] = 3.4;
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
          gl_PointSize = clamp(aSize * (20.0 / dist), 1.6, 10.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float core = smoothstep(0.5, 0.05, d);
          vec3 col = mix(vec3(1.0, 0.28, 0.02), vec3(1.0, 0.84, 0.34), core);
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

  // 6. 자연스러운 큰 나무 둥치 의자 6개 각각의 자연 변형 파라미터
  const stumpConfigs = useMemo(() => {
    return CAMPFIRE_SEATS.map((seat, idx) => ({
      seat,
      topR: 0.34 + (idx % 3) * 0.02,
      bottomR: 0.42 + ((idx + 1) % 3) * 0.025,
      height: 0.44 + (idx % 2) * 0.015,
      barkRot: idx * 1.15,
      roots: [0, 1, 2, 3].map((rIdx) => {
        const ra = (rIdx / 4) * Math.PI * 2 + idx * 0.55;
        return {
          x: Math.cos(ra) * 0.37,
          z: Math.sin(ra) * 0.37,
          rotY: -ra,
          scale: 0.85 + ((idx + rIdx) % 3) * 0.14,
        };
      }),
    }));
  }, []);

  useFrame((state, delta) => {
    const time = state.clock.getElapsedTime();

    charcoalMaterial.uniforms.uTime.value = time;
    emberBedMaterial.uniforms.uTime.value = time;

    // '짜증' 티슈가 현재 불에 타고 있는지 확인 (불빛 보너스용)
    let tissueBurnBoost = 0;

    // 1. 가슴에서 나와 '짜증'을 보여준 뒤 모닥불로 들어가 타 사라지는 티슈 애니메이션 업데이트
    if (tissuesRef.current.length > 0) {
      let removedAny = false;
      for (const item of tissuesRef.current) {
        item.elapsed += delta;
        const t = item.elapsed;

        if (t >= TISSUE_TOTAL_DURATION) {
          removedAny = true;
          continue;
        }

        const grp = tissueGroupRefs.current.get(item.id);
        const flameMesh = tissueFlameRefs.current.get(item.id);
        const mat = tissueMatRefs.current.get(item.id);
        if (mat) {
          mat.uniforms.uTime.value = time;
        }

        const fwdX = Math.sin(item.facingRot);
        const fwdZ = Math.cos(item.facingRot);

        // 가슴 출발 좌표 / 눈앞 보여주기 좌표 / 모닥불 중앙 착지 좌표
        const startX = item.originX;
        const startY = item.originY;
        const startZ = item.originZ;

        const showX = item.originX + fwdX * 0.58;
        const showY = item.originY + 0.30;
        const showZ = item.originZ + fwdZ * 0.58;

        const fireX = CAMPFIRE_CENTER_X;
        const fireY = 0.48;
        const fireZ = CAMPFIRE_CENTER_Z;

        // 오른쪽 어깨너머 시네마틱 카메라를 정면으로 마주보아 '짜증'/'자책' 글씨가 또렷이 읽히는 Y축 각도
        const displayRotY = item.facingRot + Math.PI + 0.34;
        // 모닥불 위 하이앵글 클로즈업 카메라 쪽으로 기울어져 글자와 타는 모습이 정면으로 잘 보이는 각도
        const burnRotY = item.facingRot + Math.PI + 0.28;

        if (grp && mat) {
          if (t < 1.1) {
            // [1단계: 0.0~1.1초] 가슴에서 스르르 나오며 펼쳐짐
            const p = THREE.MathUtils.smoothstep(t / 1.1, 0, 1);
            grp.position.set(
              THREE.MathUtils.lerp(startX, showX, p),
              THREE.MathUtils.lerp(startY, showY, p),
              THREE.MathUtils.lerp(startZ, showZ, p)
            );
            grp.rotation.set(THREE.MathUtils.lerp(0.32, -0.14, p), displayRotY, Math.sin(t * 3) * 0.03);
            const sc = THREE.MathUtils.lerp(0.14, 1.12, p);
            grp.scale.set(sc, sc, sc);
            mat.uniforms.uBurn.value = 0;
            mat.uniforms.uOpacity.value = Math.min(1, p * 2.0);
            if (flameMesh) flameMesh.visible = false;
          } else if (t < 2.7) {
            // [2단계: 1.1~2.7초] 눈앞에서 '짜증'/'자책' 글씨가 적힌 티슈를 크고 또렷이 보여줌
            const hoverY = Math.sin((t - 1.1) * 3.0) * 0.022;
            grp.position.set(showX, showY + hoverY, showZ);
            grp.rotation.set(-0.14, displayRotY + Math.sin((t - 1.1) * 1.6) * 0.06, Math.sin(t * 2.5) * 0.025);
            grp.scale.set(1.14, 1.14, 1.14);
            mat.uniforms.uBurn.value = 0;
            mat.uniforms.uOpacity.value = 1;
            if (flameMesh) flameMesh.visible = false;
          } else if (t < 4.3) {
            // [3단계: 2.7~4.3초] 부드러운 포물선을 그리며 모닥불 숯불 한가운데로 날아 들어감
            const p = THREE.MathUtils.smoothstep((t - 2.7) / 1.6, 0, 1);
            const arcY = Math.sin(p * Math.PI) * 0.46;
            const flutterX = Math.sin(p * Math.PI * 3.0) * 0.07 * (1 - p);
            grp.position.set(
              THREE.MathUtils.lerp(showX, fireX, p) + flutterX,
              THREE.MathUtils.lerp(showY, fireY, p) + arcY,
              THREE.MathUtils.lerp(showZ, fireZ, p)
            );
            // 하이앵글 카메라에서 글자와 타는 표면이 정면으로 보이도록 약 52도(-0.92 rad) 기울임
            grp.rotation.set(
              THREE.MathUtils.lerp(-0.14, -0.92, p),
              THREE.MathUtils.lerp(displayRotY, burnRotY, p),
              Math.sin(t * 5.0) * 0.09 * (1 - p * 0.6)
            );
            const sc = THREE.MathUtils.lerp(1.14, 1.05, p);
            grp.scale.set(sc, sc, sc);
            mat.uniforms.uBurn.value = 0;
            mat.uniforms.uOpacity.value = 1;
            if (flameMesh) flameMesh.visible = false;
          } else {
            // [4단계: 4.3~6.3초] 모닥불 숯 위에서 가장자리부터 불붙어 타서 재로 사라짐
            const p = Math.min(1, (t - 4.3) / 2.0);
            grp.position.set(fireX, fireY + p * 0.06, fireZ);
            grp.rotation.set(-0.92, burnRotY, 0);
            const shrink = THREE.MathUtils.lerp(1.05, 0.78, p);
            grp.scale.set(shrink, shrink, shrink);

            mat.uniforms.uBurn.value = p;
            mat.uniforms.uOpacity.value = p > 0.85 ? Math.max(0, 1.0 - (p - 0.85) / 0.15) : 1.0;

            // 종이에 불이 확 붙어 타오르는 순간의 작은 화염
            const flameIntensity = Math.sin(p * Math.PI);
            tissueBurnBoost = Math.max(tissueBurnBoost, flameIntensity * 1.6);

            if (flameMesh) {
              flameMesh.visible = p < 0.92;
              const fFlicker = 0.85 + Math.sin(time * 24 + item.id) * 0.25;
              const fScale = Math.max(0.05, flameIntensity * fFlicker);
              flameMesh.scale.set(fScale * 0.95, fScale * 1.45, fScale * 0.95);
            }

            if (p > 0.72 && !item.chimed) {
              item.chimed = true;
              sound.playSingingBowl();
            }
          }
        }
      }

      if (removedAny) {
        const alive = tissuesRef.current.filter((it) => it.elapsed < TISSUE_TOTAL_DURATION);
        tissuesRef.current = alive;
        setTissues([...alive]);
      }
    }

    // 2. 모닥불 주황빛 조명 은은한 맥동 (+ 종이 탈 때 일시적 밝아짐)
    if (fireLightRef.current) {
      fireLightRef.current.intensity =
        2.95 + Math.sin(time * 3.1) * 0.32 + Math.sin(time * 7.3) * 0.15 + tissueBurnBoost;
    }

    // 3. 숯 사이에서 아주 낮고 여리게 일렁이는 작은 잔불 애니메이션
    if (lowFlamesRef.current) {
      lowFlamesRef.current.children.forEach((child, idx) => {
        const flicker = 0.74 + Math.sin(time * (4.6 + idx * 1.1) + idx * 1.9) * 0.28;
        const swayX = Math.sin(time * (3.2 + idx * 0.7) + idx) * 0.018;
        child.scale.set(0.88 + flicker * 0.22, flicker, 0.88 + flicker * 0.22);
        child.rotation.z = swayX * 4;
      });
    }

    // 4. 떠오르는 붉은 불티(Embers) 업데이트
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
        const drift = Math.sin(time * e.swayFreq + e.phase) * (0.08 + l * 0.22);
        const driftZ = Math.cos(time * (e.swayFreq * 0.85) + e.phase) * (0.08 + l * 0.20);

        posArr[i * 3 + 0] = Math.cos(e.angle) * e.radius * (1.0 - l * 0.22) + drift;
        posArr[i * 3 + 1] = 0.28 + l * 1.65;
        posArr[i * 3 + 2] = Math.sin(e.angle) * e.radius * (1.0 - l * 0.22) + driftZ;

        szArr[i] = (1.0 - l * 0.6) * 3.5;
        const fadeIn = Math.min(1, l / 0.12);
        const fadeOut = 1.0 - Math.max(0, (l - 0.55) / 0.45);
        alArr[i] = fadeIn * fadeOut * 0.94;
      }

      posAttr.needsUpdate = true;
      szAttr.needsUpdate = true;
      alAttr.needsUpdate = true;
    }
  });

  return (
    <group>
      {/* 0. 가슴에서 나와 '짜증'/'자책'을 보여주고 모닥불 안으로 들어가 타 사라지는 3D 티슈 */}
      {tissues.map((item) => {
        let mat = tissueMatRefs.current.get(item.id);
        if (!mat) {
          mat = createTissueBurnMaterial(item.label);
          tissueMatRefs.current.set(item.id, mat);
        }
        return (
          <group
            key={item.id}
            ref={(el) => {
              if (el) tissueGroupRefs.current.set(item.id, el);
              else {
                tissueGroupRefs.current.delete(item.id);
                tissueMatRefs.current.delete(item.id);
              }
            }}
            position={[item.originX, item.originY, item.originZ]}
          >
            {/* '짜증'이 적힌 부드러운 흰 티슈 */}
            <mesh material={mat}>
              <planeGeometry args={[0.48, 0.39, 12, 10]} />
            </mesh>

            {/* 모닥불에 닿아 탈 때 종이 위에서 일렁이는 주황빛 불꽃 */}
            <mesh
              ref={(el) => {
                if (el) tissueFlameRefs.current.set(item.id, el);
                else tissueFlameRefs.current.delete(item.id);
              }}
              position={[0, 0.06, 0.08]}
              rotation={[Math.PI / 2, 0, 0]}
              visible={false}
            >
              <coneGeometry args={[0.18, 0.36, 9]} />
              <meshBasicMaterial
                color="#ff6b00"
                transparent
                opacity={0.78}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
          </group>
        );
      })}

      {/* 모닥불 & 큰 나무 둥치 의자 6개 원형 쉼터 메인 그룹 */}
      <group position={[CAMPFIRE_CENTER_X, 0, CAMPFIRE_CENTER_Z]}>
        {/* 1. 모닥불 쉼터 원형 다져진 마사토/자갈 바닥 */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} receiveShadow>
          <circleGeometry args={[4.55, 44]} />
          <meshStandardMaterial color="#7b6d5d" roughness={0.95} />
        </mesh>
        {/* 안쪽 화덕 주변 짙은 흙바닥 */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.018, 0]} receiveShadow>
          <circleGeometry args={[1.52, 32]} />
          <meshStandardMaterial color="#3c342e" roughness={0.98} />
        </mesh>

        {/* 2. 중앙 더 커진 이글거리는 숯불 화덕 */}
        <group
          onClick={(e) => {
            e.stopPropagation();
            sound.playSingingBowl();
          }}
        >
          {/* 화덕 테두리 자연석 14개 */}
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
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.075, 0]}>
            <circleGeometry args={[0.98, 28]} />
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

          {/* 숯 틈새에서 아주 낮고 여리게 일렁이는 작은 잔불 */}
          <group ref={lowFlamesRef}>
            {[
              { pos: [0.0, 0.36, 0.0], r: 0.12, h: 0.27, col: '#ff5a00' },
              { pos: [0.18, 0.30, 0.12], r: 0.085, h: 0.19, col: '#ff7b00' },
              { pos: [-0.16, 0.31, 0.09], r: 0.08, h: 0.20, col: '#ff4500' },
              { pos: [0.05, 0.29, -0.18], r: 0.085, h: 0.18, col: '#ff8c00' },
              { pos: [-0.12, 0.28, -0.14], r: 0.07, h: 0.16, col: '#ff6a00' },
            ].map((f, idx) => (
              <mesh key={idx} position={f.pos as [number, number, number]}>
                <coneGeometry args={[f.r, f.h, 7]} />
                <meshBasicMaterial
                  color={f.col}
                  transparent
                  opacity={0.44}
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
            position={[0, 0.72, 0]}
            color="#ff6b1a"
            intensity={2.95}
            distance={12.0}
            decay={1.7}
          />
        </group>

        {/* 3. 모닥불을 빙 둘러앉는 자연스러운 큰 나무 둥치 의자 6개 */}
        {stumpConfigs.map((cfg) => {
          const localX = cfg.seat.x - CAMPFIRE_CENTER_X;
          const localZ = cfg.seat.z - CAMPFIRE_CENTER_Z;
          return (
            <group
              key={cfg.seat.id}
              position={[localX, 0, localZ]}
              rotation={[0, cfg.barkRot, 0]}
            >
              {/* 큰 나무 둥치 몸통 (거친 나무껍질 결) */}
              <mesh position={[0, cfg.height / 2, 0]} castShadow receiveShadow>
                <cylinderGeometry args={[cfg.topR, cfg.bottomR, cfg.height, 14]} />
                <meshStandardMaterial map={stumpBarkTexture} roughness={0.94} />
              </mesh>

              {/* 둥치 윗면 잘린 단면 테두리 (가장자리 나무결) */}
              <mesh
                position={[0, cfg.height + 0.002, 0]}
                rotation={[-Math.PI / 2, 0, cfg.barkRot * 0.7]}
                receiveShadow
              >
                <circleGeometry args={[cfg.topR - 0.006, 22]} />
                <meshStandardMaterial map={stumpTopTexture} roughness={0.86} />
              </mesh>

              {/* 둥치 윗부분에 도톰하게 깔린 싱그러운 잔디 쿠션 (앉기·감정 태우기 상호작용 구역 표시) */}
              <mesh position={[0, cfg.height + 0.015, 0]} castShadow receiveShadow>
                <cylinderGeometry args={[cfg.topR - 0.024, cfg.topR - 0.012, 0.026, 24]} />
                <meshStandardMaterial map={stumpGrassTexture} roughness={0.92} />
              </mesh>

              {/* 둥치 밑둥에서 땅으로 자연스럽게 뻗어 내리는 나무 뿌리 돌기 4개 */}
              {cfg.roots.map((rt, rIdx) => (
                <mesh
                  key={rIdx}
                  position={[rt.x, 0.09, rt.z]}
                  rotation={[0, rt.rotY, -0.45]}
                  scale={[rt.scale, rt.scale * 0.9, rt.scale * 0.85]}
                  castShadow
                  receiveShadow
                >
                  <cylinderGeometry args={[0.06, 0.13, 0.24, 7]} />
                  <meshStandardMaterial map={stumpBarkTexture} roughness={0.95} />
                </mesh>
              ))}
            </group>
          );
        })}
      </group>
    </group>
  );
};
