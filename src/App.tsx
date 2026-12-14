import React, { useState, useEffect } from 'react';
import { Canvas } from '@react-three/fiber';
import { Experience } from './components/world/Experience';
import { OverlayUI } from './components/ui/OverlayUI';
import { Joystick } from './components/ui/Joystick';
import { usePlayerControls, sharedControls } from './components/player/usePlayerControls';

function detectTouchOrCompact(): boolean {
  if (typeof window === 'undefined') return false;
  const isCoarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const isMobileUA = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(navigator.userAgent);
  const isCompact = window.innerWidth < 1024 || window.innerHeight < 540;
  return isCoarse || hasTouch || isMobileUA || isCompact;
}

export const App: React.FC = () => {
  const [hasStarted, setHasStarted] = useState(false);
  const [showMovePad, setShowMovePad] = useState<boolean>(() => detectTouchOrCompact());
  const [userToggledPad, setUserToggledPad] = useState(false);

  // 전역 키보드 조작 이벤트 리스너 등록
  usePlayerControls();

  // 모바일 브라우저(iOS Safari, Android Chrome, 인앱 브라우저)의 실제 가시 화면 높이를 실시간 동기화
  useEffect(() => {
    const syncViewport = () => {
      const vh = window.visualViewport?.height || window.innerHeight;
      document.documentElement.style.setProperty('--app-height', `${vh}px`);
      if (!userToggledPad) {
        setShowMovePad(detectTouchOrCompact());
      }
    };

    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    window.visualViewport?.addEventListener('resize', syncViewport);
    window.visualViewport?.addEventListener('scroll', syncViewport);

    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      window.visualViewport?.removeEventListener('resize', syncViewport);
      window.visualViewport?.removeEventListener('scroll', syncViewport);
    };
  }, [userToggledPad]);

  const handleStart = () => {
    sharedControls.started = true;
    setHasStarted(true);
  };

  const handleToggleMovePad = () => {
    setUserToggledPad(true);
    setShowMovePad((prev) => !prev);
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: 'var(--app-height, 100dvh)',
        overflow: 'hidden',
      }}
    >
      {/* 1. 3D WebGL 캔버스 */}
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0, 1.65, 37.15], fov: 50, near: 0.1, far: 150 }}
        gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      >
        <Experience />
      </Canvas>

      {/* 2. 화면 이동 조이스틱 & 합장/좌선 버튼 (입장 후 표시 — 모바일/태블릿 자동 ON, PC도 토글 가능) */}
      {hasStarted && showMovePad && <Joystick />}

      {/* 3. 2D 오버레이 UI (시작 화면, 헤더, 사운드, 둘러보기 안내, 조작 가이드) */}
      <OverlayUI
        hasStarted={hasStarted}
        onStart={handleStart}
        showMovePad={showMovePad}
        onToggleMovePad={handleToggleMovePad}
      />
    </div>
  );
};

export default App;
