import React, { useState, useEffect } from 'react';
import { Volume2, VolumeX, Bell, HelpCircle, Sparkles, X } from 'lucide-react';
import { sound } from '../audio/SoundEffects';
import { multiplayer } from '../multiplayer/MultiplayerService';
import {
  subscribeStreamZone,
  triggerPaperBoat,
} from '../player/usePlayerControls';

const SERENE_NAMES = [
  '고요한 구름',
  '맑은 바람',
  '다정한 솔잎',
  '달빛 연못',
  '새벽 이슬',
  '차분한 바위',
  '따뜻한 햇살',
  '은은한 녹차',
  '푸른 이끼',
  '평온한 대숲',
];

const ZEN_MESSAGES = [
  '지나간 일에 얽매이지 말고, 오지 않은 일에 불안해하지 마라. 지금 이 순간 여기에 머물라.',
  '마음이 고요하면 온 세상이 함께 평온해집니다.',
  '흐르는 물은 앞을 다투지 않고 고요히 바다로 흘러갑니다.',
  '가장 깊은 호흡으로 오늘 하루 애쓴 나 자신을 따뜻하게 안아주세요.',
  '비우면 비로소 새로운 평화가 채워집니다.',
  '흔들리는 것은 바람이 아니라, 그 바람을 바라보는 내 마음일 뿐입니다.',
];

export const OverlayUI: React.FC = () => {
  const [nickname, setNickname] = useState('');
  const [onlineCount, setOnlineCount] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showWisdom, setShowWisdom] = useState(false);
  const [currentWisdom, setCurrentWisdom] = useState('');
  const [inStreamZone, setInStreamZone] = useState(false);
  const [showStreamGuide, setShowStreamGuide] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkMobile = () => {
      const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
      const isMobileUA = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
      setIsMobile(isCoarsePointer || isMobileUA || window.innerWidth < 850);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);

    // 닉네임 연동 및 멀티플레이어 접속자 수 구독
    setNickname(multiplayer.getNickname());
    const unsub = multiplayer.subscribeCount((count) => {
      setOnlineCount(count);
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
      window.removeEventListener('resize', checkMobile);
      unsub();
      unsubZone();
      if (guideTimer !== null) window.clearTimeout(guideTimer);
    };
  }, []);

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
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 20 }}>
      {/* 1. 상단 헤더 바 */}
      <header
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          padding: '16px 20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: 'linear-gradient(to bottom, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0) 100%)',
        }}
      >
        {/* 좌측 타이틀 & 사용자 닉네임 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <span style={{ fontSize: 20 }}>🪷</span>
            <h1
              style={{
                fontSize: 16,
                fontWeight: 600,
                color: '#ffffff',
                letterSpacing: 1.5,
                textShadow: '0 2px 8px rgba(0,0,0,0.4)',
                fontFamily: "'Noto Serif KR', serif",
              }}
            >
              삿상명상
            </h1>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                backgroundColor: '#4ade80',
                display: 'inline-block',
                boxShadow: '0 0 8px #4ade80',
              }}
            />
            <span
              style={{
                fontSize: 11,
                color: '#e2e8f0',
                textShadow: '0 1px 4px rgba(0,0,0,0.5)',
              }}
            >
              <strong>{nickname}</strong> &nbsp;·&nbsp; 함께하는 이: <strong>{onlineCount}명</strong>
            </span>
          </div>
        </div>

        {/* 우측 퀵 컨트롤 버튼들 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, pointerEvents: 'auto' }}>
          {/* 범종 / 싱잉볼 버튼 */}
          <button
            onClick={handleBellClick}
            title="풍경/종소리 울리기"
            style={{
              padding: '8px 12px',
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
            <Bell size={18} />
          </button>

          {/* 오늘의 화두 (명상 메시지) */}
          <button
            onClick={handleOpenWisdom}
            title="오늘의 화두 보기"
            style={{
              padding: '8px 12px',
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
            <Sparkles size={18} />
          </button>

          {/* 소리 토글 버튼 */}
          <button
            onClick={handleToggleSound}
            title={isMuted ? '음소거 해제' : '음소거'}
            style={{
              padding: '8px 12px',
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
            {isMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>

          {/* 도움말 버튼 */}
          <button
            onClick={() => setShowHelp(true)}
            title="도움말 및 조작법"
            style={{
              padding: '8px 12px',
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
            <HelpCircle size={18} />
          </button>
        </div>
      </header>

      {/* 2. 하단 조작 가이드 안내 (컴퓨터 전용 — 휴대폰에서는 표시하지 않음) */}
      {!isMobile && (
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

      {/* 2-B. 개천 다리 상류 양쪽 3m 구역 진입 시: 설명서는 3초 후 사라지고 '분노' / '두려움' 버튼만 남음 */}
      {inStreamZone && (
        <div
          style={{
            position: 'absolute',
            top: showStreamGuide ? 82 : 'auto',
            bottom: 92,
            left: 24,
            width: 'calc(46vw)',
            minWidth: 300,
            maxWidth: 580,
            backgroundColor: showStreamGuide ? 'rgba(28, 25, 23, 0.86)' : 'rgba(28, 25, 23, 0.72)',
            backdropFilter: 'blur(12px)',
            borderRadius: 24,
            border: '1.5px solid rgba(245, 158, 11, 0.45)',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
            padding: showStreamGuide ? '28px 26px' : '16px 20px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            pointerEvents: 'auto',
            color: '#fafaf9',
            transition: 'all 0.35s ease',
          }}
        >
          {/* 상단 제목 및 설명 본문 영역 (진입 후 3초 동안만 표시되고 사라짐) */}
          {showStreamGuide && (
            <div style={{ overflowY: 'auto', paddingRight: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                <span style={{ fontSize: 24 }}>⛵</span>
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
                  이곳은 마음속에 머물고 있는 무거운 감정들을 종이배에 실어 맑은 시냇물에 흘려보내는 공간입니다.
                </p>
                <p style={{ color: '#fde68a', fontSize: 14 }}>
                  (상세 설명서 내용은 추후 전달해 주시면 이 영역에 그대로 반영됩니다.)
                </p>
                <p style={{ marginBottom: 0 }}>
                  아래의 <strong>‘분노’</strong> 또는 <strong>‘두려움’</strong> 버튼을 누르면, 해당 글씨가 적힌 종이배가 냇물에 띄워져 하류로 천천히 흘러가며 사라집니다.
                </p>
              </div>
            </div>
          )}

          {/* 하단 '분노' / '두려움' 종이배 띄우기 버튼 (3초 후에도 그대로 남아 언제든 선택 가능) */}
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
              흘려보낼 마음을 선택해 주세요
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
                <span>⛵</span>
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
                <span>⛵</span>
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
            padding: 24,
          }}
          onClick={() => setShowWisdom(false)}
        >
          <div
            style={{
              maxWidth: 440,
              width: '100%',
              backgroundColor: '#fafaf9',
              borderRadius: 20,
              padding: '32px 28px',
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
            padding: 24,
          }}
          onClick={() => setShowHelp(false)}
        >
          <div
            style={{
              maxWidth: 480,
              width: '100%',
              backgroundColor: '#ffffff',
              borderRadius: 20,
              padding: '28px 24px',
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
    </div>
  );
};
