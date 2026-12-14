import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { Sky } from '@react-three/drei';
import * as THREE from 'three';

// 결정적 해시 & 2D 부드러운 노이즈 (현실적인 한국 산맥 능선 생성용)
function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

// 산등성이(Ridge) + 다중 옥타브 FBM 조합으로 뾰족하지 않고 자연스러운 한국 산악 지형 생성
function mountainFbm(x: number, z: number): number {
  let sum = 0;
  let amp = 0.52;
  let freq = 1.0;
  for (let i = 0; i < 5; i++) {
    const n = valueNoise2(x * freq, z * freq);
    // Ridge 변환으로 자연스러운 산 능선과 계곡 형성
    const ridge = 1.0 - Math.abs(n * 2.0 - 1.0);
    sum += (n * 0.45 + ridge * ridge * 0.55) * amp;
    freq *= 2.07;
    amp *= 0.48;
  }
  return sum;
}

// (x, z) 좌표에서의 주변 산악 지형 높이 계산 (도량 중심 반경 ~46m 안쪽은 평지 0 유지)
function getMountainHeight(x: number, z: number): number {
  // 도량 활동 중심(법당과 서원동산 사이 x=-10, z=8) 기준 거리
  const cx = x + 10;
  const cz = z - 8;
  const dist = Math.hypot(cx, cz);

  // 법당(-7)과 금강좌(3.5) 뒤쪽(북쪽 -Z)은 더 가까이(z=-22 부근부터) 우아하게 산자락이 시작됨
  const northFactor = Math.max(0, Math.min(1, (-z - 8) / 36));
  const innerFlatRadius = 52 - northFactor * 16; // 북쪽은 36m부터, 남쪽은 52m부터 산자락 시작
  if (dist <= innerFlatRadius) return 0;

  const ramp = Math.min(1, (dist - innerFlatRadius) / 55);
  const smoothRamp = ramp * ramp * (3 - 2 * ramp);

  const farBoost = Math.min(1, Math.max(0, (dist - 85) / 110));
  // 북쪽(법당·금강좌 뒤쪽)에 가장 웅장한 주봉과 겹능선 병풍 형성
  const dirAngle = Math.atan2(cz, cx); // -PI/2 가 정북(-Z)
  const northWeight = 0.5 + 0.5 * Math.cos(dirAngle + Math.PI / 2); // 북쪽 1.0, 남쪽 0.0
  const maxPeakHeight = 20 + northWeight * 46 + farBoost * 26;

  // 큰 주봉 실루엣 + 세밀한 능선/계곡
  const macro = mountainFbm(x * 0.011 + 4.3, z * 0.011 - 2.7);
  const detail = mountainFbm(x * 0.032 - 1.8, z * 0.032 + 5.1);

  // 법당 뒤쪽(x=-4, z=-78)과 금강좌 뒤쪽(x=-38, z=-52), 동북쪽(x=36, z=-68) 주봉 강조
  const peak1 = Math.exp(-((x + 6) ** 2 / 1400 + (z + 82) ** 2 / 900)) * 34;
  const peak2 = Math.exp(-((x + 48) ** 2 / 1200 + (z + 52) ** 2 / 850)) * 30;
  const peak3 = Math.exp(-((x - 44) ** 2 / 1500 + (z + 68) ** 2 / 1000)) * 28;
  const farPeak = Math.exp(-((x + 24) ** 2 / 3600 + (z + 150) ** 2 / 1800)) * 48;

  const rawHeight = (macro * 0.78 + detail * 0.22) * maxPeakHeight + peak1 + peak2 + peak3 + farPeak;
  return Math.max(0, rawHeight * smoothRamp - 0.15);
}

