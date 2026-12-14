import React, { useRef, useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { sound } from '../audio/SoundEffects';
import { sharedControls } from '../player/usePlayerControls';
import { IncenseSmoke } from './IncenseSmoke';

const INCENSE_BURN_DURATION = 180; // 3분 (180초)
const LIGHTING_ANIM_DURATION = 2.8; // 촛불에 불 붙여 향로에 꽂는 애니메이션 시간 (2.8초)

export const TempleDeck: React.FC = () => {
  const bellRef = useRef<THREE.Group>(null);
  const lanternLightRef = useRef<THREE.PointLight>(null);

  // 헌향(향 피우기) 상태 및 애니메이션 레퍼런스
  const [isNearAltar, setIsNearAltar] = useState(false);
  const [incenseStage, setIncenseStage] = useState<'idle' | 'lighting' | 'burning'>('idle');

  const nearAltarRef = useRef(false);
  const incenseStageRef = useRef<'idle' | 'lighting' | 'burning'>('idle');
  const incenseElapsedRef = useRef(0);

  const activeStickGroupRef = useRef<THREE.Group>(null);
  const stickMeshRef = useRef<THREE.Mesh>(null);
  const stickFlameRef = useRef<THREE.Group>(null);
  const smokeWrapperRef = useRef<THREE.Group>(null);

  // 헌향 버튼 클릭 핸들러
  const handleOfferIncense = (e?: { stopPropagation?: () => void }) => {
    if (e?.stopPropagation) e.stopPropagation();
    sound.playSingingBowl();

    // 캐릭터가 불단을 향해 정성스럽게 합장 인사하도록 유도 (2.6초간)
    sharedControls.bow = true;
    sharedControls.meditate = false;
    window.setTimeout(() => {
      sharedControls.bow = false;
    }, 2600);

    incenseElapsedRef.current = 0;
    incenseStageRef.current = 'lighting';
    setIncenseStage('lighting');
  };

  useFrame((state, delta) => {
    const time = state.clock.getElapsedTime();

    // 1. 처마 끝 풍경(종)의 미세한 자연 흔들림
    if (bellRef.current) {
      bellRef.current.rotation.z = Math.sin(time * 1.5) * 0.04;
      bellRef.current.rotation.x = Math.cos(time * 1.2) * 0.03;
    }

    // 2. 석등 불빛 깜빡임
    if (lanternLightRef.current) {
      lanternLightRef.current.intensity = 1.4 + Math.sin(time * 6) * 0.15 + Math.cos(time * 13) * 0.1;
    }

    // 3. 불단(향로: x=0, z=-5.4) 근처 접근 감지 (반경 3.8m 이내일 때 '헌향' 버튼 표시)
    const distToAltar = Math.hypot(sharedControls.playerX - 0, sharedControls.playerZ - (-4.8));
    const isNear = distToAltar <= 3.8;
    if (isNear !== nearAltarRef.current) {
      nearAltarRef.current = isNear;
      setIsNearAltar(isNear);
    }

    // 4. 헌향 애니메이션 (불 붙이기 -> 향로에 꽂기 -> 3분간 타오르기)
    if (incenseStageRef.current === 'lighting') {
      incenseElapsedRef.current += delta;
      const t = incenseElapsedRef.current;

      if (activeStickGroupRef.current && stickMeshRef.current && stickFlameRef.current) {
        stickMeshRef.current.scale.set(1, 1, 1);
        stickMeshRef.current.position.set(0, 0.11, 0);

        if (t < 0.85) {
          // [단계 A] 0.0~0.85초: 좌측 향통(-0.42, 1.08, 0.25)에서 우측 촛불(0.95, 1.28, 0.2)로 향을 가져감
          const p = THREE.MathUtils.smoothstep(t / 0.85, 0, 1);
          activeStickGroupRef.current.position.set(
            THREE.MathUtils.lerp(-0.42, 0.95, p),
            THREE.MathUtils.lerp(1.08, 1.28, p),
            THREE.MathUtils.lerp(0.25, 0.20, p)
          );
          // 향 끝이 우측 촛불(x=1.1, y=1.41, z=0.18)에 닿도록 비스듬히 기울임
          activeStickGroupRef.current.rotation.set(0, 0, THREE.MathUtils.lerp(0, -0.78, p));
          stickFlameRef.current.visible = false;
        } else if (t < 1.75) {
          // [단계 B] 0.85~1.75초: 촛불에서 향 끝에 불꽃이 타오르며 점화됨
          activeStickGroupRef.current.position.set(0.95, 1.28, 0.20);
          activeStickGroupRef.current.rotation.set(0, 0, -0.78);
          stickFlameRef.current.visible = true;
          const flicker = 0.9 + Math.sin(time * 28) * 0.25;
          stickFlameRef.current.scale.set(flicker, flicker * 1.2, flicker);
        } else if (t < 2.35) {
          // [단계 C] 1.75~2.35초: 불 붙은 향을 들어 올려 향로 정중앙 위(0, 1.24, 0.2)로 옮기며 수직으로 세움
          const p = THREE.MathUtils.smoothstep((t - 1.75) / 0.6, 0, 1);
          activeStickGroupRef.current.position.set(
            THREE.MathUtils.lerp(0.95, 0, p),
            THREE.MathUtils.lerp(1.28, 1.24, p) + Math.sin(p * Math.PI) * 0.08,
            THREE.MathUtils.lerp(0.20, 0.20, p)
          );
          activeStickGroupRef.current.rotation.set(0, 0, THREE.MathUtils.lerp(-0.78, 0, p));
          stickFlameRef.current.visible = true;
          const fadeFlame = 1.0 - p * 0.4;
          stickFlameRef.current.scale.set(fadeFlame, fadeFlame, fadeFlame);
        } else if (t < LIGHTING_ANIM_DURATION) {
          // [단계 D] 2.35~2.8초: 향로 재(향재) 속으로 정성스럽게 수직으로 꽂음
          const p = THREE.MathUtils.smoothstep((t - 2.35) / (LIGHTING_ANIM_DURATION - 2.35), 0, 1);
          activeStickGroupRef.current.position.set(0, THREE.MathUtils.lerp(1.24, 1.02, p), 0.20);
          activeStickGroupRef.current.rotation.set(0, 0, 0);
          stickFlameRef.current.visible = p < 0.7;
        } else {
          // 꽂기 완료 -> 3분(180초) 연소 단계로 전환
          activeStickGroupRef.current.position.set(0, 1.02, 0.20);
          activeStickGroupRef.current.rotation.set(0, 0, 0);
          stickFlameRef.current.visible = false;
          incenseElapsedRef.current = 0;
          incenseStageRef.current = 'burning';
          setIncenseStage('burning');
        }
      }
    } else if (incenseStageRef.current === 'burning') {
      incenseElapsedRef.current += delta;
      const burnTime = incenseElapsedRef.current;

      if (burnTime >= INCENSE_BURN_DURATION) {
        // 3분(180초) 경과 시 향이 다 타고 종료됨
        incenseStageRef.current = 'idle';
        setIncenseStage('idle');
      } else {
        // 3분 동안 향이 서서히 짧아지며 불씨와 연기도 함께 내려감
        const burnProgress = burnTime / INCENSE_BURN_DURATION; // 0.0 ~ 1.0
        const remainRatio = 1.0 - burnProgress * 0.82; // 1.0 -> 0.18

        if (stickMeshRef.current) {
          stickMeshRef.current.scale.set(1, remainRatio, 1);
          stickMeshRef.current.position.set(0, 0.11 * remainRatio, 0);
        }
        if (smokeWrapperRef.current) {
          // IncenseSmoke 기본 불씨 높이(y=0.22)를 현재 줄어든 향 끝 위치(0.22 * remainRatio)에 맞춤
          smokeWrapperRef.current.position.set(0, -0.22 * (1.0 - remainRatio), 0);
        }
      }
    }
  });

  // =========================================================================
  // 30장 좌복 (6열 x 5행) 좌표 생성
  // 중앙 통로(어도: 폭 3m)를 기준으로 좌우 3열씩, 절(배례)하기에 넉넉한 1.8m 행간 간격
  // =========================================================================
  const cushions = useMemo(() => {
    const list: { x: number; z: number; id: number }[] = [];
    const colX = [-4.6, -3.1, -1.6, 1.6, 3.1, 4.6]; // 6열
    const rowZ = [3.8, 2.0, 0.2, -1.6, -3.4];        // 5행 (절하기 넉넉한 1.8m 간격)

    let count = 0;
    for (let r = 0; r < rowZ.length; r++) {
      for (let c = 0; c < colX.length; c++) {
        list.push({
          x: colX[c],
          z: rowZ[r],
          id: count++,
        });
      }
    }
    return list;
  }, []);

  // 법당 내부 정면 좌우에 거는 한국 전통 연꽃등 지오메트리 및 좌우 현수선 줄·배치 데이터
  const { hallLotusBodyGeo, hallLotusPetalGeo, hallLanternRopes, hallLanterns } = useMemo(() => {
    const bodyPts: THREE.Vector2[] = [
      new THREE.Vector2(0.048, -0.11),
      new THREE.Vector2(0.098, -0.092),
      new THREE.Vector2(0.132, -0.048),
      new THREE.Vector2(0.138, 0.0),
      new THREE.Vector2(0.126, 0.052),
      new THREE.Vector2(0.09, 0.092),
      new THREE.Vector2(0.052, 0.11),
    ];
    const bGeo = new THREE.LatheGeometry(bodyPts, 10);
    bGeo.computeVertexNormals();

    const petalPts: THREE.Vector2[] = [
      new THREE.Vector2(0.084, -0.075),
      new THREE.Vector2(0.138, -0.035),
      new THREE.Vector2(0.148, 0.012),
      new THREE.Vector2(0.134, 0.04),
    ];
    const pGeo = new THREE.LatheGeometry(petalPts, 8);
    pGeo.computeVertexNormals();

    const colors = ['#f472b6', '#facc15', '#fb923c', '#4ade80', '#fffbeb', '#60a5fa'];
    const lineZ = -4.55;
    const endY = 3.74;
    const sag = 0.22;

    const spans: [number, number][] = [
      [-6.35, -1.75], // 법당 정면 좌측 연등 줄
      [1.75, 6.35],   // 법당 정면 우측 연등 줄
    ];

    const ropes: THREE.TubeGeometry[] = [];
    const items: { x: number; y: number; z: number; color: string; id: number }[] = [];
    let idx = 0;

    spans.forEach(([x1, x2]) => {
      const start = new THREE.Vector3(x1, endY, lineZ);
      const end = new THREE.Vector3(x2, endY, lineZ);

      const curvePts: THREE.Vector3[] = [];
      for (let s = 0; s <= 18; s++) {
        const t = s / 18;
        const pt = new THREE.Vector3().lerpVectors(start, end, t);
        pt.y -= 4 * sag * t * (1 - t);
        curvePts.push(pt);
      }
      ropes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePts), 20, 0.011, 6, false));

      // 각 측면에 9개씩 균일한 간격(~0.52m)으로 배치
      const count = 9;
      for (let k = 0; k < count; k++) {
        const t = 0.06 + (k / (count - 1)) * 0.88;
        const pt = new THREE.Vector3().lerpVectors(start, end, t);
        pt.y -= 4 * sag * t * (1 - t);
        items.push({
          x: pt.x,
          y: pt.y,
          z: pt.z,
          color: colors[idx % colors.length],
          id: idx++,
        });
      }
    });

    return {
      hallLotusBodyGeo: bGeo,
      hallLotusPetalGeo: pGeo,
      hallLanternRopes: ropes,
      hallLanterns: items,
    };
  }, []);

  // 전통 목재 및 석조 재질 캐싱
  const woodPillarMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#6a381f', roughness: 0.8 }),
    []
  );
  const wallWoodMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#4a2511', roughness: 0.85 }),
    []
  );
  const hanjiMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#fefce8', roughness: 0.5, transparent: true, opacity: 0.92 }),
    []
  );
  const stoneBaseMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#857c74', roughness: 0.95 }),
    []
  );
  const roofTileMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#27303f', roughness: 0.65 }),
    []
  );
  // 법당 우측면 기둥 사이 2칸 크기로 걸리는 마하반야바라밀다심경(반야심경) 고화질 텍스처
  const heartSutraTexture = useMemo(() => {
    const loader = new THREE.TextureLoader();
    const tex = loader.load('/textures/heart_sutra.jpg');
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 16;
    return tex;
  }, []);

  // 법당 좌측면 기둥 사이 2칸 크기로 걸리는 '마음의 길' 고화질 텍스처
  const pathOfMindTexture = useMemo(() => {
    const loader = new THREE.TextureLoader();
    const tex = loader.load('/textures/path_of_mind.jpg');
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 16;
    return tex;
  }, []);

  // 법당 가운데(북쪽 불단 뒤) 벽에 걸리는 불단/보리수 배경 고화질 텍스처
  const altarWallTexture = useMemo(() => {
    const loader = new THREE.TextureLoader();
    const tex = loader.load('/textures/temple_altar_wall.jpg');
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 16;
    return tex;
  }, []);

  // 법당 좌측 입구 앞에 세워지는 '사단법인 삿상명상 since 2001' 입간판 고화질 텍스처
  const satsangSignTexture = useMemo(() => {
    const loader = new THREE.TextureLoader();
    const tex = loader.load('/textures/satsang_sign.jpg');
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 16;
    return tex;
  }, []);

  // 법당 중앙 단상(불단) 우측 옆 벽면에 부착하는 '100일간 사음중죄 금일참회 정진' 흰 바탕 안내문 고해상도 캔버스 텍스처
  const repentanceNoticeTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1600;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // 1. 깔끔한 흰색 바탕
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // 2. 단정한 안쪽 이중 테두리 선
      ctx.strokeStyle = '#d6d3d1';
      ctx.lineWidth = 6;
      ctx.strokeRect(44, 44, canvas.width - 88, canvas.height - 88);
      ctx.strokeStyle = '#a8a29e';
      ctx.lineWidth = 2;
      ctx.strokeRect(58, 58, canvas.width - 116, canvas.height - 116);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // 3. 상단 메인 정진 안내 제목
      ctx.fillStyle = '#1c1917';
      ctx.font = "700 86px 'Noto Serif KR', 'Nanum Myeongjo', 'Batang', serif";
      ctx.fillText('100일간 사음중죄', canvas.width / 2, 235);
      ctx.fillText('금일참회 정진중입니다.', canvas.width / 2, 358);

      // 중앙 구분 장식선
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(canvas.width / 2 - 220, 472);
      ctx.lineTo(canvas.width / 2 + 220, 472);
      ctx.stroke();

      // 4. 하단 참회 발원 본문
      ctx.fillStyle = '#292524';
      ctx.font = "600 62px 'Noto Serif KR', 'Nanum Myeongjo', 'Batang', serif";
      ctx.fillText('부끄럽고 허락되지 않는 음행이', canvas.width / 2, 595);
      ctx.fillText('우리 삶을 위태롭게 합니다.', canvas.width / 2, 695);
      ctx.fillText('그 마음에서 벗어나길 발원합니다.', canvas.width / 2, 805);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 16;
    tex.needsUpdate = true;
    return tex;
  }, []);

  // 법당 정면 상단 전통 목조 현판 '세존전' 고해상도 캔버스 텍스처
  const sejonjeonPlaqueTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 420;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // 1. 깊고 중후한 전통 흑칠/흑갈색 목판 바탕
      const bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
      bg.addColorStop(0, '#231912');
      bg.addColorStop(0.5, '#19110c');
      bg.addColorStop(1, '#261b13');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // 은은한 가로 나뭇결
      for (let i = 0; i < 60; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 230, 190, 0.025)' : 'rgba(0, 0, 0, 0.12)';
        ctx.fillRect(0, (i * 7) % canvas.height, canvas.width, 3);
      }

      // 2. 전통 금박 이중 테두리
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 10;
      ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);

      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3;
      ctx.strokeRect(36, 36, canvas.width - 72, canvas.height - 72);

      // 네 귀퉁이 전통 사찰 모서리 장식
      const corners: [number, number][] = [
        [52, 52],
        [canvas.width - 52, 52],
        [52, canvas.height - 52],
        [canvas.width - 52, canvas.height - 52],
      ];
      ctx.fillStyle = '#eab308';
      corners.forEach(([cx, cy]) => {
        ctx.beginPath();
        ctx.arc(cx, cy, 8, 0, Math.PI * 2);
        ctx.fill();
      });

      // 3. 웅장한 금박 서예체 '세 존 전'
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = "700 205px 'Noto Serif KR', 'Gungsuh', 'Nanum Myeongjo', 'Batang', serif";

      // 입체 음각 그림자
      ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
      ctx.fillText('세   존   전', canvas.width / 2 + 5, canvas.height / 2 + 11);

      // 찬란한 금박 그라데이션 글씨
      const goldGrad = ctx.createLinearGradient(0, 100, 0, 320);
      goldGrad.addColorStop(0, '#fef9c3');
      goldGrad.addColorStop(0.42, '#facc15');
      goldGrad.addColorStop(0.75, '#d97706');
      goldGrad.addColorStop(1, '#fef08a');
      ctx.fillStyle = goldGrad;
      ctx.fillText('세   존   전', canvas.width / 2, canvas.height / 2 + 5);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 16;
    tex.needsUpdate = true;
    return tex;
  }, []);

  return (
    <group position={[0, 0, 0]}>
      {/* ===================================================================
          1. 대형 화강암 기단 (석조 바닥 받침대: 폭 14.4m x 깊이 14.0m)
         =================================================================== */}
      <mesh position={[0, 0.22, -0.3]} receiveShadow castShadow material={stoneBaseMaterial}>
        <boxGeometry args={[14.4, 0.44, 14.0]} />
      </mesh>

      {/* 앞마당에서 법당으로 오르는 2단 돌계단 (전면 입구) */}
      <mesh position={[0, 0.15, 6.9]} receiveShadow castShadow material={stoneBaseMaterial}>
        <boxGeometry args={[4.8, 0.3, 1.4]} />
      </mesh>

      {/* ===================================================================
          2. 대청마루 (원목 마루 바닥: 폭 13.6m x 깊이 13.2m, 높이 0.45m)
         =================================================================== */}
      <mesh position={[0, 0.45, -0.3]} receiveShadow>
        <boxGeometry args={[13.6, 0.06, 13.2]} />
        <meshStandardMaterial color="#54311c" roughness={0.7} />
      </mesh>

      {/* 마루 널판 줄눈 라인들 */}
      {[-5, -3.5, -2, -0.5, 1, 2.5, 4].map((z) => (
        <mesh key={z} position={[0, 0.485, z]} receiveShadow>
          <boxGeometry args={[13.5, 0.005, 0.02]} />
          <meshBasicMaterial color="#351d10" />
        </mesh>
      ))}

      {/* ===================================================================
          3. 기둥들 (한옥 전통 배흘림 둥근 기둥 12개)
         =================================================================== */}
      {[
        // 좌측 벽 라인
        [-6.5, -6.5], [-6.5, -2.2], [-6.5, 2.2], [-6.5, 6.2],
        // 우측 벽 라인
        [6.5, -6.5], [6.5, -2.2], [6.5, 2.2], [6.5, 6.2],
        // 전면 및 후면 중앙 기둥
        [-2.2, -6.5], [2.2, -6.5], [-2.2, 6.2], [2.2, 6.2],
      ].map(([x, z], idx) => (
        <group key={idx} position={[x, 0.45, z]}>
          {/* 주초 (기둥 받침돌) */}
          <mesh position={[0, 0.08, 0]} castShadow material={stoneBaseMaterial}>
            <cylinderGeometry args={[0.32, 0.38, 0.16, 16]} />
          </mesh>
          {/* 원목 기둥 */}
          <mesh position={[0, 1.8, 0]} castShadow material={woodPillarMaterial}>
            <cylinderGeometry args={[0.22, 0.25, 3.4, 16]} />
          </mesh>
          {/* 단청 공포 장식 */}
          <mesh position={[0, 3.55, 0]} castShadow>
            <boxGeometry args={[0.65, 0.22, 0.65]} />
            <meshStandardMaterial color="#0f766e" roughness={0.6} />
          </mesh>
        </group>
      ))}

      {/* ===================================================================
          4. 뒷쪽 벽 (North Wall: z = -6.65, 닫힌 전통 목재 및 창호 벽체 + 중앙 불단 배경 사진)
         =================================================================== */}
      <group position={[0, 0.45, -6.6]}>
        {/* 하단 목재 머름벽 */}
        <mesh position={[0, 0.6, 0]} receiveShadow material={wallWoodMaterial}>
          <boxGeometry args={[13.2, 1.2, 0.15]} />
        </mesh>
        {/* 상단 벽체 (창호살 격자벽) */}
        <mesh position={[0, 2.3, 0]} receiveShadow material={hanjiMaterial}>
          <boxGeometry args={[13.2, 2.2, 0.08]} />
        </mesh>
        {/* 격자 목재 프레임 */}
        {[-4.4, -2.2, 0, 2.2, 4.4].map((x) => (
          <mesh key={x} position={[x, 2.3, 0.05]} material={wallWoodMaterial}>
            <boxGeometry args={[0.1, 2.2, 0.05]} />
          </mesh>
        ))}

        {/* 법당 정면 가운데 벽(불단 뒤 중앙 벽면) 대형 불단 사진 액자 */}
        <group
          position={[0, 2.18, 0.12]}
          onClick={(e) => {
            e.stopPropagation();
            sound.playSingingBowl();
          }}
        >
          {/* 원목 액자 틀 (가로 4.46m x 세로 2.54m — 중앙 기둥과 불단 폭에 맞춘 크기) */}
          <mesh castShadow>
            <boxGeometry args={[4.46, 2.54, 0.08]} />
            <meshStandardMaterial color="#8c5830" roughness={0.65} />
          </mesh>
          {/* 법당 중앙 불단/보리수 사진 면 (조명 왜곡 없이 원본 사진 그대로 선명하게 표시) */}
          <mesh position={[0, 0, 0.045]}>
            <planeGeometry args={[4.30, 2.38]} />
            <meshBasicMaterial map={altarWallTexture} />
          </mesh>
        </group>

        {/* 법당 중앙 단상(불단) 우측 옆 벽면: 반야심경 액자 크기의 '100일간 탐애중죄 금일참회 정진' 흰 바탕 안내문 */}
        <group
          position={[4.35, 2.25, 0.12]}
          onClick={(e) => {
            e.stopPropagation();
            sound.playSingingBowl();
          }}
        >
          {/* 원목 액자 틀 (반야심경과 동일한 높이 2.48m 및 기둥 사이 2칸 폭 3.86m) */}
          <mesh castShadow>
            <boxGeometry args={[3.86, 2.48, 0.08]} />
            <meshStandardMaterial color="#8c5830" roughness={0.65} />
          </mesh>
          {/* 흰 바탕 정진 안내문 면 */}
          <mesh position={[0, 0, 0.045]}>
            <planeGeometry args={[3.70, 2.32]} />
            <meshBasicMaterial map={repentanceNoticeTexture} />
          </mesh>
        </group>
      </group>

      {/* ===================================================================
          5. 좌측 및 우측 벽면 (Side Walls: x = -6.6 및 x = +6.6, 닫힌 벽체)
         =================================================================== */}
      {/* 좌측 벽 (x = -6.6) & 기둥 사이 2칸을 차지하는 대형 '마음의 길' 액자 */}
      <group position={[-6.6, 0.45, -0.2]}>
        <mesh position={[0, 0.6, 0]} receiveShadow material={wallWoodMaterial}>
          <boxGeometry args={[0.15, 1.2, 12.8]} />
        </mesh>
        <mesh position={[0, 2.3, 0]} receiveShadow material={hanjiMaterial}>
          <boxGeometry args={[0.08, 2.2, 12.8]} />
        </mesh>
        {[-4.2, -2.1, 0, 2.1, 4.2].map((z) => (
          <mesh key={z} position={[0.05, 2.3, z]} material={wallWoodMaterial}>
            <boxGeometry args={[0.05, 2.2, 0.1]} />
          </mesh>
        ))}

        {/* 좌측 벽 중앙 기둥(z=-2.2 ~ +2.2) 사이 2칸 전체를 채우는 대형 '마음의 길' 목조 액자 */}
        <group
          position={[0.12, 2.25, 0.2]}
          rotation={[0, Math.PI / 2, 0]}
          onClick={(e) => {
            e.stopPropagation();
            sound.playSingingBowl();
          }}
        >
          {/* 원목 액자 틀 (가로 4.0m x 세로 2.46m — 우측 반야심경 액자와 동일한 크기) */}
          <mesh castShadow>
            <boxGeometry args={[4.02, 2.48, 0.08]} />
            <meshStandardMaterial color="#8c5830" roughness={0.65} />
          </mesh>
          {/* '마음의 길' 본문 면 (조명 왜곡 없이 원본 사진 그대로 선명하게 표시) */}
          <mesh position={[0, 0, 0.045]}>
            <planeGeometry args={[3.86, 2.32]} />
            <meshBasicMaterial map={pathOfMindTexture} />
          </mesh>
        </group>
      </group>

      {/* 우측 벽 (x = +6.6) & 기둥 사이 2칸을 차지하는 대형 마하반야바라밀다심경 액자 */}
      <group position={[6.6, 0.45, -0.2]}>
        <mesh position={[0, 0.6, 0]} receiveShadow material={wallWoodMaterial}>
          <boxGeometry args={[0.15, 1.2, 12.8]} />
        </mesh>
        <mesh position={[0, 2.3, 0]} receiveShadow material={hanjiMaterial}>
          <boxGeometry args={[0.08, 2.2, 12.8]} />
        </mesh>
        {[-4.2, -2.1, 0, 2.1, 4.2].map((z) => (
          <mesh key={z} position={[-0.05, 2.3, z]} material={wallWoodMaterial}>
            <boxGeometry args={[0.05, 2.2, 0.1]} />
          </mesh>
        ))}

        {/* 우측 벽 중앙 기둥(z=-2.2 ~ +2.2) 사이 2칸 전체를 채우는 대형 반야심경 목조 액자 */}
        <group
          position={[-0.12, 2.25, 0.2]}
          rotation={[0, -Math.PI / 2, 0]}
          onClick={(e) => {
            e.stopPropagation();
            sound.playSingingBowl();
          }}
        >
          {/* 원목 액자 틀 (가로 4.0m x 세로 2.46m — 기둥과 기둥 사이 두 칸 크기) */}
          <mesh castShadow>
            <boxGeometry args={[4.02, 2.48, 0.08]} />
            <meshStandardMaterial color="#8c5830" roughness={0.65} />
          </mesh>
          {/* 마하반야바라밀다심경 본문 화선지 면 (조명 왜곡 없이 원본 사진 그대로 선명하게 표시) */}
          <mesh position={[0, 0, 0.045]}>
            <planeGeometry args={[3.86, 2.32]} />
            <meshBasicMaterial map={heartSutraTexture} />
          </mesh>
        </group>
      </group>

      {/* ===================================================================
          6. 앞쪽 벽 및 문 (Front / South Facade: z = 6.2)
             - 좌우 양쪽은 닫힌 창호벽
             - 중앙 2칸(폭 3.6m)은 방문객을 맞이하도록 활짝 열린 전통 분합문
         =================================================================== */}
      <group position={[0, 0.45, 6.2]}>
        {/* 문지방 (하단 목재 턱) */}
        <mesh position={[0, 0.06, 0]} material={wallWoodMaterial}>
          <boxGeometry args={[13.2, 0.12, 0.22]} />
        </mesh>
        {/* 문 상단 인방 및 서까래 보 */}
        <mesh position={[0, 3.4, 0]} material={wallWoodMaterial}>
          <boxGeometry args={[13.2, 0.22, 0.25]} />
        </mesh>

        {/* 좌측 고정 창호벽 (x: -6.5 ~ -2.2) */}
        <group position={[-4.4, 0, 0]}>
          <mesh position={[0, 0.6, 0]} material={wallWoodMaterial}>
            <boxGeometry args={[4.2, 1.2, 0.12]} />
          </mesh>
          <mesh position={[0, 2.2, 0]} material={hanjiMaterial}>
            <boxGeometry args={[4.2, 2.0, 0.06]} />
          </mesh>
          {[-1.4, 0, 1.4].map((x) => (
            <mesh key={x} position={[x, 2.2, 0.04]} material={wallWoodMaterial}>
              <boxGeometry args={[0.08, 2.0, 0.04]} />
            </mesh>
          ))}
        </group>

        {/* 우측 고정 창호벽 (x: 2.2 ~ 6.5) */}
        <group position={[4.4, 0, 0]}>
          <mesh position={[0, 0.6, 0]} material={wallWoodMaterial}>
            <boxGeometry args={[4.2, 1.2, 0.12]} />
          </mesh>
          <mesh position={[0, 2.2, 0]} material={hanjiMaterial}>
            <boxGeometry args={[4.2, 2.0, 0.06]} />
          </mesh>
          {[-1.4, 0, 1.4].map((x) => (
            <mesh key={x} position={[x, 2.2, 0.04]} material={wallWoodMaterial}>
              <boxGeometry args={[0.08, 2.0, 0.04]} />
            </mesh>
          ))}
        </group>

        {/* 중앙 열린 전통 분합문 (양옆으로 활짝 접혀 열린 문짝 표현) */}
        {/* 좌측 열린 문짝 (안쪽으로 살짝 회전되어 접힘) */}
        <group position={[-1.9, 1.6, -0.4]} rotation={[0, -Math.PI / 3, 0]}>
          <mesh material={wallWoodMaterial}>
            <boxGeometry args={[1.0, 2.8, 0.06]} />
          </mesh>
          <mesh position={[0, 0.4, 0.04]} material={hanjiMaterial}>
            <planeGeometry args={[0.82, 1.8]} />
          </mesh>
        </group>
        {/* 우측 열린 문짝 (안쪽으로 살짝 회전되어 접힘) */}
        <group position={[1.9, 1.6, -0.4]} rotation={[0, Math.PI / 3, 0]}>
          <mesh material={wallWoodMaterial}>
            <boxGeometry args={[1.0, 2.8, 0.06]} />
          </mesh>
          <mesh position={[0, 0.4, -0.04]} material={hanjiMaterial}>
            <planeGeometry args={[0.82, 1.8]} />
          </mesh>
        </group>

        {/* 법당 정면 상단 전통 목재 현판 ('세존전') */}
        <group
          position={[0, 3.42, 0.24]}
          rotation={[0.08, 0, 0]}
          onClick={(e) => {
            e.stopPropagation();
            sound.playSingingBowl();
          }}
        >
          {/* 두툼한 전통 원목 현판 틀 */}
          <mesh castShadow>
            <boxGeometry args={[2.76, 0.88, 0.10]} />
            <meshStandardMaterial color="#3b1d0d" roughness={0.65} />
          </mesh>
          {/* 금박 '세존전' 현판 전면 */}
          <mesh position={[0, 0, 0.055]}>
            <planeGeometry args={[2.60, 0.76]} />
            <meshBasicMaterial map={sejonjeonPlaqueTexture} />
          </mesh>
        </group>
      </group>

      {/* ===================================================================
          7. 좌복 30장 (6열 x 5행 - 노란 크리미한 색상의 정갈한 사각형 방석)
         =================================================================== */}
      {cushions.map((c) => (
        <group
          key={c.id}
          position={[c.x, 0.45, c.z]}
          onClick={(e) => {
            e.stopPropagation();
            sound.playMoktak();
          }}
        >
          {/* 하단 사각 방석 테두리 받침 (따뜻한 크림 옐로우 톤) */}
          <mesh position={[0, 0.022, 0]} receiveShadow castShadow>
            <boxGeometry args={[0.76, 0.044, 0.76]} />
            <meshStandardMaterial color="#e8d294" roughness={0.86} />
          </mesh>
          {/* 상단 도톰한 사각형 크림 옐로우 명상 방석 */}
          <mesh position={[0, 0.056, 0]} receiveShadow castShadow>
            <boxGeometry args={[0.70, 0.042, 0.70]} />
            <meshStandardMaterial color="#f6eac2" roughness={0.9} />
          </mesh>
          {/* 사각 방석 가장자리 은은한 크림 골드 테두리 라인 */}
          <mesh position={[0, 0.046, 0]}>
            <boxGeometry args={[0.73, 0.004, 0.73]} />
            <meshStandardMaterial color="#d9be75" roughness={0.85} />
          </mesh>
          {/* 정중앙 사각 방석 누빔 단추 포인트 */}
          <mesh position={[0, 0.079, 0]}>
            <cylinderGeometry args={[0.026, 0.028, 0.008, 12]} />
            <meshStandardMaterial color="#d4b86a" roughness={0.85} />
          </mesh>
        </group>
      ))}

      {/* ===================================================================
          7-B. 법당 내부 정면 좌우 전통 오색 연등 (좌측 9개 + 우측 9개)
         =================================================================== */}
      <group>
        {/* 천장 대들보에서 연등 줄 양끝을 매다는 수직 지지 줄 */}
        {[-6.35, -1.75, 1.75, 6.35].map((sx, sIdx) => (
          <mesh key={sIdx} position={[sx, 3.89, -4.55]}>
            <cylinderGeometry args={[0.008, 0.008, 0.30, 6]} />
            <meshBasicMaterial color="#475569" />
          </mesh>
        ))}

        {/* 좌우 현수선 연등 줄 */}
        {hallLanternRopes.map((geo, rIdx) => (
          <mesh key={rIdx} geometry={geo}>
            <meshStandardMaterial color="#334155" roughness={0.7} />
          </mesh>
        ))}

        {/* 좌우 연등 은은한 보조 광원 */}
        <pointLight position={[-4.0, 3.15, -4.55]} color="#fde68a" intensity={0.55} distance={6.5} decay={2} />
        <pointLight position={[4.0, 3.15, -4.55]} color="#fde68a" intensity={0.55} distance={6.5} decay={2} />

        {/* 18개 오색 전통 연꽃등 */}
        {hallLanterns.map((ln) => (
          <group
            key={ln.id}
            position={[ln.x, ln.y, ln.z]}
            onClick={(e) => {
              e.stopPropagation();
              sound.playSingingBowl();
            }}
          >
            {/* 고리 줄 */}
            <mesh position={[0, -0.055, 0]}>
              <cylinderGeometry args={[0.005, 0.005, 0.11, 6]} />
              <meshBasicMaterial color="#475569" />
            </mesh>
            {/* 상단 금빛 갓 */}
            <mesh position={[0, -0.115, 0]}>
              <cylinderGeometry args={[0.038, 0.078, 0.036, 10]} />
              <meshStandardMaterial color="#d97706" roughness={0.4} metalness={0.35} />
            </mesh>
            {/* 연꽃등 10각 몸체 */}
            <mesh position={[0, -0.225, 0]} geometry={hallLotusBodyGeo}>
              <meshStandardMaterial
                color={ln.color}
                emissive={ln.color}
                emissiveIntensity={0.46}
                roughness={0.42}
                side={THREE.DoubleSide}
              />
            </mesh>
            {/* 연꽃잎 띠 */}
            <mesh position={[0, -0.225, 0]} rotation={[0, Math.PI / 8, 0]} geometry={hallLotusPetalGeo}>
              <meshStandardMaterial
                color={ln.color}
                emissive="#fff7ed"
                emissiveIntensity={0.28}
                roughness={0.5}
                transparent
                opacity={0.9}
                side={THREE.DoubleSide}
              />
            </mesh>
            {/* 하단 금빛 받침 */}
            <mesh position={[0, -0.338, 0]}>
              <cylinderGeometry args={[0.066, 0.036, 0.032, 10]} />
              <meshStandardMaterial color="#b45309" roughness={0.45} metalness={0.35} />
            </mesh>
            {/* 하단 노란 소원 꼬리표 */}
            <mesh position={[0, -0.43, 0]}>
              <boxGeometry args={[0.038, 0.16, 0.006]} />
              <meshStandardMaterial
                color="#fef08a"
                emissive="#fde047"
                emissiveIntensity={0.28}
                roughness={0.55}
              />
            </mesh>
          </group>
        ))}
      </group>

      {/* ===================================================================
          8. 법당 중앙 안쪽 불단 (수미단) & 인터랙티브 헌향(향 피우기) 시스템
         =================================================================== */}
      <group position={[0, 0.45, -5.6]}>
        {/* 장엄한 3단 목조 수미단 (불단 대좌) */}
        <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
          <boxGeometry args={[5.2, 0.84, 1.4]} />
          <meshStandardMaterial color="#3b1706" roughness={0.7} />
        </mesh>
        {/* 상단 덮개 몰딩 */}
        <mesh position={[0, 0.87, 0]} castShadow receiveShadow>
          <boxGeometry args={[5.5, 0.08, 1.55]} />
          <meshStandardMaterial color="#4a220a" roughness={0.6} />
        </mesh>

        {/* 좌측 원목 선향통 (불 붙이기 전의 향들이 꽂혀 있는 향통) */}
        <group position={[-0.42, 0.91, 0.25]}>
          <mesh position={[0, 0.06, 0]} castShadow>
            <cylinderGeometry args={[0.042, 0.046, 0.12, 14]} />
            <meshStandardMaterial color="#5c2d16" roughness={0.7} />
          </mesh>
          {[-0.012, 0, 0.012].map((ox, i) => (
            <mesh key={i} position={[ox, 0.14, (i - 1) * 0.008]} rotation={[0, 0, ox * 2.5]}>
              <cylinderGeometry args={[0.0035, 0.0035, 0.16, 6]} />
              <meshBasicMaterial color="#991b1b" />
            </mesh>
          ))}
        </group>

        {/* 중앙 황동 향로 (평소에는 향이 없으며, '헌향' 시 향이 꽂혀 3분간 타오름) */}
        <group
          position={[0, 0.99, 0.20]}
          onClick={(e) => {
            if (incenseStage === 'idle') {
              handleOfferIncense(e);
            } else {
              e.stopPropagation();
              sound.playSingingBowl();
            }
          }}
        >
          {/* 놋쇠 향로 몸통 */}
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[0.17, 0.13, 0.16, 24]} />
            <meshStandardMaterial color="#eab308" metalness={0.78} roughness={0.25} />
          </mesh>
          {/* 향로 안쪽 고운 백회색 향재(재) */}
          <mesh position={[0, 0.072, 0]} receiveShadow>
            <cylinderGeometry args={[0.15, 0.15, 0.02, 20]} />
            <meshStandardMaterial color="#d6d3d1" roughness={0.95} />
          </mesh>
        </group>

        {/* 헌향 진행 중(불 붙이기 -> 향로에 꽂기 -> 3분간 연소)인 향 스틱 & 불꽃 & 연기 */}
        <group
          ref={activeStickGroupRef}
          position={[0, 1.02, 0.20]}
          visible={incenseStage !== 'idle'}
        >
          {/* 타들어가는 선향 막대 (3분 동안 서서히 짧아짐) */}
          <mesh ref={stickMeshRef} position={[0, 0.11, 0]}>
            <cylinderGeometry args={[0.0055, 0.0055, 0.22, 8]} />
            <meshBasicMaterial color="#b91c1c" />
          </mesh>

          {/* 촛불에서 점화될 때 향 끝에서 타오르는 불꽃 (lighting 단계에서만 표시) */}
          <group ref={stickFlameRef} position={[0, 0.225, 0]} visible={false}>
            <mesh>
              <sphereGeometry args={[0.024, 10, 10]} />
              <meshBasicMaterial color="#f59e0b" />
            </mesh>
            <mesh position={[0, 0.01, 0]}>
              <sphereGeometry args={[0.013, 8, 8]} />
              <meshBasicMaterial color="#fef08a" />
            </mesh>
            <pointLight color="#ff9500" intensity={1.1} distance={1.8} decay={2} />
          </group>

          {/* 향로에 꽂힌 뒤 3분 동안 피어오르는 붉은 불씨와 향 연기 (burning 단계에서만 표시) */}
          {incenseStage === 'burning' && (
            <group ref={smokeWrapperRef}>
              <IncenseSmoke />
            </group>
          )}
        </group>

        {/* 불단 가까이에 다가왔을 때 나타나는 '헌향' 인터랙션 버튼 (진행 중 상태 자막 표시 없음) */}
        {isNearAltar && incenseStage === 'idle' && (
          <Html position={[0, 1.62, 0.35]} center>
            <div style={{ pointerEvents: 'auto' }}>
              <button
                onClick={handleOfferIncense}
                style={{
                  padding: '9px 22px',
                  borderRadius: 24,
                  background: 'linear-gradient(135deg, #78350f 0%, #451a03 100%)',
                  color: '#fef3c7',
                  border: '1.5px solid #f59e0b',
                  boxShadow: '0 4px 16px rgba(0,0,0,0.4), 0 0 12px rgba(245, 158, 11, 0.35)',
                  fontSize: 15,
                  fontWeight: 700,
                  fontFamily: "'Noto Serif KR', serif",
                  letterSpacing: 1.5,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span>🕯️</span>
                <span>헌향</span>
              </button>
            </div>
          </Html>
        )}

        {/* 좌우 놋쇠 촛대 및 촛불 (우측 촛불 위치 [1.1, 1.41, 0.18]에서 향에 불을 붙임) */}
        {[-1.1, 1.1].map((cx, idx) => (
          <group key={idx} position={[cx, 0.91, 0.18]}>
            {/* 황동 촛대 */}
            <mesh position={[0, 0.15, 0]} castShadow>
              <cylinderGeometry args={[0.04, 0.1, 0.3, 14]} />
              <meshStandardMaterial color="#ca8a04" metalness={0.7} roughness={0.3} />
            </mesh>
            {/* 초 */}
            <mesh position={[0, 0.38, 0]}>
              <cylinderGeometry args={[0.025, 0.025, 0.18, 10]} />
              <meshBasicMaterial color="#fef3c7" />
            </mesh>
            {/* 촛불 불꽃 */}
            <mesh position={[0, 0.5, 0]}>
              <sphereGeometry args={[0.026, 8, 8]} />
              <meshBasicMaterial color="#f59e0b" />
            </mesh>
            <pointLight position={[0, 0.52, 0]} color="#f59e0b" intensity={0.6} distance={3.5} decay={2} />
          </group>
        ))}

        {/* 좌우 청동 다기/싱잉볼 */}
        <mesh position={[-0.72, 0.96, 0.25]} castShadow>
          <cylinderGeometry args={[0.1, 0.06, 0.1, 14]} />
          <meshStandardMaterial color="#d97706" metalness={0.75} roughness={0.3} />
        </mesh>
        <mesh position={[0.72, 0.96, 0.25]} castShadow>
          <cylinderGeometry args={[0.1, 0.06, 0.1, 14]} />
          <meshStandardMaterial color="#d97706" metalness={0.75} roughness={0.3} />
        </mesh>
      </group>

      {/* ===================================================================
          9. 한옥 기와 지붕 (웅장한 팔작지붕: 폭 15.6m x 깊이 15.2m)
         =================================================================== */}
      <group position={[0, 4.2, -0.3]}>
        {/* 대들보 및 처마 장식 보 */}
        <mesh position={[0, 0, 0]} castShadow>
          <boxGeometry args={[14.2, 0.35, 13.8]} />
          <meshStandardMaterial color="#881337" roughness={0.7} />
        </mesh>

        {/* 기와 지붕 본체 (사방으로 완만하게 뻗어 처마 곡선을 이루는 팔작지붕 형태) */}
        <mesh position={[0, 1.2, 0]} rotation={[0, Math.PI / 4, 0]} castShadow material={roofTileMaterial}>
          <coneGeometry args={[11.5, 2.4, 4]} />
        </mesh>

        {/* 주 용마루 (지붕 꼭대기 능선 기와) */}
        <mesh position={[0, 2.45, 0]} castShadow material={roofTileMaterial}>
          <boxGeometry args={[11.8, 0.35, 0.55]} />
        </mesh>

        {/* 내부 아늑한 온백색 등롱 조명 (법당 내부를 따스하게 비춤) */}
        {[-3.0, 3.0].map((lx) =>
          [-2.0, 2.0].map((lz) => (
            <group key={`${lx}-${lz}`} position={[lx, -0.5, lz]}>
              <mesh>
                <cylinderGeometry args={[0.18, 0.22, 0.35, 12]} />
                <meshBasicMaterial color="#fef08a" />
              </mesh>
              <pointLight color="#fde047" intensity={0.8} distance={7.5} decay={2} />
            </group>
          ))
        )}
      </group>

      {/* ===================================================================
          10. 처마 끝 청동 풍경 (바람에 흔들리며 클릭 시 맑은 소리)
         =================================================================== */}
      <group
        ref={bellRef}
        position={[7.0, 3.8, 6.4]}
        onClick={(e) => {
          e.stopPropagation();
          sound.playSingingBowl();
        }}
      >
        <mesh position={[0, 0.2, 0]}>
          <cylinderGeometry args={[0.008, 0.008, 0.4, 8]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
        <mesh position={[0, 0, 0]} castShadow>
          <cylinderGeometry args={[0.09, 0.15, 0.22, 16]} />
          <meshStandardMaterial color="#d97706" metalness={0.7} roughness={0.3} />
        </mesh>
        <mesh position={[0, -0.22, 0]}>
          <boxGeometry args={[0.09, 0.22, 0.01]} />
          <meshStandardMaterial color="#b45309" metalness={0.8} roughness={0.3} />
        </mesh>
      </group>

      {/* ===================================================================
          11. 법당 입구 옆 고즈넉한 석등 (Stone Lantern)
         =================================================================== */}
      <group position={[3.2, 0, 7.8]}>
        <mesh position={[0, 0.2, 0]} castShadow receiveShadow material={stoneBaseMaterial}>
          <boxGeometry args={[0.8, 0.4, 0.8]} />
        </mesh>
        <mesh position={[0, 0.75, 0]} castShadow material={stoneBaseMaterial}>
          <cylinderGeometry args={[0.18, 0.2, 0.7, 12]} />
        </mesh>
        <mesh position={[0, 1.35, 0]} castShadow material={stoneBaseMaterial}>
          <cylinderGeometry args={[0.35, 0.35, 0.5, 8, 1, true]} />
        </mesh>
        <mesh position={[0, 1.75, 0]} castShadow material={stoneBaseMaterial}>
          <coneGeometry args={[0.65, 0.35, 8]} />
        </mesh>
        <pointLight
          ref={lanternLightRef}
          position={[0, 1.35, 0]}
          color="#ffb703"
          intensity={1.4}
          distance={7}
          decay={2}
        />
        <mesh position={[0, 1.35, 0]}>
          <sphereGeometry args={[0.07, 12, 12]} />
          <meshBasicMaterial color="#ffa200" />
        </mesh>
      </group>

      {/* ===================================================================
          12. 법당 좌측 입구 앞 '사단법인 삿상명상' 원목 입간판 (두 기둥으로 1m 높여 세움)
         =================================================================== */}
      <group
        position={[-3.2, 0, 7.8]}
        onClick={(e) => {
          e.stopPropagation();
          sound.playSingingBowl();
        }}
      >
        {/* 하단 화강암 받침석 & 좌우 기둥 주춧돌 */}
        <mesh position={[0, 0.07, 0]} castShadow receiveShadow material={stoneBaseMaterial}>
          <boxGeometry args={[1.08, 0.14, 0.40]} />
        </mesh>
        <mesh position={[-0.41, 0.17, 0]} castShadow receiveShadow material={stoneBaseMaterial}>
          <boxGeometry args={[0.18, 0.08, 0.20]} />
        </mesh>
        <mesh position={[0.41, 0.17, 0]} castShadow receiveShadow material={stoneBaseMaterial}>
          <boxGeometry args={[0.18, 0.08, 0.20]} />
        </mesh>

        {/* 좌우 튼튼한 원목 기둥 2개 (바닥에서 2.22m 높이까지 뻗어 간판을 1m 높여 지지) */}
        <mesh position={[-0.41, 1.18, 0]} castShadow material={woodPillarMaterial}>
          <boxGeometry args={[0.095, 2.04, 0.11]} />
        </mesh>
        <mesh position={[0.41, 1.18, 0]} castShadow material={woodPillarMaterial}>
          <boxGeometry args={[0.095, 2.04, 0.11]} />
        </mesh>

        {/* 두 기둥 사이 간판 하단 가로 받침 보 (안정감 있는 목조 구조) */}
        <mesh position={[0, 1.09, 0]} castShadow material={woodPillarMaterial}>
          <boxGeometry args={[0.82, 0.07, 0.09]} />
        </mesh>

        {/* 간판 원목 테두리 몸판 (기존 y=0.64 -> y=1.64로 1m 상향, 세로 1.04m x 가로 0.74m) */}
        <mesh position={[0, 1.64, 0]} castShadow>
          <boxGeometry args={[0.74, 1.04, 0.06]} />
          <meshStandardMaterial color="#27382b" roughness={0.8} />
        </mesh>
        {/* 상단 원목 비가림 처마 캡 */}
        <mesh position={[0, 2.21, 0]} castShadow material={woodPillarMaterial}>
          <boxGeometry args={[1.04, 0.06, 0.22]} />
        </mesh>
        {/* 전면 '사단법인 삿상명상' 이미지 (세로 1.0m x 가로 0.68m) */}
        <mesh position={[0, 1.64, 0.032]}>
          <planeGeometry args={[0.68, 1.0]} />
          <meshBasicMaterial map={satsangSignTexture} />
        </mesh>
        {/* 후면에도 동일하게 보이도록 배치 */}
        <mesh position={[0, 1.64, -0.032]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.68, 1.0]} />
          <meshBasicMaterial map={satsangSignTexture} />
        </mesh>
      </group>
    </group>
  );
};
