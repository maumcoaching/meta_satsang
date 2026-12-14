import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { RemotePlayer as RemotePlayerType } from '../multiplayer/MultiplayerService';

interface Props {
  player: RemotePlayerType;
}

export const RemotePlayer: React.FC<Props> = ({ player }) => {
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

  const BASE_BODY_Y = 0.66;
  const currentPos = useRef(new THREE.Vector3(player.x, player.y, player.z));
  const currentRot = useRef(player.rot);
  const prostrateTimerRef = useRef(0);

  useFrame((state, delta) => {
    if (!group.current) return;

    // 1. 위치 및 회전 부드러운 네트워크 보간 (Lerp)
    currentPos.current.x = THREE.MathUtils.lerp(currentPos.current.x, player.targetX, delta * 12);
    currentPos.current.y = THREE.MathUtils.lerp(currentPos.current.y, player.targetY, delta * 12);
    currentPos.current.z = THREE.MathUtils.lerp(currentPos.current.z, player.targetZ, delta * 12);

    let diff = player.targetRot - currentRot.current;
    while (diff < -Math.PI) diff += Math.PI * 2;
    while (diff > Math.PI) diff -= Math.PI * 2;
    currentRot.current += diff * Math.min(1, delta * 15);

    group.current.position.copy(currentPos.current);
    group.current.rotation.y = currentRot.current;

    let prostratePhase = -1;
    if (player.prostrate) {
      prostrateTimerRef.current = (prostrateTimerRef.current + delta) % 3.65;
      prostratePhase = prostrateTimerRef.current;
    } else {
      prostrateTimerRef.current = 0;
    }

    // 2. 애니메이션 (오체투지 큰절 / 좌선 / 합장 / 걷기 / 대기)
    const time = state.clock.getElapsedTime();

    if (bodyRef.current) {
      if (prostratePhase >= 0) {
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
      } else if (player.sit) {
        const breathe = Math.sin(time * 2.2) * 0.008;
        bodyRef.current.position.y = THREE.MathUtils.lerp(bodyRef.current.position.y, 0.73 + breathe, delta * 10);
        bodyRef.current.position.z = THREE.MathUtils.lerp(bodyRef.current.position.z, 0.02, delta * 10);
        bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, -0.02, delta * 10);
      } else if (player.meditate) {
        const breathe = Math.sin(time * 1.8) * 0.008;
        bodyRef.current.position.y = THREE.MathUtils.lerp(bodyRef.current.position.y, 0.36 + breathe, delta * 8);
        bodyRef.current.position.z = THREE.MathUtils.lerp(bodyRef.current.position.z, 0, delta * 8);
        bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, 0, delta * 8);
      } else if (player.bow && player.isMoving) {
        const walkBounce = Math.abs(Math.sin(time * 9)) * 0.03;
        bodyRef.current.position.y = THREE.MathUtils.lerp(bodyRef.current.position.y, BASE_BODY_Y + walkBounce, delta * 12);
        bodyRef.current.position.z = THREE.MathUtils.lerp(bodyRef.current.position.z, 0.02, delta * 10);
        bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, 0.10, delta * 10);
      } else if (player.bow) {
        bodyRef.current.position.y = THREE.MathUtils.lerp(bodyRef.current.position.y, BASE_BODY_Y - 0.03, delta * 10);
        bodyRef.current.position.z = THREE.MathUtils.lerp(bodyRef.current.position.z, 0.08, delta * 10);
        bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, 0.36, delta * 10);
      } else if (player.isMoving) {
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
          lerpPos(leftArmRef.current, -0.20, 0.18, 0.06);
          lerpPos(rightArmRef.current, 0.20, 0.18, 0.06);
          lerpRot(leftArmRef.current, -0.75, 0, 0.28);
          lerpRot(rightArmRef.current, -0.75, 0, -0.28);
          lerpRot(leftForearmRef.current, -1.35, 0, 0.92);
          lerpRot(rightForearmRef.current, -1.35, 0, -0.92);
          lerpRot(leftHandRef.current, -0.255, 0.714, -0.786);
          lerpRot(rightHandRef.current, -0.255, -0.714, 0.786);
        } else if (prostratePhase >= 1.55 && prostratePhase <= 2.25) {
          lerpPos(leftArmRef.current, -0.20, 0.18, 0.06);
          lerpPos(rightArmRef.current, 0.20, 0.18, 0.06);
          lerpRot(leftArmRef.current, -1.45, 0, -0.08);
          lerpRot(rightArmRef.current, -1.45, 0, 0.08);
          lerpRot(leftForearmRef.current, -0.85, 0, 0.12);
          lerpRot(rightForearmRef.current, -0.85, 0, -0.12);
          lerpRot(leftHandRef.current, -0.35, 0, -1.35);
          lerpRot(rightHandRef.current, -0.35, 0, 1.35);
        } else {
          lerpPos(leftArmRef.current, -0.20, 0.18, 0.06);
          lerpPos(rightArmRef.current, 0.20, 0.18, 0.06);
          lerpRot(leftArmRef.current, -1.38, 0, -0.05);
          lerpRot(rightArmRef.current, -1.38, 0, 0.05);
          lerpRot(leftForearmRef.current, -0.45, 0, 0.18);
          lerpRot(rightForearmRef.current, -0.45, 0, -0.18);
          lerpRot(leftHandRef.current, 0.2, 0, 0);
          lerpRot(rightHandRef.current, 0.2, 0, 0);
        }
      } else if (player.bow) {
        // 합장(合掌): 양팔을 가슴 앞으로 모아 팔꿈치를 굽히고 두 손바닥이 서로 마주 닿게 함
        lerpPos(leftArmRef.current, -0.20, 0.18, 0.06);
        lerpPos(rightArmRef.current, 0.20, 0.18, 0.06);
        lerpRot(leftArmRef.current, -0.75, 0, 0.28);
        lerpRot(rightArmRef.current, -0.75, 0, -0.28);
        lerpRot(leftForearmRef.current, -1.35, 0, 0.92);
        lerpRot(rightForearmRef.current, -1.35, 0, -0.92);
        lerpRot(leftHandRef.current, -0.255, 0.714, -0.786);
        lerpRot(rightHandRef.current, -0.255, -0.714, 0.786);
      } else if (player.sit) {
        lerpPos(leftArmRef.current, -0.21, 0.19, 0.03);
        lerpPos(rightArmRef.current, 0.21, 0.19, 0.03);
        lerpRot(leftArmRef.current, -0.44, 0, -0.08);
        lerpRot(rightArmRef.current, -0.44, 0, 0.08);
        lerpRot(leftForearmRef.current, -0.82, 0, 0.35);
        lerpRot(rightForearmRef.current, -0.82, 0, -0.35);
        lerpRot(leftHandRef.current, -0.1, 0, 0);
        lerpRot(rightHandRef.current, -0.1, 0, 0);
      } else if (player.meditate) {
        // 좌선(명상): 아랫배 단전 앞에 두 손을 가지런히 포개어 모음 (선정인)
        lerpPos(leftArmRef.current, -0.21, 0.19, 0.03);
        lerpPos(rightArmRef.current, 0.21, 0.19, 0.03);
        lerpRot(leftArmRef.current, -0.35, 0, -0.05);
        lerpRot(rightArmRef.current, -0.35, 0, 0.05);
        lerpRot(leftForearmRef.current, -0.95, 0, 0.85);
        lerpRot(rightForearmRef.current, -0.95, 0, -0.85);
        lerpRot(leftHandRef.current, 0, 0, -0.4);
        lerpRot(rightHandRef.current, 0, 0, 0.4);
      } else if (player.isMoving) {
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

    // 다리 애니메이션 (좌선 시 결가부좌 전용 조형 표시)
    const isLotusPose = !!(player.meditate && prostratePhase < 0 && !player.sit);
    if (lotusLegsRef.current) {
      lotusLegsRef.current.visible = isLotusPose;
    }
    if (leftLegRef.current && rightLegRef.current) {
      leftLegRef.current.visible = !isLotusPose;
      rightLegRef.current.visible = !isLotusPose;

      if (prostratePhase >= 0) {
        const bodyTilt = bodyRef.current ? bodyRef.current.rotation.x : 0;
        let kneelRatio = 0;
        if (prostratePhase >= 0.55 && prostratePhase < 1.35) {
          kneelRatio = THREE.MathUtils.smoothstep((prostratePhase - 0.55) / 0.8, 0, 1);
        } else if (prostratePhase >= 1.35 && prostratePhase < 2.35) {
          kneelRatio = 1.0;
        } else if (prostratePhase >= 2.35 && prostratePhase < 3.15) {
          kneelRatio = 1.0 - THREE.MathUtils.smoothstep((prostratePhase - 2.35) / 0.8, 0, 1);
        }

        const worldLegRotX = kneelRatio * 1.38;
        const localLegRotX = worldLegRotX - bodyTilt;
        const legY = THREE.MathUtils.lerp(-0.25, -0.04, kneelRatio);
        const legZ = THREE.MathUtils.lerp(0, -0.18, kneelRatio);

        leftLegRef.current.position.set(-0.11, legY, legZ);
        rightLegRef.current.position.set(0.11, legY, legZ);
        leftLegRef.current.rotation.set(localLegRotX, 0, 0);
        rightLegRef.current.rotation.set(localLegRotX, 0, 0);
      } else if (player.sit) {
        leftLegRef.current.position.set(-0.12, -0.23, 0.24);
        rightLegRef.current.position.set(0.12, -0.23, 0.24);
        leftLegRef.current.rotation.set(-0.48, 0, 0);
        rightLegRef.current.rotation.set(-0.48, 0, 0);
      } else if (player.meditate) {
        leftLegRef.current.position.set(-0.18, -0.22, 0.10);
        rightLegRef.current.position.set(0.18, -0.22, 0.14);
        leftLegRef.current.rotation.set(-1.35, -0.35, -1.25);
        rightLegRef.current.rotation.set(-1.35, 0.35, 1.25);
      } else if (player.bow && !player.isMoving) {
        const bowTilt = bodyRef.current ? bodyRef.current.rotation.x : 0.36;
        const legZOffset = -Math.sin(bowTilt) * 0.22;
        const legYOffset = -0.25 + (1 - Math.cos(bowTilt)) * 0.15;
        leftLegRef.current.position.set(-0.11, legYOffset, legZOffset);
        rightLegRef.current.position.set(0.11, legYOffset, legZOffset);
        leftLegRef.current.rotation.set(-bowTilt, 0, 0);
        rightLegRef.current.rotation.set(-bowTilt, 0, 0);
      } else if (player.isMoving) {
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
      const blinkCycle = (time + 1.3) % 3.8;
      const isBlinking = blinkCycle > 3.64;
      const showClosedSmileEyes = !!player.meditate || !!player.bow || !!player.prostrate || isBlinking;
      openEyesRef.current.visible = !showClosedSmileEyes;
      closedEyesRef.current.visible = showClosedSmileEyes;
    }
  });

  return (
    <group ref={group}>
      {/* 머리 위 호칭 명찰 배지 (기존 대비 2배 확대: distanceFactor 5.0, fontSize 14) */}
      <Html position={[0, 1.26, 0]} center distanceFactor={5.0}>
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
          {player.nickname}
        </div>
      </Html>

      {/* 발밑 그림자 */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[0.38, 24]} />
        <meshBasicMaterial color="#000000" opacity={0.3} transparent depthWrite={false} />
      </mesh>

      {/* 명상 중 오라 링 */}
      {player.meditate && (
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
          <group position={[-0.082, 0.375, 0.232]} rotation={[0, -0.22, 0]}>
            <mesh scale={[1.0, 1.12, 0.55]}>
              <sphereGeometry args={[0.029, 16, 16]} />
              <meshBasicMaterial color="#1e1b18" />
            </mesh>
            <mesh position={[-0.009, 0.011, 0.014]}>
              <sphereGeometry args={[0.0095, 10, 10]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
            <mesh position={[0.009, -0.010, 0.014]}>
              <sphereGeometry args={[0.0048, 8, 8]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
          </group>

          <group position={[0.082, 0.375, 0.232]} rotation={[0, 0.22, 0]}>
            <mesh scale={[1.0, 1.12, 0.55]}>
              <sphereGeometry args={[0.029, 16, 16]} />
              <meshBasicMaterial color="#1e1b18" />
            </mesh>
            <mesh position={[-0.009, 0.011, 0.014]}>
              <sphereGeometry args={[0.0095, 10, 10]} />
              <meshBasicMaterial color="#ffffff" />
            </mesh>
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
          <mesh position={[0, 0, 0]} castShadow>
            <sphereGeometry args={[0.056, 12, 12]} />
            <meshStandardMaterial color="#b8b0a8" roughness={0.85} />
          </mesh>
          <mesh position={[0, -0.085, 0]} castShadow>
            <cylinderGeometry args={[0.054, 0.062, 0.17, 12]} />
            <meshStandardMaterial color="#b8b0a8" roughness={0.85} />
          </mesh>
          <group ref={leftForearmRef} position={[0, -0.17, 0]} rotation={[-0.18, 0, 0.05]}>
            <mesh position={[0, 0, 0]}>
              <sphereGeometry args={[0.056, 10, 10]} />
              <meshStandardMaterial color="#b8b0a8" roughness={0.85} />
            </mesh>
            <mesh position={[0, -0.08, 0]} castShadow>
              <cylinderGeometry args={[0.058, 0.052, 0.16, 12]} />
              <meshStandardMaterial color="#b8b0a8" roughness={0.85} />
            </mesh>
            <mesh position={[0, -0.16, 0]}>
              <cylinderGeometry args={[0.054, 0.054, 0.024, 12]} />
              <meshStandardMaterial color="#ffffff" roughness={0.6} />
            </mesh>
            <group ref={leftHandRef} position={[0, -0.17, 0]}>
              <mesh position={[0, -0.038, 0]} castShadow>
                <boxGeometry args={[0.026, 0.062, 0.052]} />
                <meshStandardMaterial color="#fed7aa" roughness={0.65} />
              </mesh>
              <mesh position={[0, -0.070, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
                <cylinderGeometry args={[0.026, 0.026, 0.026, 12]} />
                <meshStandardMaterial color="#fed7aa" roughness={0.65} />
              </mesh>
              <mesh position={[0.004, -0.030, 0.028]} rotation={[0.3, 0, 0]}>
                <sphereGeometry args={[0.013, 8, 8]} />
                <meshStandardMaterial color="#fed7aa" roughness={0.65} />
              </mesh>
            </group>
          </group>
        </group>

        {/* 9. 오른팔 (어깨 -> 상완 -> 팔꿈치 -> 전완/소매 -> 손목/손바닥) */}
        <group ref={rightArmRef} position={[0.22, 0.19, 0.02]} rotation={[-0.08, 0, 0.22]}>
          <mesh position={[0, 0, 0]} castShadow>
            <sphereGeometry args={[0.056, 12, 12]} />
            <meshStandardMaterial color="#b8b0a8" roughness={0.85} />
          </mesh>
          <mesh position={[0, -0.085, 0]} castShadow>
            <cylinderGeometry args={[0.054, 0.062, 0.17, 12]} />
            <meshStandardMaterial color="#b8b0a8" roughness={0.85} />
          </mesh>
          <group ref={rightForearmRef} position={[0, -0.17, 0]} rotation={[-0.18, 0, -0.05]}>
            <mesh position={[0, 0, 0]}>
              <sphereGeometry args={[0.056, 10, 10]} />
              <meshStandardMaterial color="#b8b0a8" roughness={0.85} />
            </mesh>
            <mesh position={[0, -0.08, 0]} castShadow>
              <cylinderGeometry args={[0.058, 0.052, 0.16, 12]} />
              <meshStandardMaterial color="#b8b0a8" roughness={0.85} />
            </mesh>
            <mesh position={[0, -0.16, 0]}>
              <cylinderGeometry args={[0.054, 0.054, 0.024, 12]} />
              <meshStandardMaterial color="#ffffff" roughness={0.6} />
            </mesh>
            <group ref={rightHandRef} position={[0, -0.17, 0]}>
              <mesh position={[0, -0.038, 0]} castShadow>
                <boxGeometry args={[0.026, 0.062, 0.052]} />
                <meshStandardMaterial color="#fed7aa" roughness={0.65} />
              </mesh>
              <mesh position={[0, -0.070, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
                <cylinderGeometry args={[0.026, 0.026, 0.026, 12]} />
                <meshStandardMaterial color="#fed7aa" roughness={0.65} />
              </mesh>
              <mesh position={[-0.004, -0.030, 0.028]} rotation={[0.3, 0, 0]}>
                <sphereGeometry args={[0.013, 8, 8]} />
                <meshStandardMaterial color="#fed7aa" roughness={0.65} />
              </mesh>
            </group>
          </group>
        </group>

        {/* 10. 왼다리 & 무릎 & 고무신 */}
        <group ref={leftLegRef} position={[-0.11, -0.25, 0]}>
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

        {/* 12. 좌선 전용 결가부좌(가부좌) 하반신 조형 */}
        <group ref={lotusLegsRef} visible={false} position={[0, -0.22, 0.02]}>
          <mesh position={[0, 0.02, 0.02]} scale={[1.25, 0.55, 1.05]} castShadow>
            <sphereGeometry args={[0.22, 20, 16]} />
            <meshStandardMaterial color="#c9c3bb" roughness={0.88} />
          </mesh>
          <mesh position={[-0.20, -0.02, 0.09]} rotation={[0.45, 0.72, 1.48]} castShadow>
            <capsuleGeometry args={[0.082, 0.22, 8, 14]} />
            <meshStandardMaterial color="#b4aea6" roughness={0.9} />
          </mesh>
          <mesh position={[0.20, -0.02, 0.09]} rotation={[0.45, -0.72, -1.48]} castShadow>
            <capsuleGeometry args={[0.082, 0.22, 8, 14]} />
            <meshStandardMaterial color="#b4aea6" roughness={0.9} />
          </mesh>
          <mesh position={[-0.31, -0.02, 0.17]} castShadow>
            <sphereGeometry args={[0.088, 14, 14]} />
            <meshStandardMaterial color="#b8b2aa" roughness={0.9} />
          </mesh>
          <mesh position={[0.31, -0.02, 0.17]} castShadow>
            <sphereGeometry args={[0.088, 14, 14]} />
            <meshStandardMaterial color="#b8b2aa" roughness={0.9} />
          </mesh>
          <mesh position={[-0.08, -0.01, 0.19]} rotation={[0.08, -0.14, 1.48]} castShadow>
            <capsuleGeometry args={[0.068, 0.30, 8, 14]} />
            <meshStandardMaterial color="#a8a29e" roughness={0.9} />
          </mesh>
          <mesh position={[0.08, 0.02, 0.21]} rotation={[0.06, 0.14, -1.48]} castShadow>
            <capsuleGeometry args={[0.068, 0.30, 8, 14]} />
            <meshStandardMaterial color="#a8a29e" roughness={0.9} />
          </mesh>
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
