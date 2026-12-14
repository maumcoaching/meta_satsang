import React, { useRef, useState, useEffect } from 'react';
import { sharedControls } from '../player/usePlayerControls';
import { sound } from '../audio/SoundEffects';

export const Joystick: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [knobPos, setKnobPos] = useState({ x: 0, y: 0 });
  const [isActive, setIsActive] = useState(false);
  const activePointerId = useRef<number | null>(null);

  const [isMeditating, setIsMeditating] = useState(false);
  const [isBowing, setIsBowing] = useState(false);
  const [isCompact, setIsCompact] = useState(false);

  useEffect(() => {
    const checkSize = () => {
      const vw = window.visualViewport?.width || window.innerWidth;
      const vh = window.visualViewport?.height || window.innerHeight;
      setIsCompact(vw < 400 || vh < 480);
    };
    checkSize();
    window.addEventListener('resize', checkSize);
    window.visualViewport?.addEventListener('resize', checkSize);

    return () => {
      window.removeEventListener('resize', checkSize);
      window.visualViewport?.removeEventListener('resize', checkSize);
      // 조이스틱이 숨겨질 때 이동 입력이 남지 않도록 초기화
      sharedControls.joystickX = 0;
      sharedControls.joystickY = 0;
    };
  }, []);

  const updateKnob = (clientX: number, clientY: number) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const dx = clientX - centerX;
    const dy = clientY - centerY;
    const dist = Math.hypot(dx, dy);
    const maxRadius = rect.width / 2 - (isCompact ? 18 : 22);

    let normX = dx;
    let normY = dy;
    if (dist > maxRadius) {
      normX = (dx / dist) * maxRadius;
      normY = (dy / dist) * maxRadius;
    }

    setKnobPos({ x: normX, y: normY });
    sharedControls.joystickX = normX / maxRadius;
    sharedControls.joystickY = -(normY / maxRadius); // 위쪽이 전진(+1)
  };

  const resetKnob = () => {
    activePointerId.current = null;
    setIsActive(false);
    setKnobPos({ x: 0, y: 0 });
    sharedControls.joystickX = 0;
    sharedControls.joystickY = 0;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (activePointerId.current !== null) return;
    activePointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
    setIsActive(true);
    updateKnob(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    e.preventDefault();
    updateKnob(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    e.preventDefault();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    resetKnob();
  };

  const padSize = isCompact ? 104 : 122;
  const knobSize = isCompact ? 44 : 52;
  const btnSize = isCompact ? 50 : 56;
  const edgeOffset = isCompact ? 14 : 20;

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 35 }}>
      {/* 1. 좌측 하단 가상 이동 조이스틱 (터치 + 마우스 모두 지원, 노치/하단바 안전 여백 적용) */}
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onLostPointerCapture={() => {
          if (activePointerId.current !== null) resetKnob();
        }}
        aria-label="이동 조이스틱"
        style={{
          position: 'absolute',
          bottom: `calc(env(safe-area-inset-bottom, 0px) + ${edgeOffset}px)`,
          left: `calc(env(safe-area-inset-left, 0px) + ${edgeOffset}px)`,
          width: padSize,
          height: padSize,
          borderRadius: '50%',
          backgroundColor: 'rgba(15, 23, 42, 0.44)',
          backdropFilter: 'blur(8px)',
          border: '2px solid rgba(254, 243, 199, 0.72)',
          boxShadow: '0 6px 20px rgba(0, 0, 0, 0.34), inset 0 0 12px rgba(255, 255, 255, 0.12)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          pointerEvents: 'auto',
          touchAction: 'none',
          cursor: 'grab',
        }}
      >
        {/* 4방향 가이드 화살표 */}
        <span style={{ position: 'absolute', top: 6, fontSize: 10, color: 'rgba(254, 243, 199, 0.75)', pointerEvents: 'none' }}>▲</span>
        <span style={{ position: 'absolute', bottom: 6, fontSize: 10, color: 'rgba(254, 243, 199, 0.75)', pointerEvents: 'none' }}>▼</span>
        <span style={{ position: 'absolute', left: 8, fontSize: 10, color: 'rgba(254, 243, 199, 0.75)', pointerEvents: 'none' }}>◀</span>
        <span style={{ position: 'absolute', right: 8, fontSize: 10, color: 'rgba(254, 243, 199, 0.75)', pointerEvents: 'none' }}>▶</span>

        {/* 중앙 노브 */}
        <div
          style={{
            width: knobSize,
            height: knobSize,
            borderRadius: '50%',
            background: isActive
              ? 'radial-gradient(circle at 35% 35%, #fcd34d, #d97706)'
              : 'radial-gradient(circle at 35% 35%, #ffffff, #e2e8f0)',
            border: '2px solid rgba(255, 255, 255, 0.9)',
            boxShadow: '0 4px 14px rgba(0, 0, 0, 0.35)',
            transform: `translate(${knobPos.x}px, ${knobPos.y}px)`,
            transition: isActive ? 'none' : 'transform 0.15s ease-out',
            pointerEvents: 'none',
          }}
        />
      </div>

      {/* 2. 우측 하단 행동 버튼들 (합장, 좌선 — 노치/하단바 안전 여백 적용) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          bottom: `calc(env(safe-area-inset-bottom, 0px) + ${edgeOffset}px)`,
          right: `calc(env(safe-area-inset-right, 0px) + ${edgeOffset}px)`,
          display: 'flex',
          flexDirection: 'column',
          gap: isCompact ? 10 : 12,
          pointerEvents: 'auto',
        }}
      >
        {/* 합장 (인사) 버튼 */}
        <button
          onClick={() => {
            const next = !isBowing;
            setIsBowing(next);
            sharedControls.bow = next;
            if (next) {
              setIsMeditating(false);
              sharedControls.meditate = false;
              sound.playMoktak();
            }
          }}
          style={{
            width: btnSize,
            height: btnSize,
            borderRadius: '50%',
            backgroundColor: isBowing ? '#991b1b' : 'rgba(15, 23, 42, 0.62)',
            color: '#fef3c7',
            border: isBowing ? '2px solid #f59e0b' : '1.5px solid rgba(254, 243, 199, 0.65)',
            boxShadow: '0 4px 14px rgba(0, 0, 0, 0.34)',
            fontSize: isCompact ? 11 : 12,
            fontWeight: 700,
            cursor: 'pointer',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            lineHeight: 1.15,
          }}
        >
          <span style={{ fontSize: isCompact ? 16 : 18 }}>🙏</span>
          <span>합장</span>
        </button>

        {/* 좌선 (명상) 버튼 */}
        <button
          onClick={() => {
            const next = !isMeditating;
            setIsMeditating(next);
            sharedControls.meditate = next;
            if (next) {
              setIsBowing(false);
              sharedControls.bow = false;
              sharedControls.sit = false;
              sound.playSingingBowl();
            }
          }}
          style={{
            width: btnSize,
            height: btnSize,
            borderRadius: '50%',
            backgroundColor: isMeditating ? '#b45309' : 'rgba(15, 23, 42, 0.62)',
            color: '#fef3c7',
            border: isMeditating ? '2px solid #fcd34d' : '1.5px solid rgba(254, 243, 199, 0.65)',
            boxShadow: '0 4px 14px rgba(0, 0, 0, 0.34)',
            fontSize: isCompact ? 11 : 12,
            fontWeight: 700,
            cursor: 'pointer',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            lineHeight: 1.15,
          }}
        >
          <span style={{ fontSize: isCompact ? 16 : 18 }}>🧘</span>
          <span>좌선</span>
        </button>
      </div>
    </div>
  );
};
