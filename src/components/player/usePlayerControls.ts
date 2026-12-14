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
  sit: boolean;
  joystickX: number;
  joystickY: number;
  playerX: number;
  playerZ: number;
  inStreamZone: boolean;
  started: boolean;
  tourActive: boolean;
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
  sit: false,
  joystickX: 0,
  joystickY: 0,
  playerX: 0,
  playerZ: 34.5,
  inStreamZone: false,
  started: false,
  tourActive: false,
};

export interface TourStatus {
  active: boolean;
  label: string;
}

let currentTourStatus: TourStatus = { active: false, label: '' };
const tourStatusListeners = new Set<(status: TourStatus) => void>();
const tourCommandListeners = new Set<(cmd: 'start' | 'stop') => void>();

export function setTourStatus(active: boolean, label: string) {
  sharedControls.tourActive = active;
  if (currentTourStatus.active !== active || currentTourStatus.label !== label) {
    currentTourStatus = { active, label };
    for (const cb of tourStatusListeners) cb(currentTourStatus);
  }
}

export function subscribeTourStatus(cb: (status: TourStatus) => void) {
  tourStatusListeners.add(cb);
  cb(currentTourStatus);
  return () => {
    tourStatusListeners.delete(cb);
  };
}

export function startAutoTour() {
  sharedControls.started = true;
  sharedControls.tourActive = true;
  for (const cb of tourCommandListeners) cb('start');
}

export function stopAutoTour() {
  sharedControls.tourActive = false;
  for (const cb of tourCommandListeners) cb('stop');
}

export function subscribeTourCommand(cb: (cmd: 'start' | 'stop') => void) {
  tourCommandListeners.add(cb);
  return () => {
    tourCommandListeners.delete(cb);
  };
}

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

export interface BurnTissuePayload {
  label: string;
  originX: number;
  originY: number;
  originZ: number;
  facingRot: number;
}

type BurnTissueListener = (payload: BurnTissuePayload) => void;
const burnTissueListeners = new Set<BurnTissueListener>();

export function triggerBurnTissue(payload: BurnTissuePayload) {
  for (const cb of burnTissueListeners) cb(payload);
}

export function subscribeBurnTissue(cb: BurnTissueListener) {
  burnTissueListeners.add(cb);
  return () => {
    burnTissueListeners.delete(cb);
  };
}

// =========================================================================
// 서원동산 파란 기둥 지름 2m 잔디 & 연등 소원 띠지 공유 상태
// =========================================================================
export interface WishLanternItem {
  id: string;
  pillarId: number;
  lanternIndex: number;
  text: string;
  author: string;
  createdAt: number;
  /** 방금 작성되어 떠오르며 매달리는 애니메이션 연출 여부 */
  justCreated?: boolean;
}

const WISH_STORAGE_KEY = 'sansa_seowon_wishes_v1';

