import React, { useRef, useState, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import {
  sharedControls,
  subscribePaperBoat,
  subscribeTourCommand,
  setTourStatus,
  triggerBurnTissue,
  setActiveWishPillar,
  setOnCandleGrass,
} from './usePlayerControls';
import { sound } from '../audio/SoundEffects';
import { multiplayer } from '../multiplayer/MultiplayerService';
import {
  BRIDGE_Z,
  BRIDGE_HALF_WIDTH,
  BRIDGE_HALF_LENGTH,
  STREAM_BLOCK_HALF_WIDTH,
  getStreamCenterX,
  getBridgeHeight,
} from '../world/MountainStream';
import {
  CAMPFIRE_CENTER_X,
  CAMPFIRE_CENTER_Z,
  CAMPFIRE_COLLISION_RADIUS,
  CAMPFIRE_SEATS,
  CampfireSeat,
} from '../world/CampfireArea';
import {
  SEOWON_PILLARS,
  SEOWON_PILLAR_RADIUS,
  SEOWON_PILLAR_GRASS_RADIUS,
} from '../world/CircleDeck';
import { GEUMGANG_CANDLE_GRASS_BOUNDS } from '../world/Geumgangjwa';

// 지형 및 건축물 높이 감지 함수 (단상/불단, 반가사유상 좌대, 금강좌 기단 등은 올라갈 수 없도록 제외)
function getGroundHeight(x: number, z: number): number {
  // 0. 개천 위 작은 아치형 나무 다리
  const bridgeH = getBridgeHeight(x, z);
  if (bridgeH > 0) {
    return bridgeH;
  }
  // 1. 대형 확장 법당 내부 및 마루 (폭: x in [-6.8, 6.8], 깊이: z in [-6.8, 6.3], 마루 높이: 0.45m)
  if (Math.abs(x) <= 6.8 && z >= -6.8 && z <= 6.3) {
    return 0.45; // 원목 대청마루 바닥
  }
  // 2. 법당 앞 기단 돌계단 (z in [6.3, 7.6], x in [-2.5, 2.5], 높이: 0.22m)
  if (Math.abs(x) <= 2.5 && z >= 6.3 && z <= 7.6) {
    return 0.22;
  }
  // 3. 서원동산 대형 원형 데크 - 서원동산 (중심: x=-24, z=12, 반경: 14m, 높이: 0.18)
  const distToCircleDeck = Math.hypot(x - (-24), z - 12);
  if (distToCircleDeck <= 14.1) {
    return 0.18; // 서원동산 원목 데크 바닥
  }
  return 0.0;
}

// 사각형(AABB) 장애물 충돌 밀어내기 헬퍼 (캐릭터 반경 pad 포함)
function pushOutOfBox(
  pos: THREE.Vector3,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  pad = 0.36
) {
  const bMinX = minX - pad;
  const bMaxX = maxX + pad;
  const bMinZ = minZ - pad;
  const bMaxZ = maxZ + pad;

  if (pos.x > bMinX && pos.x < bMaxX && pos.z > bMinZ && pos.z < bMaxZ) {
    const dLeft = pos.x - bMinX;
    const dRight = bMaxX - pos.x;
    const dFront = bMaxZ - pos.z;
    const dBack = pos.z - bMinZ;
    const minD = Math.min(dLeft, dRight, dFront, dBack);

    if (minD === dLeft) pos.x = bMinX;
    else if (minD === dRight) pos.x = bMaxX;
    else if (minD === dFront) pos.z = bMaxZ;
    else pos.z = bMinZ;
  }
}

// 원형(Cylinder) 장애물 충돌 밀어내기 헬퍼
function pushOutOfCircle(pos: THREE.Vector3, cx: number, cz: number, radius: number) {
  const dx = pos.x - cx;
  const dz = pos.z - cz;
  const dist = Math.hypot(dx, dz);
  if (dist < radius) {
    if (dist < 0.0001) {
      pos.z = cz + radius;
    } else {
      pos.x = cx + (dx / dist) * radius;
      pos.z = cz + (dz / dist) * radius;
    }
  }
}

const TEMPLE_PILLARS: [number, number][] = [
  [-6.5, -6.5], [-6.5, -2.2], [-6.5, 2.2], [-6.5, 6.2],
  [6.5, -6.5], [6.5, -2.2], [6.5, 2.2], [6.5, 6.2],
  [-2.2, -6.5], [2.2, -6.5], [-2.2, 6.2], [2.2, 6.2],
];

const PINE_TREE_COLLIDERS: { x: number; z: number; r: number }[] = [
  { x: -10.5, z: -9.5, r: 0.85 },
  { x: -12, z: 2, r: 0.78 },
  { x: -8, z: 8, r: 0.82 },
  { x: 9, z: -6, r: 0.88 },
  { x: 17.2, z: 3, r: 0.82 },
  { x: 8, z: 10, r: 0.84 },
  { x: -5, z: -11, r: 0.86 },
  { x: 6, z: -12, r: 0.82 },
];

const CUSHION_COLS = [-4.6, -3.1, -1.6, 1.6, 3.1, 4.6];
const CUSHION_ROWS = [3.8, 2.0, 0.2, -1.6, -3.4];
const PROSTRATE_DURATION = 3.65; // 1배(오체투지 큰절) 전체 소요 시간(초)

// 서원동산 반가사유상 좌표 및 탑돌이(우요/시계방향 한 바퀴) 설정
const MAITREYA_CENTER_X = -24;
const MAITREYA_CENTER_Z = 12;
const TAPDORI_TRIGGER_DIST = 3.0; // 반가사유상 3m 이내 접근 시 '탑돌이' 버튼 표시
const TAPDORI_RADIUS = 2.4;       // 좌대와 옆 다도 선반에 걸리지 않는 시계방향 원형 궤도 반경
const TAPDORI_SPEED = 2.2;        // 경건하게 걷는 탑돌이 선속도 (m/s)

interface TourWaypoint {
  x: number;
  z: number;
  speed: number;
  label: string;
  pauseDuration?: number;
  pauseLookRot?: number;
  pauseBow?: boolean;
}

// '둘러보기' 자동 순례 경로: 도량 입구 -> 법당 불단 앞 -> 서원동산 반가사유상 앞 -> 회향교 앞
const BRIDGE_FRONT_X = getStreamCenterX(BRIDGE_Z) - BRIDGE_HALF_LENGTH - 1.25;
const AUTO_TOUR_WAYPOINTS: TourWaypoint[] = [
  { x: 0, z: 14.0, speed: 6.2, label: '법당으로 이동 중' },
  { x: 0, z: 7.2, speed: 5.0, label: '법당으로 이동 중' },
  { x: 0, z: 5.2, speed: 4.0, label: '법당으로 입장 중' },
  {
    x: 0,
    z: -3.0,
    speed: 3.6,
    label: '법당 참배 중',
    pauseDuration: 2.6,
    pauseLookRot: Math.PI,
    pauseBow: true,
  },
  { x: 0, z: 5.2, speed: 4.2, label: '반가사유상으로 이동 중' },
  { x: 0, z: 10.2, speed: 4.8, label: '반가사유상으로 이동 중' },
  { x: -9.5, z: 11.2, speed: 5.6, label: '서원동산으로 이동 중' },
  { x: -14.5, z: 15.2, speed: 5.4, label: '반가사유상으로 이동 중' },
  { x: -20.0, z: 15.4, speed: 4.8, label: '반가사유상으로 이동 중' },
  {
    x: -24.0,
    z: 15.0,
    speed: 4.0,
    label: '반가사유상 참배 중',
    pauseDuration: 2.6,
    pauseLookRot: Math.PI,
    pauseBow: true,
  },
  { x: -14.0, z: 16.2, speed: 5.4, label: '회향교로 이동 중' },
  { x: 0.0, z: 16.0, speed: 6.0, label: '회향교로 이동 중' },
  { x: 8.0, z: 15.0, speed: 5.2, label: '회향교로 이동 중' },
  {
    x: BRIDGE_FRONT_X,
    z: BRIDGE_Z,
    speed: 4.0,
    label: '회향교 도착',
    pauseDuration: 1.8,
    pauseLookRot: Math.PI / 2,
    pauseBow: true,
  },
];

export const Character: React.FC = () => {
  const group = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftForearmRef = useRef<THREE.Group>(null);
  const rightForearmRef = useRef<THREE.Group>(null);
  const leftHandRef = useRef<THREE.Group>(null);
  const rightHandRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const lotusLegsRef = useRef<THREE.Group>(null);
  const openEyesRef = useRef<THREE.Group>(null);
  const closedEyesRef = useRef<THREE.Group>(null);

  const { camera, gl, size } = useThree();

  const BASE_BODY_Y = 0.66;

  // 실시간 호칭(닉네임) 및 자동 둘러보기 상태 관리
  const [nickname, setNickname] = useState(() => multiplayer.getNickname());
  const [isTouring, setIsTouring] = useState(false);

  const tourActiveRef = useRef(false);
  const tourIndexRef = useRef(0);
  const tourPauseTimerRef = useRef(0);

  // 좌복 위 절하기(오체투지 큰절) 상태 관리
  const [isOnCushion, setIsOnCushion] = useState(false);
  const [isProstrating, setIsProstrating] = useState(false);

  // 모닥불 주변 의자 6개 앉기 상태 관리
  const [nearbySeat, setNearbySeat] = useState<CampfireSeat | null>(null);
  const [isSitting, setIsSitting] = useState(false);
  const nearbySeatIdRef = useRef<number | null>(null);
  const activeSeatRef = useRef<CampfireSeat | null>(null);
  const watchCampfireTimerRef = useRef(0);
  const burnCinematicElapsedRef = useRef(-1); // -1이면 비활성, 0~6.4초 동안 종이 태우기 시네마틱 앵글 작동
  const camLookAtCurrentRef = useRef(new THREE.Vector3(0, 0.85, 34.5));

  const onCushionRef = useRef(false);
  const activeCushionPosRef = useRef<{ x: number; z: number } | null>(null);
  const prostrateTimerRef = useRef(0);

  // 반가사유상 3m 이내 접근 감지 및 시계방향 '탑돌이' 상태 관리
  const [isNearMaitreya, setIsNearMaitreya] = useState(false);
  const [isTapdori, setIsTapdori] = useState(false);

  const nearMaitreyaRef = useRef(false);
  const tapdoriStageRef = useRef<'idle' | 'aligning' | 'walking' | 'final_bow'>('idle');
  const tapdoriAngleRef = useRef(0);
  const tapdoriAccumRef = useRef(0);
  const tapdoriBowTimerRef = useRef(0);

  // 모닥불 의자 앉기 / 일어나기 / '짜증' 티슈 태우기 핸들러
  const handleSitOnChair = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!nearbySeat) return;
    sound.playStep();

    sharedControls.meditate = false;
    sharedControls.bow = false;
    sharedControls.prostrate = false;
    setIsProstrating(false);

    sharedControls.sit = true;
    activeSeatRef.current = nearbySeat;
    watchCampfireTimerRef.current = 1.6;
    setIsSitting(true);
  };

  const handleStandUpChair = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const seat = activeSeatRef.current;
    if (seat) {
      // 일어날 때 나무 둥치와 겹치지 않도록 둥치 앞쪽(모닥불 방향) 바닥으로 한 걸음 내려섬
      position.current.x = seat.x + Math.sin(seat.facingRot) * 0.82;
      position.current.z = seat.z + Math.cos(seat.facingRot) * 0.82;
      if (group.current) {
        group.current.position.x = position.current.x;
        group.current.position.z = position.current.z;
      }
    }
    sharedControls.sit = false;
    activeSeatRef.current = null;
    watchCampfireTimerRef.current = 0;
    burnCinematicElapsedRef.current = -1;
    setIsSitting(false);
  };

  const handleBurnEmotionTissue = (label: '짜증' | '자책', e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const seat = activeSeatRef.current;
    const rot = seat ? seat.facingRot : currentRotation.current;
    const chestX = position.current.x + Math.sin(rot) * 0.22;
    const chestY = 0.88;
    const chestZ = position.current.z + Math.cos(rot) * 0.22;

    sound.playStep();
    watchCampfireTimerRef.current = 0;
    burnCinematicElapsedRef.current = 0; // 종이 글자와 모닥불 타는 모습이 잘 보이는 2단계 시네마틱 앵글 시작
    triggerBurnTissue({
      label,
      originX: chestX,
      originY: chestY,
      originZ: chestZ,
      facingRot: rot,
    });
  };

  // 절하기 버튼 클릭 시 1배(오체투지 큰절) 시작
  const handleStartProstrate = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    sound.playMoktak();

    sharedControls.meditate = false;
    sharedControls.bow = false;
    sharedControls.prostrate = true;
    prostrateTimerRef.current = 0;
    setIsProstrating(true);
  };

  // 반가사유상 '탑돌이' 버튼 클릭 시: 정면(남쪽, angle = π/2)으로 이동 후 시계방향 한 바퀴 -> 정면 합장 후 종료
  const handleStartTapdori = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    sound.playSingingBowl();

    sharedControls.meditate = false;
    sharedControls.prostrate = false;
    setIsProstrating(false);

    sharedControls.bow = false;
    const dx = position.current.x - MAITREYA_CENTER_X;
    const dz = position.current.z - MAITREYA_CENTER_Z;
    tapdoriAngleRef.current = Math.atan2(dz, dx);
    tapdoriAccumRef.current = 0;
    tapdoriBowTimerRef.current = 0;
    tapdoriStageRef.current = 'aligning';
    setIsTapdori(true);
  };

  // 물리 및 위치 상태
  const position = useRef(new THREE.Vector3(0, 0, 34.5)); // 도량 남쪽 들머리 (기존 출발지 z=4.5에서 남쪽으로 30m 떨어진 위치)
  const currentRotation = useRef(Math.PI); // 북쪽(법당 및 도량 정면)을 바라보고 시작
  const stepTimer = useRef(0);

  // 카메라 궤도(오빗) 각도
  const camAngleX = useRef(0);
  const camAngleY = useRef(0.25);
  const isDragging = useRef(false);
  const prevMouse = useRef({ x: 0, y: 0 });
  const prevInStreamZoneRef = useRef(false);
  const watchStreamTimerRef = useRef(0);

  // 실시간 호칭 변경 구독 및 '둘러보기' 자동 순례 명령 구독
  useEffect(() => {
    const unsubNick = multiplayer.subscribeNickname((nextName) => {
      setNickname(nextName);
    });
    const unsubTour = subscribeTourCommand((cmd) => {
      if (cmd === 'start') {
        // 다른 동작 초기화 후 둘러보기 시작
        sharedControls.meditate = false;
        sharedControls.bow = false;
        sharedControls.prostrate = false;
        setIsProstrating(false);
        tapdoriStageRef.current = 'idle';
        setIsTapdori(false);

        tourIndexRef.current = 0;
        tourPauseTimerRef.current = 0;
        tourActiveRef.current = true;
        setIsTouring(true);
        setTourStatus(true, AUTO_TOUR_WAYPOINTS[0].label);
      } else {
        tourActiveRef.current = false;
        tourPauseTimerRef.current = 0;
        sharedControls.bow = false;
        setIsTouring(false);
        setTourStatus(false, '');
      }
    });
    return () => {
      unsubNick();
      unsubTour();
    };
  }, []);

  // '분노' / '두려움' 종이배를 띄우면 캐릭터와 카메라가 종이배가 흘러가는 하류 냇물을 저절로 바라보도록 설정
  useEffect(() => {
    const unsub = subscribePaperBoat(() => {
      watchStreamTimerRef.current = 3.5;
    });
    return () => {
      unsub();
    };
  }, []);

  // 마우스/터치 드래그로 카메라 시점 회전
  useEffect(() => {
    const dom = gl.domElement;

    const onPointerDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement).tagName === 'BUTTON') return;
      isDragging.current = true;
      prevMouse.current = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging.current) return;
      const dx = e.clientX - prevMouse.current.x;
      const dy = e.clientY - prevMouse.current.y;
      prevMouse.current = { x: e.clientX, y: e.clientY };

      // 화면 드래그 방향으로 직관적인 시점 회전
      camAngleX.current += dx * 0.005;
      camAngleY.current = Math.max(0.05, Math.min(1.2, camAngleY.current + dy * 0.005));
    };

    const onPointerUp = () => {
      isDragging.current = false;
    };

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    return () => {
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [gl]);

  useFrame((state, delta) => {
    if (!group.current) return;

    // 1. 입력 수집 (키보드 + 모바일 조이스틱)
    let moveX = 0;
    let moveZ = 0;

    if (sharedControls.forward) moveZ -= 1;
    if (sharedControls.backward) moveZ += 1;
    if (sharedControls.left) moveX -= 1;
    if (sharedControls.right) moveX += 1;

    if (Math.abs(sharedControls.joystickX) > 0.05 || Math.abs(sharedControls.joystickY) > 0.05) {
      moveX += sharedControls.joystickX;
      moveZ -= sharedControls.joystickY;
    }

    const inputLength = Math.hypot(moveX, moveZ);
    // 이동 입력이 들어오면 절하기, 탑돌이, 의자 앉기, 자동 둘러보기 동작을 자연스럽게 중단하고 자유롭게 걸어갈 수 있도록 함
    if (inputLength > 0.15 && sharedControls.prostrate) {
      sharedControls.prostrate = false;
      setIsProstrating(false);
    }
    if (inputLength > 0.15 && sharedControls.sit) {
      const seat = activeSeatRef.current;
      if (seat) {
        // 이동 입력으로 일어날 때도 나무 둥치와 겹치지 않도록 둥치 앞쪽 바닥으로 내려선 뒤 이동 시작
        position.current.x = seat.x + Math.sin(seat.facingRot) * 0.82;
        position.current.z = seat.z + Math.cos(seat.facingRot) * 0.82;
      }
      sharedControls.sit = false;
      activeSeatRef.current = null;
      watchCampfireTimerRef.current = 0;
      burnCinematicElapsedRef.current = -1;
      setIsSitting(false);
    }
    if (inputLength > 0.15 && tapdoriStageRef.current !== 'idle') {
      tapdoriStageRef.current = 'idle';
      setIsTapdori(false);
      sharedControls.bow = false;
    }
    if (inputLength > 0.15 && tourActiveRef.current) {
      tourActiveRef.current = false;
      tourPauseTimerRef.current = 0;
      sharedControls.bow = false;
      setIsTouring(false);
      setTourStatus(false, '');
    }

    let isTourWalking = false;

    // 2-0. '둘러보기' 자동 순례 이동 (법당 -> 반가사유상 앞 -> 회향교 앞)
    if (tourActiveRef.current) {
      const wp = AUTO_TOUR_WAYPOINTS[tourIndexRef.current];
      if (!wp) {
        tourActiveRef.current = false;
        sharedControls.bow = false;
        setIsTouring(false);
        setTourStatus(false, '');
      } else {
        const dx = wp.x - position.current.x;
        const dz = wp.z - position.current.z;
        const dist = Math.hypot(dx, dz);

        if (dist > 0.18 && tourPauseTimerRef.current === 0) {
          isTourWalking = true;
          const step = Math.min(dist, wp.speed * delta);
          position.current.x += (dx / dist) * step;
          position.current.z += (dz / dist) * step;

          const targetRot = Math.atan2(dx, dz);
          let rotDiff = targetRot - currentRotation.current;
          while (rotDiff < -Math.PI) rotDiff += Math.PI * 2;
          while (rotDiff > Math.PI) rotDiff -= Math.PI * 2;
          currentRotation.current += rotDiff * Math.min(1, delta * 9);
          group.current.rotation.y = currentRotation.current;

          if (!isDragging.current) {
            const targetCamX = targetRot + Math.PI;
            let camDiff = targetCamX - camAngleX.current;
            while (camDiff < -Math.PI) camDiff += Math.PI * 2;
            while (camDiff > Math.PI) camDiff -= Math.PI * 2;
            camAngleX.current += camDiff * Math.min(1, delta * 3.0);
            camAngleY.current = THREE.MathUtils.lerp(camAngleY.current, 0.26, Math.min(1, delta * 3.0));
          }

          stepTimer.current += delta;
          if (stepTimer.current > 0.32) {
            sound.playStep();
            stepTimer.current = 0;
          }
        } else if (wp.pauseDuration && wp.pauseDuration > 0) {
          // 주요 명소 도착: 잠시 멈춰 정면을 바라보며 합장 참배
          if (tourPauseTimerRef.current === 0) {
            setTourStatus(true, wp.label);
            if (wp.pauseBow) {
              sharedControls.bow = true;
              sound.playSingingBowl();
            }
          }
          tourPauseTimerRef.current += delta;

          if (wp.pauseLookRot !== undefined) {
            let rotDiff = wp.pauseLookRot - currentRotation.current;
            while (rotDiff < -Math.PI) rotDiff += Math.PI * 2;
            while (rotDiff > Math.PI) rotDiff -= Math.PI * 2;
            currentRotation.current += rotDiff * Math.min(1, delta * 8);
            group.current.rotation.y = currentRotation.current;

            if (!isDragging.current) {
              const targetCamX = wp.pauseLookRot + Math.PI;
              let camDiff = targetCamX - camAngleX.current;
              while (camDiff < -Math.PI) camDiff += Math.PI * 2;
              while (camDiff > Math.PI) camDiff -= Math.PI * 2;
              camAngleX.current += camDiff * Math.min(1, delta * 3.5);
              camAngleY.current = THREE.MathUtils.lerp(camAngleY.current, 0.24, Math.min(1, delta * 3.0));
            }
          }

          if (tourPauseTimerRef.current >= wp.pauseDuration) {
            sharedControls.bow = false;
            tourPauseTimerRef.current = 0;
            tourIndexRef.current += 1;
            if (tourIndexRef.current < AUTO_TOUR_WAYPOINTS.length) {
              setTourStatus(true, AUTO_TOUR_WAYPOINTS[tourIndexRef.current].label);
            } else {
              tourActiveRef.current = false;
              setIsTouring(false);
              setTourStatus(false, '');
            }
          }
        } else {
          // 경유지 통과 -> 다음 웨이포인트로 즉시 전환
          tourIndexRef.current += 1;
          if (tourIndexRef.current < AUTO_TOUR_WAYPOINTS.length) {
            setTourStatus(true, AUTO_TOUR_WAYPOINTS[tourIndexRef.current].label);
          } else {
            tourActiveRef.current = false;
            setIsTouring(false);
            setTourStatus(false, '');
          }
        }
      }
    }

    const isAutoWalking =
      tapdoriStageRef.current === 'aligning' || tapdoriStageRef.current === 'walking';
    const isManualMoving =
      !tourActiveRef.current &&
      tapdoriStageRef.current === 'idle' &&
      inputLength > 0.1 &&
      !sharedControls.meditate &&
      !sharedControls.bow &&
      !sharedControls.prostrate &&
      !sharedControls.sit;
    const isMoving = isManualMoving || isAutoWalking || isTourWalking;

    // 2-A. 반가사유상 '탑돌이' (정면 시작점 정렬 -> 시계방향 한 바퀴 -> 정면에서 합장 인사 후 종료)
    if (tapdoriStageRef.current === 'aligning') {
      // 반가사유상 앞 정면 위치: angle = Math.PI / 2 (x = -24, z = 12 + 2.4 = 14.4)
      const frontAngle = Math.PI / 2;
      let angleDiff = frontAngle - tapdoriAngleRef.current;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;

      const angularSpeed = (TAPDORI_SPEED * 1.25) / TAPDORI_RADIUS;
      const maxStep = angularSpeed * delta;

      if (
        Math.abs(angleDiff) <= maxStep &&
        Math.hypot(
          position.current.x - MAITREYA_CENTER_X,
          position.current.z - (MAITREYA_CENTER_Z + TAPDORI_RADIUS)
        ) < 0.25
      ) {
        // 정면 시작 위치 도착 완료 -> 합장하고 시계방향 한 바퀴 탑돌이 시작
        tapdoriAngleRef.current = frontAngle;
        position.current.x = MAITREYA_CENTER_X;
        position.current.z = MAITREYA_CENTER_Z + TAPDORI_RADIUS;
        tapdoriAccumRef.current = 0;
        sharedControls.bow = true;
        tapdoriStageRef.current = 'walking';
      } else {
        const dir = angleDiff >= 0 ? 1 : -1;
        if (Math.abs(angleDiff) > maxStep) {
          tapdoriAngleRef.current += dir * maxStep;
        } else {
          tapdoriAngleRef.current = frontAngle;
        }
        const targetX = MAITREYA_CENTER_X + Math.cos(tapdoriAngleRef.current) * TAPDORI_RADIUS;
        const targetZ = MAITREYA_CENTER_Z + Math.sin(tapdoriAngleRef.current) * TAPDORI_RADIUS;

        const moveDx = targetX - position.current.x;
        const moveDz = targetZ - position.current.z;
        position.current.x = THREE.MathUtils.lerp(position.current.x, targetX, Math.min(1, delta * 10));
        position.current.z = THREE.MathUtils.lerp(position.current.z, targetZ, Math.min(1, delta * 10));

        if (Math.hypot(moveDx, moveDz) > 0.005) {
          const targetRotation = Math.atan2(moveDx, moveDz);
          let diff = targetRotation - currentRotation.current;
          while (diff < -Math.PI) diff += Math.PI * 2;
          while (diff > Math.PI) diff -= Math.PI * 2;
          currentRotation.current += diff * Math.min(1, delta * 12);
          group.current.rotation.y = currentRotation.current;
        }

        stepTimer.current += delta;
        if (stepTimer.current > 0.36) {
          sound.playStep();
          stepTimer.current = 0;
        }
      }
    } else if (tapdoriStageRef.current === 'walking') {
      const angularSpeed = TAPDORI_SPEED / TAPDORI_RADIUS;
      const dTheta = angularSpeed * delta;
      tapdoriAngleRef.current += dTheta;
      tapdoriAccumRef.current += dTheta;

      const targetX = MAITREYA_CENTER_X + Math.cos(tapdoriAngleRef.current) * TAPDORI_RADIUS;
      const targetZ = MAITREYA_CENTER_Z + Math.sin(tapdoriAngleRef.current) * TAPDORI_RADIUS;

      position.current.x = THREE.MathUtils.lerp(position.current.x, targetX, Math.min(1, delta * 12));
      position.current.z = THREE.MathUtils.lerp(position.current.z, targetZ, Math.min(1, delta * 12));

      // 시계방향 접선 방향 벡터: (-sin(theta), cos(theta))
      const tanX = -Math.sin(tapdoriAngleRef.current);
      const tanZ = Math.cos(tapdoriAngleRef.current);
      const targetRotation = Math.atan2(tanX, tanZ);
      let diff = targetRotation - currentRotation.current;
      while (diff < -Math.PI) diff += Math.PI * 2;
      while (diff > Math.PI) diff -= Math.PI * 2;
      currentRotation.current += diff * Math.min(1, delta * 12);
      group.current.rotation.y = currentRotation.current;

      stepTimer.current += delta;
      if (stepTimer.current > 0.36) {
        sound.playStep();
        stepTimer.current = 0;
      }

      // 시계방향으로 한 바퀴(2π)를 모두 돌아 다시 정면(angle = π/2)에 도착하면 반가사유상을 바라보며 마무리 합장 단계로 전환
      if (tapdoriAccumRef.current >= Math.PI * 2) {
        tapdoriAngleRef.current = Math.PI / 2;
        position.current.x = MAITREYA_CENTER_X;
        position.current.z = MAITREYA_CENTER_Z + TAPDORI_RADIUS;
        tapdoriBowTimerRef.current = 0;
        sharedControls.bow = true;
        tapdoriStageRef.current = 'final_bow';
        sound.playSingingBowl();
      }
    } else if (tapdoriStageRef.current === 'final_bow') {
      // 정면 위치에서 북쪽(-Z 방향, 회전값 Math.PI)에 계신 반가사유상을 정면으로 바라보고 공손히 합장 반배
      position.current.x = THREE.MathUtils.lerp(position.current.x, MAITREYA_CENTER_X, Math.min(1, delta * 10));
      position.current.z = THREE.MathUtils.lerp(
        position.current.z,
        MAITREYA_CENTER_Z + TAPDORI_RADIUS,
        Math.min(1, delta * 10)
      );

      let rotDiff = Math.PI - currentRotation.current;
      while (rotDiff < -Math.PI) rotDiff += Math.PI * 2;
      while (rotDiff > Math.PI) rotDiff -= Math.PI * 2;
      currentRotation.current += rotDiff * Math.min(1, delta * 12);
      group.current.rotation.y = currentRotation.current;

      tapdoriBowTimerRef.current += delta;
      // 약 1.8초간 정면 합장 인사를 올린 후 정자세로 돌아오며 탑돌이 종료
      if (tapdoriBowTimerRef.current >= 1.8) {
        sharedControls.bow = false;
        tapdoriStageRef.current = 'idle';
        setIsTapdori(false);
      }
    }

    // 2-B. 수동 이동 및 카메라 시점 기준 직관적인 방향 변환
    if (isManualMoving) {
      const speed = 4.2;
      const inputForward = -moveZ; // W / 조이스틱 위로 = +1

      // 카메라가 바라보는 방향을 기준으로 월드 이동 벡터 계산
      const worldMoveX = Math.cos(camAngleX.current) * moveX - Math.sin(camAngleX.current) * inputForward;
      const worldMoveZ = -Math.sin(camAngleX.current) * moveX - Math.cos(camAngleX.current) * inputForward;

      const norm = Math.hypot(worldMoveX, worldMoveZ);
      const dirX = worldMoveX / norm;
      const dirZ = worldMoveZ / norm;

      const prevX = position.current.x;
      const prevZ = position.current.z;

      position.current.x += dirX * Math.min(inputLength, 1) * speed * delta;
      position.current.z += dirZ * Math.min(inputLength, 1) * speed * delta;

      // 법당 3면 벽체(뒷벽, 양옆벽) 및 전면 출입문 충돌 경계
      if (position.current.z < 6.2 && position.current.z > -6.8 && Math.abs(position.current.x) < 6.8) {
        position.current.z = Math.max(-6.4, position.current.z);
        position.current.x = Math.max(-6.4, Math.min(6.4, position.current.x));
        // 전면 벽: 중앙 열린 문(x: [-1.8, 1.8]) 외에는 전면 벽에 막힘
        if (position.current.z > 6.1 && Math.abs(position.current.x) > 1.8) {
          position.current.z = 6.1;
        }
      } else if (position.current.z >= 6.15 && position.current.z <= 6.35) {
        // 외부에서 들어올 때: 중앙 문(x: [-1.8, 1.8]) 외에는 전면 벽에 막힘
        if (Math.abs(position.current.x) > 1.8) {
          position.current.z = 6.35;
        }
      }

      // 개울(개천) 물 진입 차단 및 작은 나무 다리 통행 처리
      const prevStreamX = getStreamCenterX(prevZ);
      const currStreamX = getStreamCenterX(position.current.z);
      const bridgePassHalfW = BRIDGE_HALF_WIDTH - 0.1; // 난간 안쪽 통행 폭 (0.55m)
      const wasInStreamX = Math.abs(prevX - prevStreamX) < STREAM_BLOCK_HALF_WIDTH;
      const wasOnBridge = Math.abs(prevZ - BRIDGE_Z) <= bridgePassHalfW && wasInStreamX;

      if (wasOnBridge) {
        // 다리 위를 건너는 중일 때는 양옆 나무 난간 밖(개울물)으로 떨어지지 않도록 Z 범위 고정
        position.current.z = Math.max(
          BRIDGE_Z - bridgePassHalfW,
          Math.min(BRIDGE_Z + bridgePassHalfW, position.current.z)
        );
      } else {
        const isAtBridgeEntrance = Math.abs(position.current.z - BRIDGE_Z) <= bridgePassHalfW;
        if (!isAtBridgeEntrance && Math.abs(position.current.x - currStreamX) < STREAM_BLOCK_HALF_WIDTH) {
          // 다리가 아닌 곳에서는 개울물을 건너지 못하도록 강기슭에서 차단
          if (prevX <= prevStreamX) {
            position.current.x = currStreamX - STREAM_BLOCK_HALF_WIDTH;
          } else {
            position.current.x = currStreamX + STREAM_BLOCK_HALF_WIDTH;
          }
        }
      }

      // 연못(중심: x=-11.2, z=-3.0, 반경 3.95m — 테두리 자연석 바위 포함) 물속 및 바위 겹침 차단
      pushOutOfCircle(position.current, -11.2, -3.0, 3.95);

      // [A] 법당 내부 수미단(불단 단상: 중심 x=0, z=-5.6, 폭 5.5m, 깊이 1.55m) 올라가기 및 겹침 차단
      pushOutOfBox(position.current, -2.75, 2.75, -6.4, -4.82, 0.36);

      // [B] 법당 12개 배흘림 기둥 충돌 처리
      for (const [px, pz] of TEMPLE_PILLARS) {
        pushOutOfCircle(position.current, px, pz, 0.56);
      }

      // [C] 법당 입구 우측 석등(3.2, 7.8) 및 좌측 '사단법인 삿상명상' 입간판(-3.2, 7.8) 충돌 처리
      pushOutOfBox(position.current, 2.8, 3.6, 7.4, 8.2, 0.36);
      pushOutOfBox(position.current, -3.66, -2.74, 7.62, 7.98, 0.36);

      // [D] 서원동산 중앙 반가사유상 석조 좌대(-24, 12) 및 옆 소품 선반(-25.12, 12.25) 올라가기/겹침 차단
      pushOutOfBox(position.current, -24.85, -23.15, 11.15, 12.85, 0.38);
      pushOutOfBox(position.current, -25.35, -24.89, 12.05, 12.45, 0.34);

      // [E] 서원동산 금강좌 거대 바위 기단석(x: -30.1 ~ -17.9, z: 1.6 ~ 5.4) 및 앞뒤 촛대 기도대 올라가기/겹침 차단
      pushOutOfBox(position.current, -30.1, -17.9, 1.6, 5.4, 0.38);
      pushOutOfBox(position.current, -26.25, -21.75, 4.7, 5.65, 0.36);
      pushOutOfBox(position.current, -25.95, -22.05, 1.45, 2.3, 0.36);

      // [F] 서원동산 둘레 8개 정원 등롱 및 8개 파란 기둥 충돌 처리
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const lx = -24 + Math.cos(angle) * 13.4;
        const lz = 12 + Math.sin(angle) * 13.4;
        pushOutOfCircle(position.current, lx, lz, 0.54);
      }
      for (const pillar of SEOWON_PILLARS) {
        pushOutOfCircle(position.current, pillar.worldX, pillar.worldZ, SEOWON_PILLAR_RADIUS + 0.34);
      }

      // [G] 도량 내 소나무 줄기 8그루 충돌 처리
      for (const tree of PINE_TREE_COLLIDERS) {
        pushOutOfCircle(position.current, tree.x, tree.z, tree.r);
      }

      // [H] 회향교 너머 모닥불 화덕 및 주변 큰 나무 둥치 의자 6개 충돌 처리 (절대 통과/겹침 불가)
      pushOutOfCircle(position.current, CAMPFIRE_CENTER_X, CAMPFIRE_CENTER_Z, CAMPFIRE_COLLISION_RADIUS);
      for (const seat of CAMPFIRE_SEATS) {
        pushOutOfCircle(position.current, seat.x, seat.z, 0.76);
      }

      // 캐릭터가 이동하는 방향을 바라보도록 부드럽게 회전
      const targetRotation = Math.atan2(dirX, dirZ);
      let diff = targetRotation - currentRotation.current;
      while (diff < -Math.PI) diff += Math.PI * 2;
      while (diff > Math.PI) diff -= Math.PI * 2;
      currentRotation.current += diff * Math.min(1, delta * 15);
      group.current.rotation.y = currentRotation.current;

      stepTimer.current += delta;
      if (stepTimer.current > 0.32) {
        sound.playStep();
        stepTimer.current = 0;
      }
    }

    // 3. 지형 높이 판정 (점프 기능 제거)
    const currentGroundY = getGroundHeight(position.current.x, position.current.z);
    position.current.y = THREE.MathUtils.lerp(position.current.y, currentGroundY, Math.min(1, delta * 15));

    group.current.position.copy(position.current);
    sharedControls.playerX = position.current.x;
    sharedControls.playerZ = position.current.z;
    // 법당 내부 염불/진언 배경음 거리 기반 볼륨 실시간 업데이트 (중앙 불단에 가까울수록 커짐)
    sound.updateTempleChantSpatial(position.current.x, position.current.z);

    // 3-A. 서원동산 반가사유상(-24, 12) 3m 이내 접근 감지
    const distToMaitreya = Math.hypot(
      position.current.x - MAITREYA_CENTER_X,
      position.current.z - MAITREYA_CENTER_Z
    );
    const nowNearMaitreya = distToMaitreya <= TAPDORI_TRIGGER_DIST;
    if (nowNearMaitreya !== nearMaitreyaRef.current) {
      nearMaitreyaRef.current = nowNearMaitreya;
      setIsNearMaitreya(nowNearMaitreya);
    }

    // 3-A0. 서원동산 파란 기둥 8개 아래 지름 2m(반지름 1m) 소원 잔디 위 올라섬 감지
    let steppedPillarId: number | null = null;
    if (!tourActiveRef.current) {
      for (const pillar of SEOWON_PILLARS) {
        const d = Math.hypot(position.current.x - pillar.worldX, position.current.z - pillar.worldZ);
        if (d <= SEOWON_PILLAR_GRASS_RADIUS + 0.08) {
          steppedPillarId = pillar.id;
          break;
        }
      }
    }
    setActiveWishPillar(steppedPillarId);

    // 3-A0b. 금강좌 앞 노란 단상 잔디 위 올라섬 감지 ('발원초 밝히기' 버튼 표시용)
    const isOnAltarGrass =
      !tourActiveRef.current &&
      position.current.x >= GEUMGANG_CANDLE_GRASS_BOUNDS.minX &&
      position.current.x <= GEUMGANG_CANDLE_GRASS_BOUNDS.maxX &&
      position.current.z >= GEUMGANG_CANDLE_GRASS_BOUNDS.minZ &&
      position.current.z <= GEUMGANG_CANDLE_GRASS_BOUNDS.maxZ;
    setOnCandleGrass(isOnAltarGrass);

    // 3-A1. 회향교 너머 모닥불 주변 나무 둥치 의자 6개 근접 감지 및 착석 시 위치·방향 정렬
    let closestSeat: CampfireSeat | null = null;
    let closestSeatDist = 1.38;
    for (const seat of CAMPFIRE_SEATS) {
      const d = Math.hypot(position.current.x - seat.x, position.current.z - seat.z);
      if (d <= closestSeatDist) {
        closestSeatDist = d;
        closestSeat = seat;
      }
    }
    const nextSeatId = closestSeat ? closestSeat.id : null;
    if (nextSeatId !== nearbySeatIdRef.current) {
      nearbySeatIdRef.current = nextSeatId;
      setNearbySeat(closestSeat);
    }

    if (sharedControls.sit && activeSeatRef.current) {
      const seat = activeSeatRef.current;
      // 다리가 나무 둥치 앞면 바깥으로 자연스럽게 내려오도록 둥치 윗면 앞쪽에 걸터앉음
      const sitX = seat.x + Math.sin(seat.facingRot) * 0.12;
      const sitZ = seat.z + Math.cos(seat.facingRot) * 0.12;
      position.current.x = THREE.MathUtils.lerp(position.current.x, sitX, Math.min(1, delta * 10));
      position.current.z = THREE.MathUtils.lerp(position.current.z, sitZ, Math.min(1, delta * 10));
      group.current.position.x = position.current.x;
      group.current.position.z = position.current.z;

      let rotDiff = seat.facingRot - currentRotation.current;
      while (rotDiff < -Math.PI) rotDiff += Math.PI * 2;
      while (rotDiff > Math.PI) rotDiff -= Math.PI * 2;
      currentRotation.current += rotDiff * Math.min(1, delta * 10);
      group.current.rotation.y = currentRotation.current;

      // 의자에 앉거나 '짜증' 티슈를 태울 때 카메라가 모닥불 정면(등 뒤 시점)을 자연스럽게 바라보도록 정렬
      if (isDragging.current) {
        watchCampfireTimerRef.current = 0;
      } else if (watchCampfireTimerRef.current > 0) {
        watchCampfireTimerRef.current -= delta;
        const targetCamX = seat.facingRot + Math.PI;
        let camDiff = targetCamX - camAngleX.current;
        while (camDiff < -Math.PI) camDiff += Math.PI * 2;
        while (camDiff > Math.PI) camDiff -= Math.PI * 2;
        camAngleX.current += camDiff * Math.min(1, delta * 3.8);
        camAngleY.current = THREE.MathUtils.lerp(camAngleY.current, 0.24, Math.min(1, delta * 3.5));
      }
    }

    // 3-A2. 개천 상류 종이배 구역 진입 시 또는 종이배 띄우기 시 캐릭터와 카메라가 종이배가 흘러가는 냇물(하류)을 저절로 바라보도록 각도 조절
    if (sharedControls.inStreamZone && !prevInStreamZoneRef.current) {
      watchStreamTimerRef.current = 2.6;
    }
    prevInStreamZoneRef.current = sharedControls.inStreamZone;

    if (inputLength > 0.15 || isDragging.current) {
      watchStreamTimerRef.current = 0;
    }

    if (watchStreamTimerRef.current > 0) {
      watchStreamTimerRef.current -= delta;
      // 캐릭터 위치에서 종이배가 흘러가는 냇물 중심(약 4m 하류 지점)을 바라보는 방향 계산
      const lookTargetZ = position.current.z + 4.2;
      const lookTargetX = getStreamCenterX(lookTargetZ);
      const targetCharRot = Math.atan2(
        lookTargetX - position.current.x,
        lookTargetZ - position.current.z
      );

      let charDiff = targetCharRot - currentRotation.current;
      while (charDiff < -Math.PI) charDiff += Math.PI * 2;
      while (charDiff > Math.PI) charDiff -= Math.PI * 2;
      currentRotation.current += charDiff * Math.min(1, delta * 5);
      group.current.rotation.y = currentRotation.current;

      // 3인칭 카메라도 캐릭터 등 뒤에서 종이배가 흘러가는 방향을 바라보도록 camAngleX를 정렬
      const targetCamAngleX = targetCharRot + Math.PI;
      let camDiff = targetCamAngleX - camAngleX.current;
      while (camDiff < -Math.PI) camDiff += Math.PI * 2;
      while (camDiff > Math.PI) camDiff -= Math.PI * 2;
      camAngleX.current += camDiff * Math.min(1, delta * 4.5);
      camAngleY.current = THREE.MathUtils.lerp(camAngleY.current, 0.30, Math.min(1, delta * 4));
    }

    // 3-B. 법당 내 30장 좌복 위에 올라섰는지 감지
    let foundCushion: { x: number; z: number } | null = null;
    if (Math.abs(position.current.x) <= 5.5 && position.current.z >= -4.2 && position.current.z <= 4.6) {
      for (const cx of CUSHION_COLS) {
        for (const cz of CUSHION_ROWS) {
          if (Math.hypot(position.current.x - cx, position.current.z - cz) <= 0.56) {
            foundCushion = { x: cx, z: cz };
            break;
          }
        }
        if (foundCushion) break;
      }
    }
    const nowOnCushion = foundCushion !== null;
    activeCushionPosRef.current = foundCushion;
    if (nowOnCushion !== onCushionRef.current) {
      onCushionRef.current = nowOnCushion;
      setIsOnCushion(nowOnCushion);
    }

    // 절하기 진행 중일 때: 해당 좌복 중앙에 위치를 정렬하고 북쪽 불단(Math.PI)을 바라보도록 회전
    let prostratePhase = -1; // -1이면 절하기 중이 아님
    if (sharedControls.prostrate) {
      prostrateTimerRef.current += delta;
      prostratePhase = prostrateTimerRef.current;

      if (activeCushionPosRef.current) {
        position.current.x = THREE.MathUtils.lerp(position.current.x, activeCushionPosRef.current.x, delta * 8);
        position.current.z = THREE.MathUtils.lerp(position.current.z, activeCushionPosRef.current.z, delta * 8);
        group.current.position.x = position.current.x;
        group.current.position.z = position.current.z;
      }

      // 불단 방향(-Z, 회전값 Math.PI)을 바라보도록 부드럽게 정렬
      let rotDiff = Math.PI - currentRotation.current;
      while (rotDiff < -Math.PI) rotDiff += Math.PI * 2;
      while (rotDiff > Math.PI) rotDiff -= Math.PI * 2;
      currentRotation.current += rotDiff * Math.min(1, delta * 10);
      group.current.rotation.y = currentRotation.current;

      if (prostrateTimerRef.current >= PROSTRATE_DURATION) {
        sharedControls.prostrate = false;
        setIsProstrating(false);
        prostratePhase = -1;
      }
    }

    // 4. 애니메이션 (발걸음, 좌선, 합장, 오체투지 큰절, 호흡)
    const time = state.clock.getElapsedTime();

    if (bodyRef.current) {
      if (prostratePhase >= 0) {
        // 오체투지 큰절 5단계 상체 움직임 (발끝은 바닥에 닿고 무릎을 꿇은 채 상체를 앞으로 엎드림):
        // 0.0~0.55s: 서서 합장 반배
        // 0.55~1.35s: 무릎을 바닥에 꿇고 상체를 깊이 숙여 엎드림
        // 1.35~2.35s: 이마를 바닥 가까이 대고 오체투지 유지
        // 2.35~3.15s: 무릎을 펴며 다시 일어섬
        // 3.15~3.65s: 마무리 합장 반배 후 정자세
        let targetY = BASE_BODY_Y;
        let targetZ = 0;
        let targetRotX = 0.18;

        if (prostratePhase < 0.55) {
          targetY = BASE_BODY_Y - 0.02;
          targetZ = 0.04;
          targetRotX = 0.24;
        } else if (prostratePhase < 1.35) {
          const p = THREE.MathUtils.smoothstep((prostratePhase - 0.55) / 0.8, 0, 1);
          targetY = THREE.MathUtils.lerp(BASE_BODY_Y - 0.02, 0.28, p);
          targetZ = THREE.MathUtils.lerp(0.04, 0.06, p);
          targetRotX = THREE.MathUtils.lerp(0.24, 1.32, p);
        } else if (prostratePhase < 2.35) {
          targetY = 0.28;
          targetZ = 0.06;
          targetRotX = 1.35;
        } else if (prostratePhase < 3.15) {
          const p = THREE.MathUtils.smoothstep((prostratePhase - 2.35) / 0.8, 0, 1);
          targetY = THREE.MathUtils.lerp(0.28, BASE_BODY_Y - 0.02, p);
          targetZ = THREE.MathUtils.lerp(0.06, 0.04, p);
          targetRotX = THREE.MathUtils.lerp(1.35, 0.24, p);
        } else {
          const p = THREE.MathUtils.smoothstep((prostratePhase - 3.15) / 0.5, 0, 1);
          targetY = THREE.MathUtils.lerp(BASE_BODY_Y - 0.02, BASE_BODY_Y, p);
          targetZ = THREE.MathUtils.lerp(0.04, 0, p);
          targetRotX = THREE.MathUtils.lerp(0.24, 0, p);
        }

        bodyRef.current.position.y = THREE.MathUtils.lerp(bodyRef.current.position.y, targetY, delta * 14);
        bodyRef.current.position.z = THREE.MathUtils.lerp(bodyRef.current.position.z, targetZ, delta * 14);
        bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, targetRotX, delta * 14);
      } else if (sharedControls.sit) {
        // 큰 나무 둥치 윗면(y≈0.45) 위에 승복 하단이 겹치지 않게 포근히 걸터앉은 자세
        const breathe = Math.sin(time * 2.2) * 0.008;
        bodyRef.current.position.y = THREE.MathUtils.lerp(bodyRef.current.position.y, 0.73 + breathe, delta * 10);
        bodyRef.current.position.z = THREE.MathUtils.lerp(bodyRef.current.position.z, 0.02, delta * 10);
        bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, -0.02, delta * 10);
      } else if (sharedControls.meditate) {
        // 결가부좌(가부좌) 좌선: 좌복 위에서는 방석 높이(+0.07m)에 맞춰 폭신하게 안착
        const breathe = Math.sin(time * 1.8) * 0.008;
        const sitTargetY = (onCushionRef.current ? 0.42 : 0.35) + breathe;
        bodyRef.current.position.y = THREE.MathUtils.lerp(bodyRef.current.position.y, sitTargetY, delta * 8);
        bodyRef.current.position.z = THREE.MathUtils.lerp(bodyRef.current.position.z, 0, delta * 8);
        bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, 0, delta * 8);
      } else if (isAutoWalking) {
        // 탑돌이 중: 경건하게 합장한 채 걸어가는 상체 바운스 및 살짝 숙인 자세
        const walkBounce = Math.abs(Math.sin(time * 9)) * 0.03;
        bodyRef.current.position.y = THREE.MathUtils.lerp(bodyRef.current.position.y, BASE_BODY_Y + walkBounce, delta * 12);
        bodyRef.current.position.z = THREE.MathUtils.lerp(bodyRef.current.position.z, 0.02, delta * 10);
        bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, 0.10, delta * 10);
      } else if (sharedControls.bow) {
        // 합장 반배: 하반신(다리)은 바닥에 그대로 서 있도록 두고, 허리를 기준으로 상반신만 앞으로 숙임
        bodyRef.current.position.y = THREE.MathUtils.lerp(bodyRef.current.position.y, BASE_BODY_Y - 0.03, delta * 10);
        bodyRef.current.position.z = THREE.MathUtils.lerp(bodyRef.current.position.z, 0.08, delta * 10);
        bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, 0.36, delta * 10);
      } else if (isMoving) {
        const walkBounce = Math.abs(Math.sin(time * 12)) * 0.04;
        bodyRef.current.position.y = THREE.MathUtils.lerp(bodyRef.current.position.y, BASE_BODY_Y + walkBounce, delta * 15);
        bodyRef.current.position.z = THREE.MathUtils.lerp(bodyRef.current.position.z, 0, delta * 10);
        bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, 0.06, delta * 10);
      } else {
        const breathe = Math.sin(time * 2.5) * 0.015;
        bodyRef.current.position.y = THREE.MathUtils.lerp(bodyRef.current.position.y, BASE_BODY_Y + breathe, delta * 5);
        bodyRef.current.position.z = THREE.MathUtils.lerp(bodyRef.current.position.z, 0, delta * 10);
        bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, 0, delta * 8);
      }
    }

    // 팔 및 손바닥 관절 애니메이션 (걷기, 서있기, 합장, 오체투지 큰절/접족례, 좌선)
    if (
      leftArmRef.current &&
      rightArmRef.current &&
      leftForearmRef.current &&
      rightForearmRef.current &&
      leftHandRef.current &&
      rightHandRef.current
    ) {
      const k = Math.min(1, delta * 14);
      const lerpRot = (obj: THREE.Group, tx: number, ty: number, tz: number) => {
        obj.rotation.x = THREE.MathUtils.lerp(obj.rotation.x, tx, k);
        obj.rotation.y = THREE.MathUtils.lerp(obj.rotation.y, ty, k);
        obj.rotation.z = THREE.MathUtils.lerp(obj.rotation.z, tz, k);
      };
      const lerpPos = (obj: THREE.Group, tx: number, ty: number, tz: number) => {
        obj.position.x = THREE.MathUtils.lerp(obj.position.x, tx, k);
        obj.position.y = THREE.MathUtils.lerp(obj.position.y, ty, k);
        obj.position.z = THREE.MathUtils.lerp(obj.position.z, tz, k);
      };

      if (prostratePhase >= 0) {
        if (prostratePhase < 0.75 || prostratePhase > 2.95) {
          // 서서 시작/마무리할 때: 가슴 앞 합장
          lerpPos(leftArmRef.current, -0.20, 0.18, 0.06);
          lerpPos(rightArmRef.current, 0.20, 0.18, 0.06);
          lerpRot(leftArmRef.current, -0.75, 0, 0.28);
          lerpRot(rightArmRef.current, -0.75, 0, -0.28);
          lerpRot(leftForearmRef.current, -1.35, 0, 0.92);
          lerpRot(rightForearmRef.current, -1.35, 0, -0.92);
          lerpRot(leftHandRef.current, -0.255, 0.714, -0.786);
          lerpRot(rightHandRef.current, -0.255, -0.714, 0.786);
        } else if (prostratePhase >= 1.55 && prostratePhase <= 2.25) {
          // 엎드린 상태에서 두 손바닥을 하늘로 향하여 받드는 접족례(接足禮)
          lerpPos(leftArmRef.current, -0.20, 0.18, 0.06);
          lerpPos(rightArmRef.current, 0.20, 0.18, 0.06);
          lerpRot(leftArmRef.current, -1.45, 0, -0.08);
          lerpRot(rightArmRef.current, -1.45, 0, 0.08);
          lerpRot(leftForearmRef.current, -0.85, 0, 0.12);
          lerpRot(rightForearmRef.current, -0.85, 0, -0.12);
          lerpRot(leftHandRef.current, -0.35, 0, -1.35);
          lerpRot(rightHandRef.current, -0.35, 0, 1.35);
        } else {
          // 바닥을 짚고 엎드리거나 일어서는 중
          lerpPos(leftArmRef.current, -0.20, 0.18, 0.06);
          lerpPos(rightArmRef.current, 0.20, 0.18, 0.06);
          lerpRot(leftArmRef.current, -1.38, 0, -0.05);
          lerpRot(rightArmRef.current, -1.38, 0, 0.05);
          lerpRot(leftForearmRef.current, -0.45, 0, 0.18);
          lerpRot(rightForearmRef.current, -0.45, 0, -0.18);
          lerpRot(leftHandRef.current, 0.2, 0, 0);
          lerpRot(rightHandRef.current, 0.2, 0, 0);
        }
      } else if (sharedControls.bow) {
        // 합장(合掌): 양팔을 가슴 앞으로 모아 팔꿈치를 굽히고 두 손바닥이 서로 마주 닿게 함
        lerpPos(leftArmRef.current, -0.20, 0.18, 0.06);
        lerpPos(rightArmRef.current, 0.20, 0.18, 0.06);
        lerpRot(leftArmRef.current, -0.75, 0, 0.28);
        lerpRot(rightArmRef.current, -0.75, 0, -0.28);
        lerpRot(leftForearmRef.current, -1.35, 0, 0.92);
        lerpRot(rightForearmRef.current, -1.35, 0, -0.92);
        lerpRot(leftHandRef.current, -0.255, 0.714, -0.786);
        lerpRot(rightHandRef.current, -0.255, -0.714, 0.786);
      } else if (sharedControls.sit) {
        // 의자에 앉아 모닥불 온기를 쬐듯 두 손을 앞으로 편안히 모음
        lerpPos(leftArmRef.current, -0.21, 0.19, 0.03);
        lerpPos(rightArmRef.current, 0.21, 0.19, 0.03);
        lerpRot(leftArmRef.current, -0.44, 0, -0.08);
        lerpRot(rightArmRef.current, -0.44, 0, 0.08);
        lerpRot(leftForearmRef.current, -0.82, 0, 0.35);
        lerpRot(rightForearmRef.current, -0.82, 0, -0.35);
        lerpRot(leftHandRef.current, -0.1, 0, 0);
        lerpRot(rightHandRef.current, -0.1, 0, 0);
      } else if (sharedControls.meditate) {
        // 좌선(명상): 아랫배 단전 앞에 두 손을 가지런히 포개어 모음 (선정인)
        lerpPos(leftArmRef.current, -0.21, 0.19, 0.03);
        lerpPos(rightArmRef.current, 0.21, 0.19, 0.03);
        lerpRot(leftArmRef.current, -0.35, 0, -0.05);
        lerpRot(rightArmRef.current, -0.35, 0, 0.05);
        lerpRot(leftForearmRef.current, -0.95, 0, 0.85);
        lerpRot(rightForearmRef.current, -0.95, 0, -0.85);
        lerpRot(leftHandRef.current, 0, 0, -0.4);
        lerpRot(rightHandRef.current, 0, 0, 0.4);
      } else if (isMoving) {
        // 걷기: 몸통 바깥쪽으로 팔이 선명하게 보이도록 각도(-0.22 / +0.22)를 유지하며 앞뒤로 흔듦
        const armSwing = Math.sin(time * 12) * 0.55;
        lerpPos(leftArmRef.current, -0.22, 0.19, 0.02);
        lerpPos(rightArmRef.current, 0.22, 0.19, 0.02);
        lerpRot(leftArmRef.current, armSwing - 0.08, 0, -0.22);
        lerpRot(rightArmRef.current, -armSwing - 0.08, 0, 0.22);
        lerpRot(leftForearmRef.current, -0.28, 0, 0.06);
        lerpRot(rightForearmRef.current, -0.28, 0, -0.06);
        lerpRot(leftHandRef.current, 0, 0, 0);
        lerpRot(rightHandRef.current, 0, 0, 0);
      } else {
        // 서있기(대기): 몸통에 묻히지 않고 양옆으로 팔과 손이 또렷이 보이도록 자연스럽게 내림
        const breatheSwing = Math.sin(time * 2) * 0.03;
        lerpPos(leftArmRef.current, -0.22, 0.19, 0.02);
        lerpPos(rightArmRef.current, 0.22, 0.19, 0.02);
        lerpRot(leftArmRef.current, -0.08 + breatheSwing, 0, -0.22);
        lerpRot(rightArmRef.current, -0.08 - breatheSwing, 0, 0.22);
        lerpRot(leftForearmRef.current, -0.18, 0, 0.05);
        lerpRot(rightForearmRef.current, -0.18, 0, -0.05);
        lerpRot(leftHandRef.current, 0, 0, 0);
        lerpRot(rightHandRef.current, 0, 0, 0);
      }
    }

    // 다리 걷기, 결가부좌(가부좌) 좌선, 무릎 꿇고 발끝을 바닥에 붙인 절하기 애니메이션
    const isLotusPose = !!(sharedControls.meditate && prostratePhase < 0 && !sharedControls.sit);
    if (lotusLegsRef.current) {
      lotusLegsRef.current.visible = isLotusPose;
    }
    if (leftLegRef.current && rightLegRef.current) {
      leftLegRef.current.visible = !isLotusPose;
      rightLegRef.current.visible = !isLotusPose;

      if (prostratePhase >= 0) {
        // 상체가 앞으로 숙여질 때 다리가 뒤로 허공에 들리지 않도록 bodyRef.rotation.x를 역보정하면서,
        // 무릎은 앞쪽 바닥에 꿇고 정강이와 발끝은 뒤쪽 바닥에 가지런히 붙이는 자세
        const bodyTilt = bodyRef.current ? bodyRef.current.rotation.x : 0;
        let kneelRatio = 0;
        if (prostratePhase >= 0.55 && prostratePhase < 1.35) {
          kneelRatio = THREE.MathUtils.smoothstep((prostratePhase - 0.55) / 0.8, 0, 1);
        } else if (prostratePhase >= 1.35 && prostratePhase < 2.35) {
          kneelRatio = 1.0;
        } else if (prostratePhase >= 2.35 && prostratePhase < 3.15) {
          kneelRatio = 1.0 - THREE.MathUtils.smoothstep((prostratePhase - 2.35) / 0.8, 0, 1);
        }

        // 월드 기준 정강이가 바닥과 거의 평행(약 1.38 rad)이 되어 무릎은 앞바닥에, 발끝은 뒷바닥에 닿도록 설정
        const worldLegRotX = kneelRatio * 1.38;
        const localLegRotX = worldLegRotX - bodyTilt;
        const legY = THREE.MathUtils.lerp(-0.25, -0.04, kneelRatio);
        const legZ = THREE.MathUtils.lerp(0, -0.18, kneelRatio);

        leftLegRef.current.position.set(-0.11, legY, legZ);
        rightLegRef.current.position.set(0.11, legY, legZ);
        leftLegRef.current.rotation.set(localLegRotX, 0, 0);
        rightLegRef.current.rotation.set(localLegRotX, 0, 0);
      } else if (sharedControls.sit) {
        // 나무 둥치 앞면 바깥쪽으로 두 다리가 겹치지 않고 가지런히 내려온 앉은 자세
        leftLegRef.current.position.set(-0.12, -0.23, 0.24);
        rightLegRef.current.position.set(0.12, -0.23, 0.24);
        leftLegRef.current.rotation.set(-0.48, 0, 0);
        rightLegRef.current.rotation.set(-0.48, 0, 0);
      } else if (sharedControls.meditate) {
        // 가부좌 / 책상다리(결가부좌): 양 무릎을 바깥쪽으로 벌리고 발목을 안쪽으로 교차하여 바닥에 평평하게 포갬
        leftLegRef.current.position.set(-0.18, -0.22, 0.10);
        rightLegRef.current.position.set(0.18, -0.22, 0.14);
        leftLegRef.current.rotation.set(-1.35, -0.35, -1.25);
        rightLegRef.current.rotation.set(-1.35, 0.35, 1.25);
      } else if (sharedControls.bow && !isAutoWalking) {
        // 제자리 합장 중일 때: 상반신(bodyRef)이 앞으로 기울어져도 하반신(두 다리와 발)은 제자리에 수직으로 곧게 서 있도록 역보정
        const bowTilt = bodyRef.current ? bodyRef.current.rotation.x : 0.36;
        const legZOffset = -Math.sin(bowTilt) * 0.22;
        const legYOffset = -0.25 + (1 - Math.cos(bowTilt)) * 0.15;
        leftLegRef.current.position.set(-0.11, legYOffset, legZOffset);
        rightLegRef.current.position.set(0.11, legYOffset, legZOffset);
        leftLegRef.current.rotation.set(-bowTilt, 0, 0);
        rightLegRef.current.rotation.set(-bowTilt, 0, 0);
      } else if (isMoving) {
        const walkPhase = time * 12;
        const legSwing = Math.sin(walkPhase) * 0.65;
        const leftLift = Math.max(0, -Math.sin(walkPhase)) * 0.06;
        const rightLift = Math.max(0, Math.sin(walkPhase)) * 0.06;

        leftLegRef.current.position.set(-0.11, -0.25 + leftLift, 0);
        leftLegRef.current.rotation.set(-legSwing, 0, 0);

        rightLegRef.current.position.set(0.11, -0.25 + rightLift, 0);
        rightLegRef.current.rotation.set(legSwing, 0, 0);
      } else {
        leftLegRef.current.position.set(-0.11, -0.25, 0);
        rightLegRef.current.position.set(0.11, -0.25, 0);
        leftLegRef.current.rotation.set(0, 0, 0);
        rightLegRef.current.rotation.set(0, 0, 0);
      }
    }

    // 귀여운 눈 깜빡임 및 합장/좌선/절하기 시 평온한 반달 눈웃음 표정 전환
    if (openEyesRef.current && closedEyesRef.current) {
      const blinkCycle = time % 3.8;
      const isBlinking = blinkCycle > 3.64;
      const showClosedSmileEyes =
        !!sharedControls.meditate || !!sharedControls.bow || !!sharedControls.prostrate || isBlinking;
      openEyesRef.current.visible = !showClosedSmileEyes;
      closedEyesRef.current.visible = showClosedSmileEyes;
    }

    // 5. 3인칭 추적 카메라 (캐릭터 가까이로 거리를 좁혀 사이에 물체가 끼어들지 않도록 최적화)
    const aspect = size.width / Math.max(1, size.height);
    const isPortrait = aspect < 0.85;
    const targetFov = isPortrait ? Math.min(64, 52 + (0.85 - aspect) * 30) : 52;
    if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - targetFov) > 0.15) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, delta * 8));
      camera.updateProjectionMatrix();
    }

    const camDistance = isPortrait ? 3.05 : 2.65;
    let targetCamX = position.current.x + Math.sin(camAngleX.current) * Math.cos(camAngleY.current) * camDistance;
    let targetCamY = position.current.y + Math.sin(camAngleY.current) * camDistance + 0.96;
    let targetCamZ = position.current.z + Math.cos(camAngleX.current) * Math.cos(camAngleY.current) * camDistance;
    let targetLookX = position.current.x;
    let targetLookY = position.current.y + 0.82;
    let targetLookZ = position.current.z;

    // 법당 내부에 있을 때 카메라가 벽 바깥으로 빠져 벽이 시야를 가리지 않도록 실내 경계 내로 부드럽게 제한
    const isPlayerInHall =
      Math.abs(position.current.x) <= 6.6 && position.current.z >= -6.6 && position.current.z <= 6.1;
    if (isPlayerInHall) {
      targetCamX = Math.max(-6.25, Math.min(6.25, targetCamX));
      targetCamZ = Math.max(-6.3, targetCamZ);
      if (Math.abs(targetCamX) > 1.7) {
        targetCamZ = Math.min(5.95, targetCamZ);
      }
    }

    // 모닥불 종이 태우기 시네마틱 앵글: 종이 글자 클로즈업(0~2.7s) -> 모닥불 위 타는 모습 하이앵글 클로즈업(2.7~6.5s)
    if (isDragging.current) {
      burnCinematicElapsedRef.current = -1;
    } else if (burnCinematicElapsedRef.current >= 0) {
      burnCinematicElapsedRef.current += delta;
      const bt = burnCinematicElapsedRef.current;

      if (bt >= 6.5 || !sharedControls.sit) {
        burnCinematicElapsedRef.current = -1;
      } else {
        const seat = activeSeatRef.current;
        const rot = seat ? seat.facingRot : currentRotation.current;
        const fwdX = Math.sin(rot);
        const fwdZ = Math.cos(rot);
        const rightX = -Math.cos(rot);
        const rightZ = Math.sin(rot);

        // 1단계 앵글: 캐릭터 오른쪽 어깨너머에서 종이 앞면 글자를 가림 없이 선명하게 비춤
        const showX = position.current.x + fwdX * 0.78;
        const showY = 1.18;
        const showZ = position.current.z + fwdZ * 0.78;
        const cam1X = position.current.x - fwdX * 1.15 + rightX * 0.92;
        const cam1Y = 1.48;
        const cam1Z = position.current.z - fwdZ * 1.15 + rightZ * 0.92;
        const look1X = THREE.MathUtils.lerp(showX, CAMPFIRE_CENTER_X, 0.14);
        const look1Y = 1.10;
        const look1Z = THREE.MathUtils.lerp(showZ, CAMPFIRE_CENTER_Z, 0.14);

        // 2단계 앵글: 모닥불 바로 위를 비스듬히 내려다보며 종이가 불붙어 타 사라지는 모습을 선명하게 클로즈업
        const cam2X = CAMPFIRE_CENTER_X - fwdX * 1.65 + rightX * 0.55;
        const cam2Y = 1.88;
        const cam2Z = CAMPFIRE_CENTER_Z - fwdZ * 1.65 + rightZ * 0.55;
        const look2X = CAMPFIRE_CENTER_X;
        const look2Y = 0.44;
        const look2Z = CAMPFIRE_CENTER_Z;

        // 2.6초 ~ 4.1초 사이에 1단계(글자 보기) -> 2단계(불타는 모습 클로즈업)로 부드럽게 전환
        const blend = THREE.MathUtils.smoothstep((bt - 2.6) / 1.5, 0, 1);
        targetCamX = THREE.MathUtils.lerp(cam1X, cam2X, blend);
        targetCamY = THREE.MathUtils.lerp(cam1Y, cam2Y, blend);
        targetCamZ = THREE.MathUtils.lerp(cam1Z, cam2Z, blend);
        targetLookX = THREE.MathUtils.lerp(look1X, look2X, blend);
        targetLookY = THREE.MathUtils.lerp(look1Y, look2Y, blend);
        targetLookZ = THREE.MathUtils.lerp(look1Z, look2Z, blend);
      }
    }

    const camLerpRate = burnCinematicElapsedRef.current >= 0 ? 4.8 : 8.0;
    camera.position.lerp(new THREE.Vector3(targetCamX, targetCamY, targetCamZ), Math.min(1, delta * camLerpRate));
    camLookAtCurrentRef.current.lerp(
      new THREE.Vector3(targetLookX, targetLookY, targetLookZ),
      Math.min(1, delta * (burnCinematicElapsedRef.current >= 0 ? 5.5 : 10.0))
    );
    camera.lookAt(camLookAtCurrentRef.current);

    // 6. 멀티플레이어 위치 및 상태 실시간 브로드캐스트
    multiplayer.broadcastState({
      x: position.current.x,
      y: position.current.y,
      z: position.current.z,
      rot: currentRotation.current,
      meditate: !!sharedControls.meditate,
      bow: !!sharedControls.bow,
      prostrate: !!sharedControls.prostrate,
      sit: !!sharedControls.sit,
      isMoving,
    });
  });

  return (
    <group ref={group} position={[0, 0, 34.5]} rotation={[0, Math.PI, 0]}>
      {/* 좌복 위에 올라섰을 때만 나타나는 '절하기' 버튼 (절하기 및 자동 둘러보기 중에는 표시 숨김) */}
      {isOnCushion && !isProstrating && !isTouring && (
        <Html position={[0, 1.64, 0]} center>
          <div style={{ pointerEvents: 'auto' }}>
            <button
              onClick={handleStartProstrate}
              style={{
                padding: '7px 18px',
                borderRadius: 22,
                background: 'linear-gradient(135deg, #991b1b 0%, #450a0a 100%)',
                color: '#fef3c7',
                border: '1.5px solid #f59e0b',
                boxShadow: '0 4px 14px rgba(0,0,0,0.38), 0 0 10px rgba(245, 158, 11, 0.3)',
                fontSize: 13,
                fontWeight: 700,
                fontFamily: "'Noto Serif KR', serif",
                letterSpacing: 1,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span>🙇</span>
              <span>절하기</span>
            </button>
          </div>
        </Html>
      )}

      {/* 반가사유상 3m 이내에 접근했을 때 나타나는 '탑돌이' 버튼 (탑돌이 및 자동 둘러보기 중에는 숨김) */}
      {isNearMaitreya && !isTapdori && !isTouring && (
        <Html position={[0, 1.64, 0]} center>
          <div style={{ pointerEvents: 'auto' }}>
            <button
              onClick={handleStartTapdori}
              style={{
                padding: '8px 20px',
                borderRadius: 22,
                background: 'linear-gradient(135deg, #78350f 0%, #451a03 100%)',
                color: '#fef3c7',
                border: '1.5px solid #f59e0b',
                boxShadow: '0 4px 16px rgba(0,0,0,0.4), 0 0 12px rgba(245, 158, 11, 0.35)',
                fontSize: 14,
                fontWeight: 700,
                fontFamily: "'Noto Serif KR', serif",
                letterSpacing: 1.2,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                display: 'flex',
                alignItems: 'center',
                gap: 7,
              }}
            >
              <span>🙏</span>
              <span>탑돌이</span>
            </button>
          </div>
        </Html>
      )}

      {/* 모닥불 주변 의자 6개 근처에 다가가면 '앉기' / 앉아 있을 때는 '일어나기' 버튼 표시 */}
      {nearbySeat && !isSitting && !isTouring && (
        <Html position={[0, 1.64, 0]} center>
          <div style={{ pointerEvents: 'auto' }}>
            <button
              onClick={handleSitOnChair}
              style={{
                padding: '7px 18px',
                borderRadius: 22,
                background: 'linear-gradient(135deg, #9a3412 0%, #431407 100%)',
                color: '#fef3c7',
                border: '1.5px solid #f59e0b',
                boxShadow: '0 4px 14px rgba(0,0,0,0.38), 0 0 10px rgba(245, 158, 11, 0.3)',
                fontSize: 13,
                fontWeight: 700,
                fontFamily: "'Noto Serif KR', serif",
                letterSpacing: 1,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span>🪑</span>
              <span>앉기</span>
            </button>
          </div>
        </Html>
      )}

      {isSitting && (
        <Html position={[0, 1.68, 0]} center>
          <div
            style={{
              pointerEvents: 'auto',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexWrap: 'wrap',
              gap: 7,
              maxWidth: '88vw',
            }}
          >
            <button
              onClick={(e) => handleBurnEmotionTissue('짜증', e)}
              style={{
                padding: '8px 16px',
                borderRadius: 22,
                background: 'linear-gradient(135deg, #b91c1c 0%, #7c2d12 100%)',
                color: '#fef3c7',
                border: '1.5px solid #f59e0b',
                boxShadow: '0 4px 16px rgba(185, 28, 28, 0.42), 0 0 12px rgba(245, 158, 11, 0.35)',
                fontSize: 14,
                fontWeight: 700,
                fontFamily: "'Noto Serif KR', serif",
                letterSpacing: 1.5,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <span>🔥</span>
              <span>짜증</span>
            </button>
            <button
              onClick={(e) => handleBurnEmotionTissue('자책', e)}
              style={{
                padding: '8px 16px',
                borderRadius: 22,
                background: 'linear-gradient(135deg, #4338ca 0%, #312e81 100%)',
                color: '#fef3c7',
                border: '1.5px solid #a5b4fc',
                boxShadow: '0 4px 16px rgba(67, 56, 202, 0.42), 0 0 12px rgba(165, 180, 252, 0.32)',
                fontSize: 14,
                fontWeight: 700,
                fontFamily: "'Noto Serif KR', serif",
                letterSpacing: 1.5,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <span>🔥</span>
              <span>자책</span>
            </button>
            <button
              onClick={handleStandUpChair}
              style={{
                padding: '7px 14px',
                borderRadius: 20,
                backgroundColor: 'rgba(28, 25, 23, 0.78)',
                backdropFilter: 'blur(4px)',
                color: '#e7e5e4',
                border: '1px solid rgba(255, 255, 255, 0.3)',
                boxShadow: '0 3px 10px rgba(0,0,0,0.3)',
                fontSize: 12,
                fontWeight: 600,
                fontFamily: "'Noto Serif KR', serif",
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              일어나기
            </button>
          </div>
        </Html>
      )}

      {/* 머리 위 내 호칭 명찰 (가까워진 카메라 거리에 맞춰 균형 있게 조정) */}
      <Html position={[0, 1.26, 0]} center distanceFactor={3.4}>
        <div
          style={{
            backgroundColor: 'rgba(15, 23, 42, 0.72)',
            backdropFilter: 'blur(4px)',
            color: '#f8fafc',
            padding: '4px 10px',
            borderRadius: 9,
            fontSize: 14,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
            border: '1px solid rgba(255, 255, 255, 0.25)',
            boxShadow: '0 2px 6px rgba(0,0,0,0.28)',
            lineHeight: 1.25,
          }}
        >
          {nickname}
        </div>
      </Html>

      {/* 발밑 바닥 그림자 원판 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[0.38, 24]} />
        <meshBasicMaterial color="#000000" opacity={0.3} transparent depthWrite={false} />
      </mesh>

      {/* 명상 중 은은한 오라 링 */}
      {sharedControls.meditate && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
          <ringGeometry args={[0.55, 0.8, 32]} />
          <meshBasicMaterial color="#ffeaa7" opacity={0.4} transparent side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* 캐릭터 본체 (볼살이 통통하고 표정이 살아있는 귀여운 꼬마 동자승) */}
      <group ref={bodyRef} position={[0, BASE_BODY_Y, 0]}>
        {/* 1. 통통하고 귀여운 동자승 두상 (볼 쪽이 살짝 통통한 아기 비율) */}
        <mesh position={[0, 0.38, 0]} scale={[1.05, 0.98, 1.02]} castShadow>
          <sphereGeometry args={[0.245, 32, 32]} />
          <meshStandardMaterial color="#ffe0bd" roughness={0.62} />
        </mesh>

        {/* 2. 동글동글한 양쪽 귀 & 발그레한 귓속 */}
        <group position={[-0.25, 0.365, -0.01]} rotation={[0, 0, -0.18]}>
          <mesh castShadow>
            <sphereGeometry args={[0.048, 14, 14]} />
            <meshStandardMaterial color="#ffe0bd" roughness={0.65} />
          </mesh>
          <mesh position={[-0.012, 0, 0.022]}>
            <sphereGeometry args={[0.025, 10, 10]} />
            <meshBasicMaterial color="#fda4af" transparent opacity={0.6} />
          </mesh>
        </group>
        <group position={[0.25, 0.365, -0.01]} rotation={[0, 0, 0.18]}>
          <mesh castShadow>
            <sphereGeometry args={[0.048, 14, 14]} />
            <meshStandardMaterial color="#ffe0bd" roughness={0.65} />
          </mesh>
          <mesh position={[0.012, 0, 0.022]}>
            <sphereGeometry args={[0.025, 10, 10]} />
            <meshBasicMaterial color="#fda4af" transparent opacity={0.6} />
          </mesh>
        </group>

        {/* 3. 순하고 귀여운 동글 눈썹 */}
        <mesh position={[-0.082, 0.432, 0.228]} rotation={[0, -0.22, 0.12]}>
          <capsuleGeometry args={[0.007, 0.032, 6, 10]} />
          <meshBasicMaterial color="#5c4033" />
        </mesh>
        <mesh position={[0.082, 0.432, 0.228]} rotation={[0, 0.22, -0.12]}>
          <capsuleGeometry args={[0.007, 0.032, 6, 10]} />
          <meshBasicMaterial color="#5c4033" />
        </mesh>

        {/* 4-A. 평소 초롱초롱하게 반짝이는 큰 눈망울 (하이라이트 2개 포함) */}
        <group ref={openEyesRef}>
          {/* 왼쪽 눈동자 */}
          <group position={[-0.082, 0.375, 0.232]} rotation={[0, -0.22, 0]}>
            <mesh scale={[1.0, 1.12, 0.55]}>
              <sphereGeometry args={[0.029, 16, 16]} />
              <meshBasicMaterial color="#1e1b18" />
            </mesh>
            {/* 큰 별빛 하이라이트 */}
            <mesh position={[-0.009, 0.011, 0.014]}>
              <sphereGeometry args={[0.0095, 10, 10]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
            {/* 작은 보조 하이라이트 */}
            <mesh position={[0.009, -0.010, 0.014]}>
              <sphereGeometry args={[0.0048, 8, 8]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
          </group>

          {/* 오른쪽 눈동자 */}
          <group position={[0.082, 0.375, 0.232]} rotation={[0, 0.22, 0]}>
            <mesh scale={[1.0, 1.12, 0.55]}>
              <sphereGeometry args={[0.029, 16, 16]} />
              <meshBasicMaterial color="#1e1b18" />
            </mesh>
            {/* 큰 별빛 하이라이트 */}
            <mesh position={[-0.009, 0.011, 0.014]}>
              <sphereGeometry args={[0.0095, 10, 10]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
            {/* 작은 보조 하이라이트 */}
            <mesh position={[0.009, -0.010, 0.014]}>
              <sphereGeometry args={[0.0048, 8, 8]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
          </group>
        </group>

        {/* 4-B. 눈 깜빡이거나 합장/좌선할 때 방긋 웃는 반달 눈웃음 (⌒ ⌒) */}
        <group ref={closedEyesRef} visible={false}>
          <mesh position={[-0.082, 0.368, 0.236]} rotation={[-0.1, -0.22, 0.05]}>
            <torusGeometry args={[0.024, 0.0055, 10, 20, Math.PI]} />
            <meshBasicMaterial color="#292524" />
          </mesh>
          <mesh position={[0.082, 0.368, 0.236]} rotation={[-0.1, 0.22, -0.05]}>
            <torusGeometry args={[0.024, 0.0055, 10, 20, Math.PI]} />
            <meshBasicMaterial color="#292524" />
          </mesh>
        </group>

        {/* 5. 앙증맞은 아기 코 */}
        <mesh position={[0, 0.352, 0.248]} scale={[1.2, 0.85, 0.7]}>
          <sphereGeometry args={[0.012, 10, 10]} />
          <meshStandardMaterial color="#f5b895" roughness={0.6} />
        </mesh>

        {/* 6. 방긋 웃는 귀여운 아기 미소 입매 (◡) */}
        <mesh position={[0, 0.328, 0.241]} rotation={[0.18, 0, Math.PI]}>
          <torusGeometry args={[0.025, 0.006, 10, 24, Math.PI]} />
          <meshBasicMaterial color="#be123c" />
        </mesh>

        {/* 7. 발그레한 복숭아빛 통통 볼터치 */}
        <mesh position={[-0.135, 0.340, 0.208]} rotation={[0.08, -0.45, 0]} scale={[1.35, 0.85, 0.4]}>
          <sphereGeometry args={[0.032, 14, 14]} />
          <meshBasicMaterial color="#fb7185" transparent opacity={0.55} />
        </mesh>
        <mesh position={[0.135, 0.340, 0.208]} rotation={[0.08, 0.45, 0]} scale={[1.35, 0.85, 0.4]}>
          <sphereGeometry args={[0.032, 14, 14]} />
          <meshBasicMaterial color="#fb7185" transparent opacity={0.55} />
        </mesh>

        {/* 5. 승복 몸통 (도포 / 가사 - 양옆 팔이 또렷하게 드러나도록 단정한 핏) */}
        <mesh position={[0, 0.02, 0]} castShadow>
          <cylinderGeometry args={[0.16, 0.24, 0.50, 20]} />
          <meshStandardMaterial color="#d5d0c8" roughness={0.85} />
        </mesh>

        {/* 6. 붉은 가사 띠 */}
        <mesh position={[0, 0.04, 0.02]} rotation={[0, 0, -0.45]}>
          <torusGeometry args={[0.20, 0.04, 12, 24, Math.PI * 1.3]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.8} />
        </mesh>

        {/* 7. 단주 / 염주 */}
        <mesh position={[0, 0.18, 0.13]} rotation={[0.4, 0, 0]}>
          <torusGeometry args={[0.11, 0.018, 12, 20]} />
          <meshStandardMaterial color="#78350f" roughness={0.6} />
        </mesh>

        {/* 8. 왼팔 (어깨 -> 상완 -> 팔꿈치 -> 전완/소매 -> 손목/손바닥) */}
        <group ref={leftArmRef} position={[-0.22, 0.19, 0.02]} rotation={[-0.08, 0, -0.22]}>
          {/* 어깨 둥근 연결부 */}
          <mesh position={[0, 0, 0]} castShadow>
            <sphereGeometry args={[0.056, 12, 12]} />
            <meshStandardMaterial color="#b8b0a8" roughness={0.85} />
          </mesh>
          {/* 상완 소매 */}
          <mesh position={[0, -0.085, 0]} castShadow>
            <cylinderGeometry args={[0.054, 0.062, 0.17, 12]} />
            <meshStandardMaterial color="#b8b0a8" roughness={0.85} />
          </mesh>
          {/* 팔꿈치 및 전완(아랫팔) */}
          <group ref={leftForearmRef} position={[0, -0.17, 0]} rotation={[-0.18, 0, 0.05]}>
            <mesh position={[0, 0, 0]}>
              <sphereGeometry args={[0.056, 10, 10]} />
              <meshStandardMaterial color="#b8b0a8" roughness={0.85} />
            </mesh>
            <mesh position={[0, -0.08, 0]} castShadow>
              <cylinderGeometry args={[0.058, 0.052, 0.16, 12]} />
              <meshStandardMaterial color="#b8b0a8" roughness={0.85} />
            </mesh>
            {/* 흰색 소매 동정 (끝단) */}
            <mesh position={[0, -0.16, 0]}>
              <cylinderGeometry args={[0.054, 0.054, 0.024, 12]} />
              <meshStandardMaterial color="#ffffff" roughness={0.6} />
            </mesh>
            {/* 왼손 (안쪽 +X면이 평평한 손바닥, 합장 시 오른손바닥과 정면으로 마주 닿음) */}
            <group ref={leftHandRef} position={[0, -0.17, 0]}>
              {/* 손바닥 본체 */}
              <mesh position={[0, -0.038, 0]} castShadow>
                <boxGeometry args={[0.026, 0.062, 0.052]} />
                <meshStandardMaterial color="#fed7aa" roughness={0.65} />
              </mesh>
              {/* 가지런히 모은 손가락 끝 (둥근 아치) */}
              <mesh position={[0, -0.070, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
                <cylinderGeometry args={[0.026, 0.026, 0.026, 12]} />
                <meshStandardMaterial color="#fed7aa" roughness={0.65} />
              </mesh>
              {/* 엄지손가락 */}
              <mesh position={[0.004, -0.030, 0.028]} rotation={[0.3, 0, 0]}>
                <sphereGeometry args={[0.013, 8, 8]} />
                <meshStandardMaterial color="#fed7aa" roughness={0.65} />
              </mesh>
            </group>
          </group>
        </group>

        {/* 9. 오른팔 (어깨 -> 상완 -> 팔꿈치 -> 전완/소매 -> 손목/손바닥) */}
        <group ref={rightArmRef} position={[0.22, 0.19, 0.02]} rotation={[-0.08, 0, 0.22]}>
          {/* 어깨 둥근 연결부 */}
          <mesh position={[0, 0, 0]} castShadow>
            <sphereGeometry args={[0.056, 12, 12]} />
            <meshStandardMaterial color="#b8b0a8" roughness={0.85} />
          </mesh>
          {/* 상완 소매 */}
          <mesh position={[0, -0.085, 0]} castShadow>
            <cylinderGeometry args={[0.054, 0.062, 0.17, 12]} />
            <meshStandardMaterial color="#b8b0a8" roughness={0.85} />
          </mesh>
          {/* 팔꿈치 및 전완(아랫팔) */}
          <group ref={rightForearmRef} position={[0, -0.17, 0]} rotation={[-0.18, 0, -0.05]}>
            <mesh position={[0, 0, 0]}>
              <sphereGeometry args={[0.056, 10, 10]} />
              <meshStandardMaterial color="#b8b0a8" roughness={0.85} />
            </mesh>
            <mesh position={[0, -0.08, 0]} castShadow>
              <cylinderGeometry args={[0.058, 0.052, 0.16, 12]} />
              <meshStandardMaterial color="#b8b0a8" roughness={0.85} />
            </mesh>
            {/* 흰색 소매 동정 (끝단) */}
            <mesh position={[0, -0.16, 0]}>
              <cylinderGeometry args={[0.054, 0.054, 0.024, 12]} />
              <meshStandardMaterial color="#ffffff" roughness={0.6} />
            </mesh>
            {/* 오른손 (안쪽 -X면이 평평한 손바닥, 합장 시 왼손바닥과 정면으로 마주 닿음) */}
            <group ref={rightHandRef} position={[0, -0.17, 0]}>
              {/* 손바닥 본체 */}
              <mesh position={[0, -0.038, 0]} castShadow>
                <boxGeometry args={[0.026, 0.062, 0.052]} />
                <meshStandardMaterial color="#fed7aa" roughness={0.65} />
              </mesh>
              {/* 가지런히 모은 손가락 끝 (둥근 아치) */}
              <mesh position={[0, -0.070, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
                <cylinderGeometry args={[0.026, 0.026, 0.026, 12]} />
                <meshStandardMaterial color="#fed7aa" roughness={0.65} />
              </mesh>
              {/* 엄지손가락 */}
              <mesh position={[-0.004, -0.030, 0.028]} rotation={[0.3, 0, 0]}>
                <sphereGeometry args={[0.013, 8, 8]} />
                <meshStandardMaterial color="#fed7aa" roughness={0.65} />
              </mesh>
            </group>
          </group>
        </group>

        {/* 10. 왼다리 & 무릎 & 고무신 */}
        <group ref={leftLegRef} position={[-0.11, -0.25, 0]}>
          {/* 무릎 관절 둥근 연결부 */}
          <mesh position={[0, 0, 0]} castShadow>
            <sphereGeometry args={[0.068, 12, 12]} />
            <meshStandardMaterial color="#a8a29e" roughness={0.9} />
          </mesh>
          <mesh position={[0, -0.15, 0]} castShadow>
            <cylinderGeometry args={[0.065, 0.07, 0.30, 12]} />
            <meshStandardMaterial color="#a8a29e" roughness={0.9} />
          </mesh>
          <mesh position={[0, -0.36, 0.03]} castShadow>
            <boxGeometry args={[0.11, 0.08, 0.20]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.7} />
          </mesh>
          <mesh position={[0, -0.34, 0.13]}>
            <sphereGeometry args={[0.045, 10, 10]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.7} />
          </mesh>
        </group>

        {/* 11. 오른다리 & 무릎 & 고무신 */}
        <group ref={rightLegRef} position={[0.11, -0.25, 0]}>
          {/* 무릎 관절 둥근 연결부 */}
          <mesh position={[0, 0, 0]} castShadow>
            <sphereGeometry args={[0.068, 12, 12]} />
            <meshStandardMaterial color="#a8a29e" roughness={0.9} />
          </mesh>
          <mesh position={[0, -0.15, 0]} castShadow>
            <cylinderGeometry args={[0.065, 0.07, 0.30, 12]} />
            <meshStandardMaterial color="#a8a29e" roughness={0.9} />
          </mesh>
          <mesh position={[0, -0.36, 0.03]} castShadow>
            <boxGeometry args={[0.11, 0.08, 0.20]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.7} />
          </mesh>
          <mesh position={[0, -0.34, 0.13]}>
            <sphereGeometry args={[0.045, 10, 10]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.7} />
          </mesh>
        </group>

        {/* 12. 좌선 전용 결가부좌(가부좌) 하반신 조형: 양 무릎을 넓게 벌리고 양 발을 반대편 허벅지 위로 교차해 올린 자세 */}
        <group ref={lotusLegsRef} visible={false} position={[0, -0.22, 0.02]}>
          {/* 좌선 시 넓게 퍼지는 승복 아랫자락 받침 */}
          <mesh position={[0, 0.02, 0.02]} scale={[1.25, 0.55, 1.05]} castShadow>
            <sphereGeometry args={[0.22, 20, 16]} />
            <meshStandardMaterial color="#c9c3bb" roughness={0.88} />
          </mesh>

          {/* 왼쪽 허벅지 (골반에서 왼쪽 앞바깥 무릎으로 뻗음) */}
          <mesh position={[-0.20, -0.02, 0.09]} rotation={[0.45, 0.72, 1.48]} castShadow>
            <capsuleGeometry args={[0.082, 0.22, 8, 14]} />
            <meshStandardMaterial color="#b4aea6" roughness={0.9} />
          </mesh>
          {/* 오른쪽 허벅지 (골반에서 오른쪽 앞바깥 무릎으로 뻗음) */}
          <mesh position={[0.20, -0.02, 0.09]} rotation={[0.45, -0.72, -1.48]} castShadow>
            <capsuleGeometry args={[0.082, 0.22, 8, 14]} />
            <meshStandardMaterial color="#b4aea6" roughness={0.9} />
          </mesh>

          {/* 왼쪽 둥근 무릎 & 오른쪽 둥근 무릎 */}
          <mesh position={[-0.31, -0.02, 0.17]} castShadow>
            <sphereGeometry args={[0.088, 14, 14]} />
            <meshStandardMaterial color="#b8b2aa" roughness={0.9} />
          </mesh>
          <mesh position={[0.31, -0.02, 0.17]} castShadow>
            <sphereGeometry args={[0.088, 14, 14]} />
            <meshStandardMaterial color="#b8b2aa" roughness={0.9} />
          </mesh>

          {/* 왼쪽 종아리 (왼쪽 무릎에서 오른쪽 허벅지 위로 가로질러 안쪽으로 포개짐) */}
          <mesh position={[-0.08, -0.01, 0.19]} rotation={[0.08, -0.14, 1.48]} castShadow>
            <capsuleGeometry args={[0.068, 0.30, 8, 14]} />
            <meshStandardMaterial color="#a8a29e" roughness={0.9} />
          </mesh>
          {/* 오른쪽 종아리 (오른쪽 무릎에서 왼쪽 허벅지 위로 한 겹 더 포개어 결가부좌 완성) */}
          <mesh position={[0.08, 0.02, 0.21]} rotation={[0.06, 0.14, -1.48]} castShadow>
            <capsuleGeometry args={[0.068, 0.30, 8, 14]} />
            <meshStandardMaterial color="#a8a29e" roughness={0.9} />
          </mesh>

          {/* 오른쪽 허벅지 위에 올려진 왼발(흰 고무신 - 발바닥이 살짝 위를 향함) */}
          <group position={[0.16, 0.025, 0.15]} rotation={[0.22, -0.55, -0.25]}>
            <mesh castShadow>
              <boxGeometry args={[0.10, 0.065, 0.16]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.7} />
            </mesh>
            <mesh position={[0, 0.005, 0.08]}>
              <sphereGeometry args={[0.042, 10, 10]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.7} />
            </mesh>
          </group>

          {/* 왼쪽 허벅지 위에 올려진 오른발(흰 고무신 - 발바닥이 살짝 위를 향함) */}
          <group position={[-0.16, 0.055, 0.19]} rotation={[0.22, 0.55, 0.25]}>
            <mesh castShadow>
              <boxGeometry args={[0.10, 0.065, 0.16]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.7} />
            </mesh>
            <mesh position={[0, 0.005, 0.08]}>
              <sphereGeometry args={[0.042, 10, 10]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.7} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
};
