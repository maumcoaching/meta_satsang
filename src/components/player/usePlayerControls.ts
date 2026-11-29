import { useEffect, useRef } from 'react';

export interface PlayerControlsState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  jump: boolean;
  meditate: boolean;
  bow: boolean;
  prostrate: boolean;
  joystickX: number;
  joystickY: number;
  playerX: number;
  playerZ: number;
  inStreamZone: boolean;
}

// 싱글톤 상태로 모바일 조이스틱과 키보드 입력을 공유
export const sharedControls: PlayerControlsState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  jump: false,
  meditate: false,
  bow: false,
  prostrate: false,
  joystickX: 0,
  joystickY: 0,
  playerX: 0,
  playerZ: 34.5,
  inStreamZone: false,
};

type StreamZoneListener = (inZone: boolean) => void;
const streamZoneListeners = new Set<StreamZoneListener>();

export function setStreamZoneActive(inZone: boolean) {
  if (sharedControls.inStreamZone !== inZone) {
    sharedControls.inStreamZone = inZone;
    for (const cb of streamZoneListeners) cb(inZone);
  }
}

export function subscribeStreamZone(cb: StreamZoneListener) {
  streamZoneListeners.add(cb);
  cb(sharedControls.inStreamZone);
  return () => {
    streamZoneListeners.delete(cb);
  };
}

type BoatLaunchListener = (label: '분노' | '두려움') => void;
const boatLaunchListeners = new Set<BoatLaunchListener>();

export function triggerPaperBoat(label: '분노' | '두려움') {
  for (const cb of boatLaunchListeners) cb(label);
}

export function subscribePaperBoat(cb: BoatLaunchListener) {
  boatLaunchListeners.add(cb);
  return () => {
    boatLaunchListeners.delete(cb);
  };
}

export function usePlayerControls() {
  const controls = useRef(sharedControls);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 텍스트 입력 중일 때는 조작 무시
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)) return;

      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          sharedControls.forward = true;
          break;
        case 'KeyS':
        case 'ArrowDown':
          sharedControls.backward = true;
          break;
        case 'KeyA':
        case 'ArrowLeft':
          sharedControls.left = true;
          break;
        case 'KeyD':
        case 'ArrowRight':
          sharedControls.right = true;
          break;
        case 'Space':
          sharedControls.jump = true;
          break;
        case 'KeyE':
          sharedControls.meditate = !sharedControls.meditate;
          if (sharedControls.meditate) sharedControls.bow = false;
          break;
        case 'KeyC':
          sharedControls.bow = !sharedControls.bow;
          if (sharedControls.bow) sharedControls.meditate = false;
          break;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          sharedControls.forward = false;
          break;
        case 'KeyS':
        case 'ArrowDown':
          sharedControls.backward = false;
          break;
        case 'KeyA':
        case 'ArrowLeft':
          sharedControls.left = false;
          break;
        case 'KeyD':
        case 'ArrowRight':
          sharedControls.right = false;
          break;
        case 'Space':
          sharedControls.jump = false;
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  return controls;
}