function loadSavedWishes(): WishLanternItem[] {
  try {
    const raw = localStorage.getItem(WISH_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (w) =>
          w &&
          typeof w.id === 'string' &&
          typeof w.lanternIndex === 'number' &&
          typeof w.text === 'string'
      );
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function saveWishes(list: WishLanternItem[]) {
  try {
    const clean = list.map(({ justCreated: _ignore, ...rest }) => rest);
    localStorage.setItem(WISH_STORAGE_KEY, JSON.stringify(clean.slice(-144)));
  } catch {
    // ignore storage errors
  }
}

let activeWishPillarId: number | null = null;
const wishPillarListeners = new Set<(pillarId: number | null) => void>();

export function setActiveWishPillar(pillarId: number | null) {
  if (activeWishPillarId !== pillarId) {
    activeWishPillarId = pillarId;
    for (const cb of wishPillarListeners) cb(pillarId);
  }
}

export function subscribeActiveWishPillar(cb: (pillarId: number | null) => void) {
  wishPillarListeners.add(cb);
  cb(activeWishPillarId);
  return () => {
    wishPillarListeners.delete(cb);
  };
}

let wishList: WishLanternItem[] = loadSavedWishes();
const wishListListeners = new Set<(wishes: WishLanternItem[]) => void>();

export function getWishLanterns(): WishLanternItem[] {
  return wishList;
}

export function addWishLantern(item: WishLanternItem) {
  if (wishList.some((w) => w.id === item.id)) return;
  wishList = [...wishList, item];
  saveWishes(wishList);
  for (const cb of wishListListeners) cb(wishList);
}

export function subscribeWishLanterns(cb: (wishes: WishLanternItem[]) => void) {
  wishListListeners.add(cb);
  cb(wishList);
  return () => {
    wishListListeners.delete(cb);
  };
}

const wishViewerListeners = new Set<(wish: WishLanternItem) => void>();

export function openWishViewer(wish: WishLanternItem) {
  for (const cb of wishViewerListeners) cb(wish);
}

export function subscribeWishViewer(cb: (wish: WishLanternItem) => void) {
  wishViewerListeners.add(cb);
  return () => {
    wishViewerListeners.delete(cb);
  };
}

// =========================================================================
// 금강좌 앞 노란 단상 잔디 & 발원초 밝히기 공유 상태
// =========================================================================
export interface WishCandleItem {
  id: string;
  slotIndex: number;
  text: string;
  author: string;
  createdAt: number;
  justCreated?: boolean;
}

const CANDLE_STORAGE_KEY = 'sansa_geumgang_candles_v1';

function loadSavedCandles(): WishCandleItem[] {
  try {
    const raw = localStorage.getItem(CANDLE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (c) =>
          c &&
          typeof c.id === 'string' &&
          typeof c.slotIndex === 'number' &&
          typeof c.text === 'string'
      );
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function saveCandles(list: WishCandleItem[]) {
  try {
    const clean = list.map(({ justCreated: _ignore, ...rest }) => rest);
    localStorage.setItem(CANDLE_STORAGE_KEY, JSON.stringify(clean.slice(-24)));
  } catch {
    // ignore storage errors
  }
}

let onCandleGrass = false;
const candleGrassListeners = new Set<(onGrass: boolean) => void>();

export function setOnCandleGrass(active: boolean) {
  if (onCandleGrass !== active) {
    onCandleGrass = active;
    for (const cb of candleGrassListeners) cb(active);
  }
}

export function subscribeOnCandleGrass(cb: (onGrass: boolean) => void) {
  candleGrassListeners.add(cb);
  cb(onCandleGrass);
  return () => {
    candleGrassListeners.delete(cb);
  };
}

let candleList: WishCandleItem[] = loadSavedCandles();
const candleListListeners = new Set<(candles: WishCandleItem[]) => void>();

export function getWishCandles(): WishCandleItem[] {
  return candleList;
}

export function addWishCandle(item: WishCandleItem) {
  if (candleList.some((c) => c.id === item.id)) return;
  // 같은 슬롯에 기존 초가 있으면 새 발원초로 자연스럽게 교체 (최대 24개 유지)
  const filtered = candleList.filter((c) => c.slotIndex !== item.slotIndex);
  candleList = [...filtered, item];
  saveCandles(candleList);
  for (const cb of candleListListeners) cb(candleList);
}

export function subscribeWishCandles(cb: (candles: WishCandleItem[]) => void) {
  candleListListeners.add(cb);
  cb(candleList);
  return () => {
    candleListListeners.delete(cb);
  };
}

const candleViewerListeners = new Set<(candle: WishCandleItem) => void>();

export function openCandleViewer(candle: WishCandleItem) {
  for (const cb of candleViewerListeners) cb(candle);
}

export function subscribeCandleViewer(cb: (candle: WishCandleItem) => void) {
  candleViewerListeners.add(cb);
  return () => {
    candleViewerListeners.delete(cb);
  };
}

export function usePlayerControls() {
  const controls = useRef(sharedControls);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 시작 화면이거나 텍스트 입력 중일 때는 조작 무시
      if (!sharedControls.started) return;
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
        case 'KeyE':
          sharedControls.meditate = !sharedControls.meditate;
          if (sharedControls.meditate) {
            sharedControls.bow = false;
            sharedControls.sit = false;
          }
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
