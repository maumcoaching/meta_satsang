import React, { useState, useEffect } from 'react';
import { Volume2, VolumeX, Bell, HelpCircle, Sparkles, X, Gamepad2 } from 'lucide-react';
import { sound } from '../audio/SoundEffects';
import { multiplayer } from '../multiplayer/MultiplayerService';
import {
  subscribeStreamZone,
  triggerPaperBoat,
  startAutoTour,
  stopAutoTour,
  subscribeTourStatus,
  TourStatus,
  subscribeActiveWishPillar,
  addWishLantern,
  getWishLanterns,
  subscribeWishViewer,
  WishLanternItem,
  subscribeOnCandleGrass,
  addWishCandle,
  getWishCandles,
  subscribeCandleViewer,
  WishCandleItem,
} from '../player/usePlayerControls';
import { pickLanternIndexForPillar } from '../world/CircleDeck';
import { pickNextCandleSlot } from '../world/Geumgangjwa';

const ZEN_MESSAGES = [
  '지나간 일에 얽매이지 말고, 오지 않은 일에 불안해하지 마라. 지금 이 순간 여기에 머물라.',
  '마음이 고요하면 온 세상이 함께 평온해집니다.',
  '흐르는 물은 앞을 다투지 않고 고요히 바다로 흘러갑니다.',
  '가장 깊은 호흡으로 오늘 하루 애쓴 나 자신을 따뜻하게 안아주세요.',
  '비우면 비로소 새로운 평화가 채워집니다.',
  '흔들리는 것은 바람이 아니라, 그 바람을 바라보는 내 마음일 뿐입니다.',
];

interface OverlayUIProps {
  hasStarted: boolean;
  onStart: () => void;
  showMovePad: boolean;
  onToggleMovePad: () => void;
}