export const Environment: React.FC = () => {
  const particlesRef = useRef<THREE.Points>(null);
  const cloudMatRef = useRef<THREE.ShaderMaterial>(null);
  const pineTrunkInstRef = useRef<THREE.InstancedMesh>(null);
  const pineLeaf1InstRef = useRef<THREE.InstancedMesh>(null);
  const pineLeaf2InstRef = useRef<THREE.InstancedMesh>(null);

  // 1. 360° 3겹 다층 현실 산맥 지형 메쉬 생성 (법당·금강좌 뒤쪽 웅장한 병풍 산맥)
  const { mountainGeo, mountainMat } = useMemo(() => {
    const size = 440;
    const segments = 150;
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);

    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      // 도량 중심(-10, 0, 8)을 기준으로 산맥 링 배치
      const x = posAttr.getX(i) - 10;
      const z = posAttr.getZ(i) + 8;
      const y = getMountainHeight(x, z);
      posAttr.setXYZ(i, x, y - 0.08, z);
    }
    geo.computeVertexNormals();

    // 고도·경사·햇빛·계곡 운무·푸른 대기 원근감(Aerial Perspective)이 어우러진 현실 산악 셰이더
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: new THREE.Vector3(55, 34, 48).normalize() },
        uSkyHorizon: { value: new THREE.Color('#cfe1f2') },
        uFarHaze: { value: new THREE.Color('#9ab8d4') },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec3 vNormal;

        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uSkyHorizon;
        uniform vec3 uFarHaze;
        varying vec3 vWorldPos;
        varying vec3 vNormal;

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
          // 도량 평지 영역은 Ground 잔디가 보이도록 자연스럽게 투명/숨김 처리
          if (vWorldPos.y < 0.05) discard;

          vec3 N = normalize(vNormal);
          float h = vWorldPos.y;
          float n1 = noise2(vWorldPos.xz * 0.09);
          float n2 = noise2(vWorldPos.xz * 0.34 + vec2(4.1, 2.7));
          float forestDetail = n1 * 0.65 + n2 * 0.35;

          // 1. 고도와 식생에 따른 산림 색상 (기슭 짙은 소나무 -> 중턱 활엽/소나무 -> 능선 연녹/바위)
          vec3 lowForest = vec3(0.18, 0.32, 0.18);
          vec3 midForest = vec3(0.25, 0.40, 0.22);
          vec3 sunlitRidge = vec3(0.36, 0.49, 0.26);
          vec3 rockColor = vec3(0.49, 0.48, 0.46);
          vec3 darkRock = vec3(0.32, 0.33, 0.34);

          vec3 vegColor = mix(lowForest, midForest, smoothstep(2.0, 26.0, h));
          vegColor = mix(vegColor, sunlitRidge, smoothstep(18.0, 52.0, h) * forestDetail);
          vegColor *= 0.84 + 0.30 * forestDetail;

          // 2. 가파른 경사면과 높은 능선 바위 암봉 노출
          float slope = 1.0 - clamp(N.y, 0.0, 1.0);
          float rockMask = smoothstep(0.24, 0.48, slope + smoothstep(26.0, 62.0, h) * 0.16 + (n2 - 0.5) * 0.12);
          vec3 rockShade = mix(darkRock, rockColor, forestDetail);
          vec3 baseAlbedo = mix(vegColor, rockShade, rockMask);

          // 3. 따뜻한 오후 태양광 + 하늘 반사광(그늘진 계곡은 은은한 푸른 그림자)
          float NdotL = clamp(dot(N, uSunDir), 0.0, 1.0);
          float softDiff = 0.38 + 0.62 * NdotL;
          vec3 sunTint = mix(vec3(0.76, 0.84, 0.94), vec3(1.04, 0.99, 0.92), NdotL);
          vec3 litColor = baseAlbedo * softDiff * sunTint;

          // 4. 계곡 아래쪽 산허리에 은은하게 깔리는 옅은 흰 산안개(운무)
          float camDist = length(vWorldPos - cameraPosition);
          float valleyMist = (1.0 - smoothstep(1.5, 16.0, h)) * smoothstep(42.0, 110.0, camDist) * 0.36;
          litColor = mix(litColor, uSkyHorizon, valleyMist);

          // 5. 거리에 따른 현실적인 푸른 대기 원근감 (근경 선명 -> 중경 청록 -> 원경 하늘과 자연스럽게 융합)
          float midFog = smoothstep(52.0, 165.0, camDist) * 0.58;
          litColor = mix(litColor, uFarHaze, midFog);

          float farFog = smoothstep(135.0, 240.0, camDist) * 0.65;
          litColor = mix(litColor, uSkyHorizon, farFog);

          gl_FragColor = vec4(litColor, 1.0);
        }
      `,
    });

    return { mountainGeo: geo, mountainMat: mat };
  }, []);

  // 2. 법당 & 금강좌 뒤쪽 산기슭을 울창하게 채우는 소나무/전나무 숲 (180그루 InstancedMesh)
  const forestTrees = useMemo(() => {
    const list: { x: number; y: number; z: number; scale: number; rot: number }[] = [];
    for (let i = 0; i < 180; i++) {
      // 북쪽(-Z), 서북쪽, 동북쪽 산기슭에 집중 배치하여 법당과 금강좌 뒤쪽을 울창하게 감쌈
      const r1 = hash2(i * 1.7, 3.1);
      const r2 = hash2(i * 2.9, 7.3);
      const r3 = hash2(i * 4.3, 11.7);

      const angle = -Math.PI * 0.92 + r1 * Math.PI * 0.84; // 서북 ~ 정북 ~ 동북 부채꼴
      const dist = 26 + r2 * 44; // 26m ~ 70m 산기슭
      const x = -10 + Math.cos(angle) * dist * 1.25;
      const z = 4 + Math.sin(angle) * dist;

      // 법당/서원동산/금강좌 영역 침범 방지
      if (z > -14 && x > -42 && x < 24) continue;
      if (Math.hypot(x - (-24), z - 12) < 17.5) continue;

      const y = getMountainHeight(x, z);
      if (y > 22) continue;

      list.push({
        x,
        y: Math.max(0, y - 0.15),
        z,
        scale: 1.05 + r3 * 1.15,
        rot: r1 * Math.PI * 2,
      });
    }
    return list;
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    const trunk = pineTrunkInstRef.current;
    const leaf1 = pineLeaf1InstRef.current;
    const leaf2 = pineLeaf2InstRef.current;
    if (!trunk || !leaf1 || !leaf2) return;

    forestTrees.forEach((t, i) => {
      dummy.position.set(t.x, t.y + 1.4 * t.scale, t.z);
      dummy.rotation.set(0, t.rot, 0);
      dummy.scale.set(t.scale, t.scale, t.scale);
      dummy.updateMatrix();
      trunk.setMatrixAt(i, dummy.matrix);

      dummy.position.set(t.x, t.y + 3.0 * t.scale, t.z);
      dummy.updateMatrix();
      leaf1.setMatrixAt(i, dummy.matrix);

      dummy.position.set(t.x, t.y + 4.3 * t.scale, t.z);
      dummy.scale.set(t.scale * 0.78, t.scale * 0.85, t.scale * 0.78);
      dummy.updateMatrix();
      leaf2.setMatrixAt(i, dummy.matrix);
    });

    trunk.instanceMatrix.needsUpdate = true;
    leaf1.instanceMatrix.needsUpdate = true;
    leaf2.instanceMatrix.needsUpdate = true;
  }, [forestTrees, dummy]);

  // 3. 하늘 위를 천천히 흘러가는 현실적인 솜구름 스카이 돔 셰이더
  const cloudShaderMat = useMemo(() => {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec3 vWorldDir;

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

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 5; i++) {
            v += a * noise2(p);
            p = rot * p * 2.04;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          float elev = vWorldDir.y;
          if (elev < 0.03) discard;

          // 구름층 평면 투영 UV (하늘 높이에 따라 자연스러운 원근감)
          vec2 cloudUv = vWorldDir.xz / (elev + 0.24) * 1.45;
          cloudUv += vec2(uTime * 0.008, uTime * 0.003);

          float c1 = fbm(cloudUv);
          float c2 = fbm(cloudUv * 2.1 - vec2(uTime * 0.004, 1.7));
          float density = smoothstep(0.46, 0.78, c1 * 0.75 + c2 * 0.25);

          // 지평선과 천정 부근 부드러운 블렌딩
          float horizonFade = smoothstep(0.04, 0.22, elev);
          float alpha = density * horizonFade * 0.76;

          // 햇빛 받는 구름 윗면(크림 화이트)과 부드러운 푸른 구름 그림자
          vec3 cloudLight = vec3(1.0, 0.99, 0.97);
          vec3 cloudShadow = vec3(0.76, 0.83, 0.91);
          vec3 col = mix(cloudShadow, cloudLight, smoothstep(0.35, 0.78, c2 + 0.18));

          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
    });
  }, []);

  // 4. 허공에 부유하는 은은한 꽃잎/빛가루 파티클
  const count = 70;
  const { positions, randomSpeeds } = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const speeds = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      pos[i * 3 + 0] = (Math.random() - 0.5) * 36;
      pos[i * 3 + 1] = 0.5 + Math.random() * 8;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 36;

      speeds[i * 3 + 0] = (Math.random() - 0.5) * 0.4;
      speeds[i * 3 + 1] = -0.15 - Math.random() * 0.2;
      speeds[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
    }

    return { positions: pos, randomSpeeds: speeds };
  }, []);

  const petalMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader: `
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(24.0 * (100.0 / -mvPosition.z), 2.0, 32.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        void main() {
          vec2 coord = gl_PointCoord - vec2(0.5);
          float d = length(coord);
          if (d > 0.5) discard;
          float alpha = smoothstep(0.5, 0.1, d) * 0.65;
          gl_FragColor = vec4(0.98, 0.81, 0.91, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
    });
  }, []);

  useFrame((state, delta) => {
    const time = state.clock.getElapsedTime();

    if (cloudMatRef.current) {
      cloudMatRef.current.uniforms.uTime.value = time;
    }

    if (particlesRef.current) {
      const posAttr = particlesRef.current.geometry.attributes.position as THREE.BufferAttribute;
      const array = posAttr.array as Float32Array;

      for (let i = 0; i < count; i++) {
        array[i * 3 + 0] += Math.sin(time + i) * 0.015;
        array[i * 3 + 1] += randomSpeeds[i * 3 + 1] * delta;
        array[i * 3 + 2] += Math.cos(time + i) * 0.015;

        if (array[i * 3 + 1] < 0.1) {
          array[i * 3 + 1] = 7.5;
          array[i * 3 + 0] = (Math.random() - 0.5) * 36;
          array[i * 3 + 2] = (Math.random() - 0.5) * 36;
        }
      }
      posAttr.needsUpdate = true;
    }
  });

  return (
    <>
      {/* 1. 산사의 원경 대기 안개 (도량은 맑고, 먼 산맥은 하늘빛으로 은은하게 어우러짐) */}
      <fog attach="fog" args={['#cfe1f2', 68, 285]} />

      {/* 2. 청명하고 현실적인 푸른 하늘 */}
      <Sky
        distance={420}
        sunPosition={[55, 34, 48]}
        turbidity={4.2}
        rayleigh={1.65}
        mieCoefficient={0.0035}
        mieDirectionalG={0.82}
      />

      {/* 2-B. 산 능선 위로 천천히 흐르는 입체 솜구름 하늘 돔 */}
      <mesh position={[0, -5, 0]} frustumCulled={false}>
        <sphereGeometry args={[320, 32, 24]} />
        <primitive object={cloudShaderMat} ref={cloudMatRef} attach="material" />
      </mesh>

      {/* 2-C. 법당과 금강좌 뒤쪽을 병풍처럼 감싸 안는 다층 현실 산맥 */}
      <mesh geometry={mountainGeo} material={mountainMat} receiveShadow frustumCulled={false} />

      {/* 2-D. 법당·금강좌 뒤쪽 산기슭 울창한 소나무/전나무 숲 (180그루 InstancedMesh) */}
      <instancedMesh
        ref={pineTrunkInstRef}
        args={[undefined, undefined, forestTrees.length]}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.16, 0.28, 2.8, 7]} />
        <meshStandardMaterial color="#4a3728" roughness={0.95} />
      </instancedMesh>
      <instancedMesh
        ref={pineLeaf1InstRef}
        args={[undefined, undefined, forestTrees.length]}
        frustumCulled={false}
      >
        <coneGeometry args={[1.65, 2.6, 7]} />
        <meshStandardMaterial color="#214626" roughness={0.88} />
      </instancedMesh>
      <instancedMesh
        ref={pineLeaf2InstRef}
        args={[undefined, undefined, forestTrees.length]}
        frustumCulled={false}
      >
        <coneGeometry args={[1.3, 2.2, 7]} />
        <meshStandardMaterial color="#2e5c34" roughness={0.86} />
      </instancedMesh>

      {/* 3. 햇살 조명 (따뜻한 오후 햇빛 & 부드러운 그림자) */}
      <directionalLight
        position={[32, 36, 26]}
        intensity={1.85}
        color="#fff5e8"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-28}
        shadow-camera-right={28}
        shadow-camera-top={28}
        shadow-camera-bottom={-28}
        shadow-camera-near={0.5}
        shadow-camera-far={90}
        shadow-bias={-0.0005}
      />

      {/* 4. 하늘과 땅의 반사광 (Hemisphere Light) */}
      <hemisphereLight args={['#dbeafe', '#4d5d43', 0.9]} />

      {/* 5. 은은한 전체 환경광 */}
      <ambientLight intensity={0.5} color="#ffffff" />

      {/* 6. 공중에 나부끼는 꽃잎/빛가루 */}
      <points ref={particlesRef} material={petalMaterial}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={count}
            array={positions}
            itemSize={3}
          />
        </bufferGeometry>
      </points>
    </>
  );
};