export const OverlayUI: React.FC<OverlayUIProps> = ({
  hasStarted,
  onStart,
  showMovePad,
  onToggleMovePad,
}) => {
  const [nickname, setNickname] = useState(() => multiplayer.getNickname());
  const [showNicknameModal, setShowNicknameModal] = useState(false);
  const [nicknameInput, setNicknameInput] = useState('');
  const [tourStatus, setTourStatus] = useState<TourStatus>({ active: false, label: '' });
  const [onlineCount, setOnlineCount] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showWisdom, setShowWisdom] = useState(false);
  const [currentWisdom, setCurrentWisdom] = useState('');
  const [inStreamZone, setInStreamZone] = useState(false);
  const [showStreamGuide, setShowStreamGuide] = useState(false);
  const [activeWishPillar, setActiveWishPillarState] = useState<number | null>(null);
  const [showWishModal, setShowWishModal] = useState(false);
  const [wishInput, setWishInput] = useState('');
  const [viewingWish, setViewingWish] = useState<WishLanternItem | null>(null);
  const [onCandleGrass, setOnCandleGrassState] = useState(false);
  const [showCandleModal, setShowCandleModal] = useState(false);
  const [candleInput, setCandleInput] = useState('');
  const [viewingCandle, setViewingCandle] = useState<WishCandleItem | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [isShortScreen, setIsShortScreen] = useState(false);
  const [isNarrowScreen, setIsNarrowScreen] = useState(false);

  useEffect(() => {
    const checkViewport = () => {
      const vw = window.visualViewport?.width || window.innerWidth;
      const vh = window.visualViewport?.height || window.innerHeight;
      const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
      const isMobileUA = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(navigator.userAgent);
      setIsMobile(isCoarsePointer || isMobileUA || vw < 900 || vh < 520);
      setIsShortScreen(vh < 540);
      setIsNarrowScreen(vw < 430);
    };
    checkViewport();
    window.addEventListener('resize', checkViewport);
    window.visualViewport?.addEventListener('resize', checkViewport);

    // 닉네임 실시간 연동 및 멀티플레이어 접속자 수 구독
    const unsubNick = multiplayer.subscribeNickname((nextName) => {
      setNickname(nextName);
    });
    const unsub = multiplayer.subscribeCount((count) => {
      setOnlineCount(count);
    });
    const unsubTour = subscribeTourStatus((status) => {
      setTourStatus(status);
    });
    let prevPillar: number | null = null;
    const unsubWishPillar = subscribeActiveWishPillar((pillarId) => {
      setActiveWishPillarState(pillarId);
      // 새로운 파란 기둥 잔디(지름 2m) 위로 올라서는 순간 연등 소원 쓰기 창 자동 오픈
      if (pillarId !== null && pillarId !== prevPillar) {
        setWishInput('');
        setShowWishModal(true);
      }
      if (pillarId === null) {
        setShowWishModal(false);
      }
      prevPillar = pillarId;
    });
    const unsubWishViewer = subscribeWishViewer((wish) => {
      setViewingWish(wish);
    });
    const unsubCandleGrass = subscribeOnCandleGrass((onGrass) => {
      setOnCandleGrassState(onGrass);
      if (!onGrass) {
        setShowCandleModal(false);
      }
    });
    const unsubCandleViewer = subscribeCandleViewer((candle) => {
      setViewingCandle(candle);
    });
    let guideTimer: number | null = null;
    const unsubZone = subscribeStreamZone((inZone) => {
      setInStreamZone(inZone);
      if (guideTimer !== null) {
        window.clearTimeout(guideTimer);
        guideTimer = null;
      }
      if (inZone) {
        // 구역에 들어서면 큰 설명서를 띄우고 3초 후 자동으로 사라지게 하여 버튼만 남김
        setShowStreamGuide(true);
        guideTimer = window.setTimeout(() => {
          setShowStreamGuide(false);
        }, 3000);
      } else {
        setShowStreamGuide(false);
      }
    });

    // 은은한 자연 풍경 소리 시작
    sound.startAmbientChimes();

    return () => {
      window.removeEventListener('resize', checkViewport);
      window.visualViewport?.removeEventListener('resize', checkViewport);
      unsubNick();
      unsub();
      unsubTour();
      unsubWishPillar();
      unsubWishViewer();
      unsubCandleGrass();
      unsubCandleViewer();
      unsubZone();
      if (guideTimer !== null) window.clearTimeout(guideTimer);
    };
  }, []);

  const handleQuickStart = () => {
    sound.playSingingBowl();
    onStart();
  };

  const handleStartTour = () => {
    sound.playSingingBowl();
    onStart();
    startAutoTour();
  };

  const handleOpenNicknameModal = () => {
    setNicknameInput(nickname);
    setShowNicknameModal(true);
  };

  const handleSaveNickname = (startAfter: boolean) => {
    const trimmed = nicknameInput.trim();
    if (trimmed) {
      multiplayer.setNickname(trimmed);
    }
    setShowNicknameModal(false);
    if (startAfter) {
      sound.playSingingBowl();
      onStart();
    }
  };

  const handleSubmitWish = () => {
    const trimmed = wishInput.trim();
    if (!trimmed || activeWishPillar === null) return;

    const lanternIndex = pickLanternIndexForPillar(activeWishPillar, getWishLanterns());
    const newWish: WishLanternItem = {
      id: `wish_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      pillarId: activeWishPillar,
      lanternIndex,
      text: trimmed.slice(0, 30),
      author: nickname || '수행자',
      createdAt: Date.now(),
      justCreated: true,
    };

    addWishLantern(newWish);
    multiplayer.broadcastWish(newWish);
    sound.playSingingBowl();
    setWishInput('');
    setShowWishModal(false);
  };

  const handleSubmitCandle = () => {
    const trimmed = candleInput.trim();
    if (!trimmed) return;

    const slotIndex = pickNextCandleSlot(getWishCandles());
    const newCandle: WishCandleItem = {
      id: `candle_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      slotIndex,
      text: trimmed.slice(0, 30),
      author: nickname || '수행자',
      createdAt: Date.now(),
      justCreated: true,
    };

    addWishCandle(newCandle);
    multiplayer.broadcastCandle(newCandle);
    sound.playSingingBowl();
    setCandleInput('');
    setShowCandleModal(false);
  };

  const handleLaunchBoat = (label: '분노' | '두려움') => {
    sound.playSingingBowl();
    triggerPaperBoat(label);
  };

  const handleBellClick = () => {
    sound.playSingingBowl();
  };

  const handleToggleSound = () => {
    const muted = sound.toggleMute();
    setIsMuted(muted);
  };

  const handleOpenWisdom = () => {
    const randomWisdom = ZEN_MESSAGES[Math.floor(Math.random() * ZEN_MESSAGES.length)];
    setCurrentWisdom(randomWisdom);
    setShowWisdom(true);
    sound.playSingingBowl();
  };

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      {/* 0. 첫 시작 화면: "바로시작", "둘러보기", "호칭입력" 버튼 (세로/가로/소형 폰 모두 맞춤) */}
      {!hasStarted && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'radial-gradient(circle at center, rgba(28, 25, 23, 0.34) 0%, rgba(15, 23, 42, 0.68) 100%)',
            backdropFilter: 'blur(3px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 'max(14px, env(safe-area-inset-top, 14px)) 16px max(14px, env(safe-area-inset-bottom, 14px))',
            pointerEvents: 'auto',
            zIndex: 50,
            overflowY: 'auto',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: isShortScreen ? 420 : 360,
              maxHeight: '100%',
              overflowY: 'auto',
              backgroundColor: 'rgba(28, 25, 23, 0.84)',
              backdropFilter: 'blur(14px)',
              borderRadius: isShortScreen ? 20 : 28,
              border: '1.5px solid rgba(245, 158, 11, 0.45)',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.5)',
              padding: isShortScreen ? '18px 20px' : '28px 24px 24px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              color: '#fafaf9',
            }}
          >
            <span style={{ fontSize: isShortScreen ? 28 : 40, lineHeight: 1, marginBottom: isShortScreen ? 6 : 10 }}>
              🪷
            </span>
            <h1
              style={{
                margin: 0,
                fontFamily: "'Noto Serif KR', serif",
                fontSize: isShortScreen ? 21 : 26,
                fontWeight: 700,
                letterSpacing: 3,
                color: '#fef3c7',
                textShadow: '0 2px 10px rgba(0,0,0,0.45)',
              }}
            >
              삿상명상
            </h1>
            {!isShortScreen && (
              <p
                style={{
                  margin: '8px 0 16px',
                  fontSize: 13,
                  color: '#d6d3d1',
                  letterSpacing: 0.5,
                }}
              >
                고요한 산사 3D 명상 도량
              </p>
            )}

            {/* 현재 설정된 호칭 배지 */}
            <div
              style={{
                marginTop: isShortScreen ? 8 : 0,
                marginBottom: isShortScreen ? 12 : 20,
                padding: '5px 14px',
                borderRadius: 999,
                backgroundColor: 'rgba(255, 255, 255, 0.09)',
                border: '1px solid rgba(254, 243, 199, 0.28)',
                fontSize: isShortScreen ? 12 : 13,
                color: '#fde68a',
              }}
            >
              현재 호칭 : <strong style={{ color: '#ffffff' }}>{nickname}</strong>
            </div>

            {/* 3개 메인 버튼: 바로시작 / 둘러보기 / 호칭입력 */}
            <div
              style={{
                width: '100%',
                display: 'flex',
                flexDirection: 'column',
                gap: isShortScreen ? 8 : 11,
              }}
            >
              <button
                onClick={handleQuickStart}
                style={{
                  width: '100%',
                  padding: isShortScreen ? '10px 16px' : '14px 20px',
                  borderRadius: 14,
                  background: 'linear-gradient(135deg, #b45309 0%, #78350f 100%)',
                  color: '#fef3c7',
                  border: '1.5px solid #f59e0b',
                  boxShadow: '0 6px 20px rgba(180, 83, 9, 0.38)',
                  fontSize: isShortScreen ? 15 : 17,
                  fontWeight: 700,
                  fontFamily: "'Noto Serif KR', serif",
                  letterSpacing: 2,
                  cursor: 'pointer',
                }}
              >
                바로시작
              </button>

              <button
                onClick={handleStartTour}
                style={{
                  width: '100%',
                  padding: isShortScreen ? '9px 16px' : '12px 20px',
                  borderRadius: 14,
                  background: 'linear-gradient(135deg, #115e59 0%, #134e4a 100%)',
                  color: '#f0fdfa',
                  border: '1.5px solid rgba(45, 212, 191, 0.65)',
                  boxShadow: '0 6px 18px rgba(17, 94, 89, 0.32)',
                  fontSize: isShortScreen ? 15 : 16,
                  fontWeight: 700,
                  fontFamily: "'Noto Serif KR', serif",
                  letterSpacing: 2,
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 2,
                }}
              >
                <span>둘러보기</span>
                <span style={{ fontSize: 11, fontWeight: 400, color: '#ccfbf1', letterSpacing: 0.3 }}>
                  법당 → 반가사유상 → 회향교 자동 이동
                </span>
              </button>

              <button
                onClick={handleOpenNicknameModal}
                style={{
                  width: '100%',
                  padding: isShortScreen ? '10px 16px' : '12px 20px',
                  borderRadius: 14,
                  backgroundColor: 'rgba(255, 255, 255, 0.12)',
                  color: '#f8fafc',
                  border: '1.5px solid rgba(255, 255, 255, 0.35)',
                  fontSize: isShortScreen ? 15 : 16,
                  fontWeight: 600,
                  fontFamily: "'Noto Serif KR', serif",
                  letterSpacing: 2,
                  cursor: 'pointer',
                }}
              >
                호칭입력
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1. 상단 헤더 바 (입장 후 표시, 노치/세이프에어리어 및 소형 폰 대응) */}
      {hasStarted && (
      <header
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          paddingTop: `calc(env(safe-area-inset-top, 0px) + ${isNarrowScreen ? 10 : 14}px)`,
          paddingLeft: `calc(env(safe-area-inset-left, 0px) + ${isNarrowScreen ? 12 : 18}px)`,
          paddingRight: `calc(env(safe-area-inset-right, 0px) + ${isNarrowScreen ? 12 : 18}px)`,
          paddingBottom: 10,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          background: 'linear-gradient(to bottom, rgba(0,0,0,0.42) 0%, rgba(0,0,0,0) 100%)',
          zIndex: 25,
        }}
      >
        {/* 좌측 타이틀 & 사용자 닉네임 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: isNarrowScreen ? 17 : 20 }}>🪷</span>
            <h1
              style={{
                fontSize: isNarrowScreen ? 14 : 16,
                fontWeight: 600,
                color: '#ffffff',
                letterSpacing: 1.2,
                textShadow: '0 2px 8px rgba(0,0,0,0.4)',
                fontFamily: "'Noto Serif KR', serif",
                whiteSpace: 'nowrap',
              }}
            >
              삿상명상
            </h1>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, pointerEvents: 'auto' }}>
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                backgroundColor: '#4ade80',
                display: 'inline-block',
                flexShrink: 0,
                boxShadow: '0 0 8px #4ade80',
              }}
            />
            <span
              style={{
                fontSize: isNarrowScreen ? 10 : 11,
                color: '#e2e8f0',
                textShadow: '0 1px 4px rgba(0,0,0,0.5)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              <button
                onClick={handleOpenNicknameModal}
                title="클릭하여 호칭 변경"
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  color: '#ffffff',
                  fontSize: isNarrowScreen ? 10 : 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  textUnderlineOffset: 2,
                }}
              >
                {nickname}
              </button>
              {' '}· <strong>{onlineCount}명</strong>
            </span>
          </div>
        </div>

        {/* 우측 퀵 컨트롤 버튼들 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: isNarrowScreen ? 5 : 8, pointerEvents: 'auto', flexShrink: 0 }}>
          {/* 이동 조이스틱(패드) 표시/숨김 토글 버튼 — 어떤 기기에서도 움직이는 버튼을 켜고 끌 수 있음 */}
          <button
            onClick={onToggleMovePad}
            title={showMovePad ? '화면 이동 버튼 숨기기' : '화면 이동 버튼 보이기'}
            style={{
              width: isNarrowScreen ? 34 : 38,
              height: isNarrowScreen ? 34 : 38,
              borderRadius: '50%',
              backgroundColor: showMovePad ? 'rgba(245, 158, 11, 0.92)' : 'rgba(255, 255, 255, 0.88)',
              border: 'none',
              boxShadow: '0 2px 8px rgba(0,0,0,0.18)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: showMovePad ? '#ffffff' : '#334155',
            }}
          >
            <Gamepad2 size={isNarrowScreen ? 16 : 18} />
          </button>

          {/* 범종 / 싱잉볼 버튼 */}
          <button
            onClick={handleBellClick}
            title="풍경/종소리 울리기"
            style={{
              width: isNarrowScreen ? 34 : 38,
              height: isNarrowScreen ? 34 : 38,
              borderRadius: '50%',
              backgroundColor: 'rgba(255, 255, 255, 0.88)',
              border: 'none',
              boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#b45309',
            }}
          >
            <Bell size={isNarrowScreen ? 16 : 18} />
          </button>

          {/* 오늘의 화두 (명상 메시지) */}
          <button
            onClick={handleOpenWisdom}
            title="오늘의 화두 보기"
            style={{
              width: isNarrowScreen ? 34 : 38,
              height: isNarrowScreen ? 34 : 38,
              borderRadius: '50%',
              backgroundColor: 'rgba(255, 255, 255, 0.88)',
              border: 'none',
              boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#9333ea',
            }}
          >
            <Sparkles size={isNarrowScreen ? 16 : 18} />
          </button>

          {/* 소리 토글 버튼 */}
          <button
            onClick={handleToggleSound}
            title={isMuted ? '음소거 해제' : '음소거'}
            style={{
              width: isNarrowScreen ? 34 : 38,
              height: isNarrowScreen ? 34 : 38,
              borderRadius: '50%',
              backgroundColor: 'rgba(255, 255, 255, 0.88)',
              border: 'none',
              boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: isMuted ? '#ef4444' : '#1e293b',
            }}
          >
            {isMuted ? <VolumeX size={isNarrowScreen ? 16 : 18} /> : <Volume2 size={isNarrowScreen ? 16 : 18} />}
          </button>

          {/* 도움말 버튼 */}
          <button
            onClick={() => setShowHelp(true)}
            title="도움말 및 조작법"
            style={{
              width: isNarrowScreen ? 34 : 38,
              height: isNarrowScreen ? 34 : 38,
              borderRadius: '50%',
              backgroundColor: 'rgba(255, 255, 255, 0.88)',
              border: 'none',
              boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#334155',
            }}
          >
            <HelpCircle size={isNarrowScreen ? 16 : 18} />
          </button>
        </div>
      </header>
      )}

      {/* 1-B. '둘러보기' 자동 순례 진행 중 상단 안내 바 */}
      {hasStarted && tourStatus.active && (
        <div
          style={{
            position: 'absolute',
            top: `calc(env(safe-area-inset-top, 0px) + ${isNarrowScreen ? 60 : 68}px)`,
            left: '50%',
            transform: 'translateX(-50%)',
            maxWidth: 'calc(100% - 24px)',
            padding: '7px 12px 7px 14px',
            borderRadius: 999,
            backgroundColor: 'rgba(15, 23, 42, 0.82)',
            backdropFilter: 'blur(10px)',
            border: '1px solid rgba(45, 212, 191, 0.5)',
            boxShadow: '0 6px 20px rgba(0,0,0,0.32)',
            color: '#f0fdfa',
            fontSize: isNarrowScreen ? 11 : 13,
            fontFamily: "'Noto Serif KR', serif",
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            whiteSpace: 'nowrap',
            pointerEvents: 'auto',
            zIndex: 26,
          }}
        >
          <span>🚶 둘러보기 · <strong>{tourStatus.label}</strong></span>
          <button
            onClick={() => stopAutoTour()}
            style={{
              padding: '4px 10px',
              borderRadius: 999,
              backgroundColor: 'rgba(255, 255, 255, 0.16)',
              color: '#fef3c7',
              border: '1px solid rgba(254, 243, 199, 0.4)',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            직접 이동
          </button>
        </div>
      )}

      {/* 1-C. 파란 기둥 아래 지름 2m 잔디 위에 서 있을 때 (창을 닫은 상태에서도 다시 열 수 있는 버튼) */}
      {hasStarted && !tourStatus.active && activeWishPillar !== null && !showWishModal && (
        <div
          style={{
            position: 'absolute',
            top: `calc(env(safe-area-inset-top, 0px) + ${isNarrowScreen ? 62 : 70}px)`,
            left: '50%',
            transform: 'translateX(-50%)',
            pointerEvents: 'auto',
            zIndex: 27,
          }}
        >
          <button
            onClick={() => setShowWishModal(true)}
            style={{
              padding: '9px 18px',
              borderRadius: 999,
              background: 'linear-gradient(135deg, #b45309 0%, #7c2d12 100%)',
              color: '#fef3c7',
              border: '1.5px solid #f59e0b',
              boxShadow: '0 6px 20px rgba(0, 0, 0, 0.36)',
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
            <span>🏮</span>
            <span>연등 띠지에 소원 쓰기</span>
          </button>
        </div>
      )}

      {/* 1-D. 금강좌 앞 노란 단상 잔디 위에 올라섰을 때 나타나는 '발원초 밝히기' 버튼 */}
      {hasStarted && !tourStatus.active && onCandleGrass && !showCandleModal && (
        <div
          style={{
            position: 'absolute',
            top: `calc(env(safe-area-inset-top, 0px) + ${isNarrowScreen ? 62 : 70}px)`,
            left: '50%',
            transform: 'translateX(-50%)',
            pointerEvents: 'auto',
            zIndex: 27,
          }}
        >
          <button
            onClick={() => {
              setCandleInput('');
              setShowCandleModal(true);
            }}
            style={{
              padding: '10px 22px',
              borderRadius: 999,
              background: 'linear-gradient(135deg, #ca8a04 0%, #854d0e 100%)',
              color: '#fefce8',
              border: '1.5px solid #fde047',
              boxShadow: '0 6px 22px rgba(202, 138, 4, 0.45), 0 0 14px rgba(253, 224, 71, 0.3)',
              fontSize: 14,
              fontWeight: 700,
              fontFamily: "'Noto Serif KR', serif",
              letterSpacing: 1.5,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              display: 'flex',
              alignItems: 'center',
              gap: 7,
            }}
          >
            <span>🕯️</span>
            <span>발원초 밝히기</span>
          </button>
        </div>
      )}

      {/* 2. 하단 조작 가이드 안내 (입장 후 컴퓨터 전용 — 휴대폰에서는 표시하지 않음) */}
      {hasStarted && !isMobile && !showMovePad && (
        <footer
          style={{
            position: 'absolute',
            bottom: 24,
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '8px 20px',
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            backdropFilter: 'blur(10px)',
            borderRadius: 24,
            color: '#f8fafc',
            fontSize: 13,
            letterSpacing: 0.5,
            display: 'flex',
            gap: 16,
            alignItems: 'center',
            boxShadow: '0 4px 16px rgba(0,0,0,0.2)',
            whiteSpace: 'nowrap',
            zIndex: 25,
          }}
        >
          <span>
            ⌨️ <strong>WASD</strong> 이동
          </span>
          <span>|</span>
          <span>
            🧘 <strong>E</strong> 좌선
          </span>
          <span>|</span>
          <span>
            🙏 <strong>C</strong> 합장
          </span>
          <span>|</span>
          <span>
            🖱️ <strong>드래그</strong> 시점 회전
          </span>
        </footer>
      )}

      {/* 2-B. 개천 다리 상류 양쪽 3m 구역 진입 시: 모바일에서는 상단에 띄워 하단 조이스틱과 겹치지 않게 배치 */}
      {hasStarted && !tourStatus.active && inStreamZone && (
        <div
          style={{
            position: 'absolute',
            ...(isMobile
              ? {
                  top: `calc(env(safe-area-inset-top, 0px) + 66px)`,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  width: 'calc(100% - 28px)',
                  maxWidth: 420,
                  maxHeight: showStreamGuide ? '52%' : 'auto',
                }
              : {
                  top: showStreamGuide ? 82 : 'auto',
                  bottom: 92,
                  left: 24,
                  width: '44vw',
                  minWidth: 320,
                  maxWidth: 520,
                }),
            backgroundColor: showStreamGuide ? 'rgba(28, 25, 23, 0.86)' : 'rgba(28, 25, 23, 0.76)',
            backdropFilter: 'blur(12px)',
            borderRadius: isMobile ? 18 : 24,
            border: '1.5px solid rgba(245, 158, 11, 0.45)',
            boxShadow: '0 16px 40px rgba(0, 0, 0, 0.42)',
            padding: showStreamGuide ? (isMobile ? '16px 18px' : '24px 24px') : (isMobile ? '12px 14px' : '16px 20px'),
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            pointerEvents: 'auto',
            color: '#fafaf9',
            transition: 'all 0.35s ease',
            zIndex: 28,
          }}
        >
          {/* 상단 제목 및 설명 본문 영역 (진입 후 3초 동안만 표시되고 사라짐) */}
          {showStreamGuide && (
            <div style={{ overflowY: 'auto', paddingRight: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                <span style={{ fontSize: 24 }}>🏮</span>
                <h2
                  style={{
                    margin: 0,
                    fontFamily: "'Noto Serif KR', serif",
                    fontSize: 22,
                    fontWeight: 700,
                    color: '#fef3c7',
                    letterSpacing: 1,
                  }}
                >
                  마음 흘려보내기 안내
                </h2>
              </div>

              <div
                style={{
                  height: 1,
                  background: 'linear-gradient(to right, rgba(245,158,11,0.5), rgba(245,158,11,0.05))',
                  marginBottom: 18,
                }}
              />

              <div
                style={{
                  fontFamily: "'Noto Serif KR', serif",
                  fontSize: 15,
                  lineHeight: 1.85,
                  color: '#e7e5e4',
                  wordBreak: 'keep-all',
                }}
              >
                <p style={{ marginTop: 0 }}>
                  이곳은 마음속에 머물고 있는 무거운 감정들을 연등에 실어 맑은 시냇물에 흘려보내는 공간입니다.
                </p>
                <p style={{ color: '#fde68a', fontSize: 14 }}>
                  (상세 설명서 내용은 추후 전달해 주시면 이 영역에 그대로 반영됩니다.)
                </p>
                <p style={{ marginBottom: 0 }}>
                  아래의 <strong>‘분노’</strong> 또는 <strong>‘두려움’</strong> 버튼을 누르면, 해당 글씨가 적힌 연등이 냇물에 띄워져 하류로 천천히 흘러가며 사라집니다.
                </p>
              </div>
            </div>
          )}

          {/* 하단 '분노' / '두려움' 연등 띄우기 버튼 (3초 후에도 그대로 남아 언제든 선택 가능) */}
          <div
            style={{
              marginTop: showStreamGuide ? 20 : 0,
              paddingTop: showStreamGuide ? 18 : 0,
              borderTop: showStreamGuide ? '1px solid rgba(255, 255, 255, 0.14)' : 'none',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <span style={{ fontSize: 13, color: '#d6d3d1', textAlign: 'center' }}>
              연등에 실어 흘려보낼 마음을 선택해 주세요
            </span>
            <div style={{ display: 'flex', gap: 14 }}>
              <button
                onClick={() => handleLaunchBoat('분노')}
                style={{
                  flex: 1,
                  padding: '14px 18px',
                  borderRadius: 16,
                  background: 'linear-gradient(135deg, #991b1b 0%, #450a0a 100%)',
                  color: '#fef3c7',
                  border: '1.5px solid #f59e0b',
                  boxShadow: '0 4px 14px rgba(0, 0, 0, 0.35)',
                  fontSize: 17,
                  fontWeight: 700,
                  fontFamily: "'Noto Serif KR', serif",
                  letterSpacing: 2,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <span>🏮</span>
                <span>분노</span>
              </button>

              <button
                onClick={() => handleLaunchBoat('두려움')}
                style={{
                  flex: 1,
                  padding: '14px 18px',
                  borderRadius: 16,
                  background: 'linear-gradient(135deg, #1e3a8a 0%, #172554 100%)',
                  color: '#fef3c7',
                  border: '1.5px solid #60a5fa',
                  boxShadow: '0 4px 14px rgba(0, 0, 0, 0.35)',
                  fontSize: 17,
                  fontWeight: 700,
                  fontFamily: "'Noto Serif KR', serif",
                  letterSpacing: 2,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <span>🏮</span>
                <span>두려움</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. 오늘의 화두(명상 지혜) 팝업 모달 */}
      {showWisdom && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'auto',
            padding: 20,
            zIndex: 60,
          }}
          onClick={() => setShowWisdom(false)}
        >
          <div
            style={{
              maxWidth: 440,
              width: '100%',
              maxHeight: '100%',
              overflowY: 'auto',
              backgroundColor: '#fafaf9',
              borderRadius: 20,
              padding: '28px 24px',
              textAlign: 'center',
              boxShadow: '0 20px 40px rgba(0,0,0,0.25)',
              position: 'relative',
              border: '1px solid #e7e5e4',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <span style={{ fontSize: 36, display: 'block', marginBottom: 12 }}>🪷</span>
            <h3
              style={{
                fontFamily: "'Noto Serif KR', serif",
                fontSize: 20,
                color: '#44403c',
                marginBottom: 16,
              }}
            >
              오늘의 화두
            </h3>
            <p
              style={{
                fontFamily: "'Noto Serif KR', serif",
                fontSize: 16,
                lineHeight: 1.8,
                color: '#1c1917',
                marginBottom: 24,
                wordBreak: 'keep-all',
              }}
            >
              "{currentWisdom}"
            </p>
            <button
              onClick={() => setShowWisdom(false)}
              style={{
                padding: '10px 24px',
                borderRadius: 24,
                backgroundColor: '#78350f',
                color: '#ffffff',
                border: 'none',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              마음에 담기
            </button>
          </div>
        </div>
      )}

      {/* 4. 도움말 모달 */}
      {showHelp && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'auto',
            padding: 20,
            zIndex: 60,
          }}
          onClick={() => setShowHelp(false)}
        >
          <div
            style={{
              maxWidth: 480,
              width: '100%',
              maxHeight: '100%',
              overflowY: 'auto',
              backgroundColor: '#ffffff',
              borderRadius: 20,
              padding: '24px 20px',
              boxShadow: '0 20px 40px rgba(0,0,0,0.25)',
              position: 'relative',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setShowHelp(false)}
              style={{
                position: 'absolute',
                top: 20,
                right: 20,
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: '#64748b',
              }}
            >
              <X size={20} />
            </button>

            <h3
              style={{
                fontFamily: "'Noto Serif KR', serif",
                fontSize: 20,
                color: '#1e293b',
                marginBottom: 16,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <span>🪷</span> 삿상명상 안내
            </h3>

            <div style={{ fontSize: 14, color: '#475569', lineHeight: 1.7, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <p>
                복잡한 일상에서 벗어나 조용히 머물며 쉴 수 있는 3D 가상 도량입니다. 별도의 회원가입이나 설치 없이 언제든 웹 브라우저로 들어올 수 있습니다.
              </p>

              <div style={{ backgroundColor: '#f8fafc', padding: '14px 16px', borderRadius: 12 }}>
                <strong style={{ color: '#0f172a', display: 'block', marginBottom: 6 }}>조작 방법</strong>
                <ul style={{ paddingLeft: 18, margin: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <li><strong>이동:</strong> PC는 <code>WASD</code> 또는 방향키, 모바일은 화면 좌측 조이스틱</li>
                  <li><strong>시점:</strong> 마우스나 손가락으로 화면을 드래그하여 360도 둘러보기</li>
                  <li><strong>합장 & 좌선:</strong> <code>C</code>(합장 인사), <code>E</code>(방석 위 명상)</li>
                  <li><strong>상호작용:</strong> 대청마루의 풍경(종), 방석, 향로, 연못을 클릭해보세요.</li>
                </ul>
              </div>

              <p style={{ fontSize: 13, color: '#94a3b8' }}>
                💡 <strong>바이브 코딩 팁:</strong> 이 공간의 모든 건물과 자연물은 독립된 컴포넌트로 구성되어 있어, AI에게 새로운 요소(석탑, 불상, 차실 등)를 자연어로 추가해달라고 요청할 수 있습니다.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 5. 호칭 입력 팝업 모달 (첫 화면 '호칭입력' 및 입장 후 호칭 클릭 시 표시) */}
      {showNicknameModal && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.58)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'auto',
            padding: 20,
            zIndex: 60,
          }}
          onClick={() => setShowNicknameModal(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSaveNickname(false);
            }}
            style={{
              width: '100%',
              maxWidth: 360,
              backgroundColor: '#fafaf9',
              borderRadius: 22,
              padding: '28px 24px 24px',
              boxShadow: '0 24px 48px rgba(0, 0, 0, 0.35)',
              position: 'relative',
              border: '1.5px solid #e7e5e4',
              textAlign: 'center',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowNicknameModal(false)}
              style={{
                position: 'absolute',
                top: 16,
                right: 16,
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: '#78716c',
              }}
            >
              <X size={20} />
            </button>

            <span style={{ fontSize: 32, display: 'block', marginBottom: 8 }}>🪷</span>
            <h3
              style={{
                margin: '0 0 8px',
                fontFamily: "'Noto Serif KR', serif",
                fontSize: 20,
                fontWeight: 700,
                color: '#1c1917',
              }}
            >
              호칭 입력
            </h3>
            <p
              style={{
                margin: '0 0 18px',
                fontSize: 13,
                color: '#57534e',
                lineHeight: 1.6,
              }}
            >
              도량에서 캐릭터 위에 표시될 호칭을 입력해 주세요.
            </p>

            <input
              type="text"
              value={nicknameInput}
              onChange={(e) => setNicknameInput(e.target.value)}
              maxLength={16}
              autoFocus
              placeholder="호칭을 입력하세요 (최대 16자)"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '12px 14px',
                borderRadius: 12,
                border: '1.5px solid #d6d3d1',
                fontSize: 16,
                color: '#1c1917',
                backgroundColor: '#ffffff',
                outline: 'none',
                textAlign: 'center',
                fontFamily: "'Noto Serif KR', serif",
                marginBottom: 18,
              }}
            />

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="submit"
                style={{
                  flex: 1,
                  padding: '12px 14px',
                  borderRadius: 12,
                  backgroundColor: '#e7e5e4',
                  color: '#292524',
                  border: 'none',
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                확인
              </button>
              {!hasStarted && (
                <button
                  type="button"
                  onClick={() => handleSaveNickname(true)}
                  style={{
                    flex: 1.4,
                    padding: '12px 14px',
                    borderRadius: 12,
                    background: 'linear-gradient(135deg, #b45309 0%, #78350f 100%)',
                    color: '#fef3c7',
                    border: '1px solid #f59e0b',
                    fontSize: 14,
                    fontWeight: 700,
                    fontFamily: "'Noto Serif KR', serif",
                    cursor: 'pointer',
                  }}
                >
                  적용 후 바로시작
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* 6. 서원동산 파란 기둥 2m 잔디 위 '연등 띠지 소원 쓰기' 모달 */}
      {hasStarted && showWishModal && activeWishPillar !== null && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.56)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'auto',
            padding: 18,
            zIndex: 60,
          }}
          onClick={() => setShowWishModal(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmitWish();
            }}
            style={{
              width: '100%',
              maxWidth: 380,
              maxHeight: '100%',
              overflowY: 'auto',
              background: 'linear-gradient(180deg, #fffdf6 0%, #fef5dc 100%)',
              borderRadius: 22,
              padding: '24px 22px 20px',
              boxShadow: '0 24px 52px rgba(0, 0, 0, 0.42)',
              position: 'relative',
              border: '2px solid #d97706',
              textAlign: 'center',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowWishModal(false)}
              style={{
                position: 'absolute',
                top: 14,
                right: 14,
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: '#78716c',
              }}
            >
              <X size={20} />
            </button>

            <span style={{ fontSize: 32, display: 'block', marginBottom: 6 }}>🏮</span>
            <h3
              style={{
                margin: '0 0 6px',
                fontFamily: "'Noto Serif KR', serif",
                fontSize: 20,
                fontWeight: 700,
                color: '#7c2d12',
              }}
            >
              연등 띠지 소원 쓰기
            </h3>
            <p
              style={{
                margin: '0 0 16px',
                fontSize: 12.5,
                color: '#57534e',
                lineHeight: 1.6,
                wordBreak: 'keep-all',
              }}
            >
              소원을 적어 달면 바로 위 연등의 한지 띠지에 붓글씨로 새겨져 빛나며, 연등을 누르면 언제든 크게 볼 수 있습니다.
            </p>

            <input
              type="text"
              value={wishInput}
              onChange={(e) => setWishInput(e.target.value)}
              maxLength={30}
              autoFocus
              placeholder="마음속 소원을 적어주세요 (최대 30자)"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '12px 14px',
                borderRadius: 12,
                border: '1.5px solid #d97706',
                fontSize: 15,
                color: '#1c1917',
                backgroundColor: '#ffffff',
                outline: 'none',
                textAlign: 'center',
                fontFamily: "'Noto Serif KR', serif",
                marginBottom: 8,
              }}
            />

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 11,
                color: '#78716c',
                marginBottom: 16,
                padding: '0 4px',
              }}
            >
              <span>작성자 : {nickname}</span>
              <span>{wishInput.trim().length} / 30자</span>
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                onClick={() => setShowWishModal(false)}
                style={{
                  flex: 1,
                  padding: '11px 14px',
                  borderRadius: 12,
                  backgroundColor: '#e7e5e4',
                  color: '#292524',
                  border: 'none',
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                닫기
              </button>
              <button
                type="submit"
                disabled={!wishInput.trim()}
                style={{
                  flex: 1.6,
                  padding: '11px 14px',
                  borderRadius: 12,
                  background: wishInput.trim()
                    ? 'linear-gradient(135deg, #b91c1c 0%, #92400e 100%)'
                    : '#d6d3d1',
                  color: wishInput.trim() ? '#fef3c7' : '#78716c',
                  border: wishInput.trim() ? '1.5px solid #f59e0b' : 'none',
                  fontSize: 14,
                  fontWeight: 700,
                  fontFamily: "'Noto Serif KR', serif",
                  cursor: wishInput.trim() ? 'pointer' : 'not-allowed',
                }}
              >
                🏮 연등에 달기
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 7. 소원이 담긴 연등/띠지 클릭 시 한지 띠지를 크게 펼쳐 보여주는 감상 모달 */}
      {viewingWish && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.58)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'auto',
            padding: 20,
            zIndex: 60,
          }}
          onClick={() => setViewingWish(null)}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 320,
              maxHeight: '100%',
              overflowY: 'auto',
              background: 'linear-gradient(180deg, #fffdf5 0%, #fef4d4 60%, #fbe8b3 100%)',
              borderRadius: 18,
              padding: '28px 24px 24px',
              boxShadow: '0 24px 56px rgba(0, 0, 0, 0.45), 0 0 28px rgba(251, 191, 36, 0.25)',
              position: 'relative',
              border: '3px double #b91c1c',
              textAlign: 'center',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setViewingWish(null)}
              style={{
                position: 'absolute',
                top: 12,
                right: 12,
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: '#78350f',
              }}
            >
              <X size={20} />
            </button>

            <div style={{ fontSize: 30, marginBottom: 4 }}>🏮</div>
            <div
              style={{
                fontSize: 12,
                color: '#b91c1c',
                fontWeight: 700,
                letterSpacing: 3,
                fontFamily: "'Noto Serif KR', serif",
                marginBottom: 14,
              }}
            >
              서원동산 연등 소원지
            </div>

            <div
              style={{
                height: 1,
                background: 'linear-gradient(to right, transparent, rgba(185,28,28,0.45), transparent)',
                marginBottom: 18,
              }}
            />

            <p
              style={{
                margin: '0 0 20px',
                fontFamily: "'Noto Serif KR', serif",
                fontSize: 21,
                fontWeight: 700,
                lineHeight: 1.7,
                color: '#1c1917',
                wordBreak: 'keep-all',
              }}
            >
              “{viewingWish.text}”
            </p>

            <div
              style={{
                height: 1,
                background: 'linear-gradient(to right, transparent, rgba(180,83,9,0.35), transparent)',
                marginBottom: 14,
              }}
            />

            <div
              style={{
                fontFamily: "'Noto Serif KR', serif",
                fontSize: 14,
                fontWeight: 600,
                color: '#78350f',
                marginBottom: 18,
              }}
            >
              🪷 {viewingWish.author}
            </div>

            <button
              onClick={() => setViewingWish(null)}
              style={{
                padding: '9px 22px',
                borderRadius: 999,
                backgroundColor: '#78350f',
                color: '#fef3c7',
                border: '1px solid #f59e0b',
                fontSize: 13,
                fontWeight: 600,
                fontFamily: "'Noto Serif KR', serif",
                cursor: 'pointer',
              }}
            >
              함께 축원하기
            </button>
          </div>
        </div>
      )}

      {/* 8. 금강좌 앞 노란 단상 '발원초 밝히기' 소원 작성 모달 */}
      {hasStarted && showCandleModal && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.56)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'auto',
            padding: 18,
            zIndex: 60,
          }}
          onClick={() => setShowCandleModal(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmitCandle();
            }}
            style={{
              width: '100%',
              maxWidth: 380,
              maxHeight: '100%',
              overflowY: 'auto',
              background: 'linear-gradient(180deg, #fffef7 0%, #fef3c7 100%)',
              borderRadius: 22,
              padding: '24px 22px 20px',
              boxShadow: '0 24px 52px rgba(0, 0, 0, 0.42), 0 0 28px rgba(250, 204, 21, 0.25)',
              position: 'relative',
              border: '2px solid #ca8a04',
              textAlign: 'center',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowCandleModal(false)}
              style={{
                position: 'absolute',
                top: 14,
                right: 14,
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: '#78716c',
              }}
            >
              <X size={20} />
            </button>

            <span style={{ fontSize: 34, display: 'block', marginBottom: 6 }}>🕯️</span>
            <h3
              style={{
                margin: '0 0 6px',
                fontFamily: "'Noto Serif KR', serif",
                fontSize: 20,
                fontWeight: 700,
                color: '#854d0e',
              }}
            >
              발원초 밝히기
            </h3>
            <p
              style={{
                margin: '0 0 16px',
                fontSize: 12.5,
                color: '#57534e',
                lineHeight: 1.6,
                wordBreak: 'keep-all',
              }}
            >
              소원을 적으면 전통 한지 띠지가 감긴 발원초가 금강좌 노란 단상 위에 환하게 밝혀지며, 초를 누르면 언제든 크게 볼 수 있습니다.
            </p>

            <input
              type="text"
              value={candleInput}
              onChange={(e) => setCandleInput(e.target.value)}
              maxLength={30}
              autoFocus
              placeholder="발원할 소원을 적어주세요 (최대 30자)"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '12px 14px',
                borderRadius: 12,
                border: '1.5px solid #ca8a04',
                fontSize: 15,
                color: '#1c1917',
                backgroundColor: '#ffffff',
                outline: 'none',
                textAlign: 'center',
                fontFamily: "'Noto Serif KR', serif",
                marginBottom: 8,
              }}
            />

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 11,
                color: '#78716c',
                marginBottom: 16,
                padding: '0 4px',
              }}
            >
              <span>발원자 : {nickname}</span>
              <span>{candleInput.trim().length} / 30자</span>
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                onClick={() => setShowCandleModal(false)}
                style={{
                  flex: 1,
                  padding: '11px 14px',
                  borderRadius: 12,
                  backgroundColor: '#e7e5e4',
                  color: '#292524',
                  border: 'none',
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                닫기
              </button>
              <button
                type="submit"
                disabled={!candleInput.trim()}
                style={{
                  flex: 1.6,
                  padding: '11px 14px',
                  borderRadius: 12,
                  background: candleInput.trim()
                    ? 'linear-gradient(135deg, #ca8a04 0%, #854d0e 100%)'
                    : '#d6d3d1',
                  color: candleInput.trim() ? '#fefce8' : '#78716c',
                  border: candleInput.trim() ? '1.5px solid #fde047' : 'none',
                  fontSize: 14,
                  fontWeight: 700,
                  fontFamily: "'Noto Serif KR', serif",
                  cursor: candleInput.trim() ? 'pointer' : 'not-allowed',
                }}
              >
                🕯️ 발원초 밝히기
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 9. 밝혀진 발원초 클릭 시 한지 발원지를 크게 펼쳐 보여주는 감상 모달 */}
      {viewingCandle && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.58)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'auto',
            padding: 20,
            zIndex: 60,
          }}
          onClick={() => setViewingCandle(null)}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 320,
              maxHeight: '100%',
              overflowY: 'auto',
              background: 'linear-gradient(180deg, #fffef7 0%, #fef3c7 65%, #fde68a 100%)',
              borderRadius: 18,
              padding: '28px 24px 24px',
              boxShadow: '0 24px 56px rgba(0, 0, 0, 0.45), 0 0 32px rgba(250, 204, 21, 0.32)',
              position: 'relative',
              border: '3px double #b45309',
              textAlign: 'center',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setViewingCandle(null)}
              style={{
                position: 'absolute',
                top: 12,
                right: 12,
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: '#78350f',
              }}
            >
              <X size={20} />
            </button>

            <div style={{ fontSize: 32, marginBottom: 4 }}>🕯️</div>
            <div
              style={{
                fontSize: 12,
                color: '#b45309',
                fontWeight: 700,
                letterSpacing: 3,
                fontFamily: "'Noto Serif KR', serif",
                marginBottom: 14,
              }}
            >
              금강좌 발원초
            </div>

            <div
              style={{
                height: 1,
                background: 'linear-gradient(to right, transparent, rgba(180,83,9,0.45), transparent)',
                marginBottom: 18,
              }}
            />

            <p
              style={{
                margin: '0 0 20px',
                fontFamily: "'Noto Serif KR', serif",
                fontSize: 21,
                fontWeight: 700,
                lineHeight: 1.7,
                color: '#1c1917',
                wordBreak: 'keep-all',
              }}
            >
              “{viewingCandle.text}”
            </p>

            <div
              style={{
                height: 1,
                background: 'linear-gradient(to right, transparent, rgba(180,83,9,0.35), transparent)',
                marginBottom: 14,
              }}
            />

            <div
              style={{
                fontFamily: "'Noto Serif KR', serif",
                fontSize: 14,
                fontWeight: 600,
                color: '#78350f',
                marginBottom: 18,
              }}
            >
              🪷 {viewingCandle.author}
            </div>

            <button
              onClick={() => setViewingCandle(null)}
              style={{
                padding: '9px 22px',
                borderRadius: 999,
                backgroundColor: '#854d0e',
                color: '#fefce8',
                border: '1px solid #fde047',
                fontSize: 13,
                fontWeight: 600,
                fontFamily: "'Noto Serif KR', serif",
                cursor: 'pointer',
              }}
            >
              함께 발원하기
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
