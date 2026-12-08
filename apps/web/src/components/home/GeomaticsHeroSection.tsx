"use client";

import { useEffect, useRef } from "react";
import { useLocale } from "next-intl";
import * as THREE from "three";
import { feature } from "topojson-client";
import world from "world-atlas/countries-50m.json";
import { DEFAULT_GEOMATICS_COPY, type HeroSettings } from "@/features/homepage/hero/types";

type Position = [number, number];
type GeoFeature = { geometry: { type: string; coordinates: unknown } | null };
const land = feature(world as never, (world as unknown as { objects: { countries: never } }).objects.countries) as unknown as { features: GeoFeature[] };

export function GeomaticsHeroSection({ hero }: { hero: HeroSettings; tenantName: string }) {
  const locale = useLocale();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const copy = hero.geomatics ?? DEFAULT_GEOMATICS_COPY;
  // Older tenant payloads can contain an incomplete nested geomatics object.
  // Keep the public homepage renderable even when headline/description is absent.
  const headline = typeof copy.headline === "string" && copy.headline.trim()
    ? copy.headline.trim()
    : "Geo Top";
  const description = typeof copy.description === "string"
    ? copy.description
    : DEFAULT_GEOMATICS_COPY.description;

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.closest<HTMLElement>(".geo-top-hero");
    if (!canvas || !host) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.z = 6.2;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const root = new THREE.Group();
    const globe = new THREE.Group();
    root.add(globe);
    scene.add(root);
    globe.rotation.set(0.35, -2.1, 0);

    const palette = () => {
      const style = getComputedStyle(host);
      const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
      return {
        primary: new THREE.Color(read("--brand-primary", "#d87b63")),
        secondary: new THREE.Color(read("--brand-secondary", "#ffb50e")),
      };
    };
    const colors = palette();
    const textures: THREE.Texture[] = [];
    const radius = 1.6;
    const ll = (lat: number, lon: number, r = radius) => {
      const phi = (90 - lat) * Math.PI / 180;
      const theta = (lon + 180) * Math.PI / 180;
      return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
    };

    const ocean = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.992, 64, 64), new THREE.ShaderMaterial({
      vertexShader: "varying vec3 n; varying vec3 p; void main(){ n=normalize(normalMatrix*normal); p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: "varying vec3 n; varying vec3 p; void main(){ float f=pow(1.-max(dot(n,vec3(0.,0.,1.)),0.),2.5); vec3 a=mix(vec3(.02,.07,.16),vec3(.03,.2,.38),smoothstep(-1.6,1.6,p.y)); gl_FragColor=vec4(a+vec3(.1,.5,.8)*f*.6,1.); }",
    }));
    globe.add(ocean);
    const atmosphere = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.18, 64, 64), new THREE.ShaderMaterial({
      vertexShader: "varying vec3 n; void main(){ n=normalize(normalMatrix*normal); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: "uniform vec3 glow; uniform float intensity; varying vec3 n; void main(){ float i=pow(max(.72-dot(n,vec3(0.,0.,1.)),0.),3.); gl_FragColor=vec4(glow,1.)*i*intensity; }",
      uniforms: {
        glow: { value: colors.primary.clone().lerp(colors.secondary, 0.35) },
        intensity: { value: host.closest(".dark") ? 1 : 0.32 },
      },
      side: THREE.BackSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    }));
    root.add(atmosphere);
    const atmosphereMaterial = atmosphere.material as THREE.ShaderMaterial;
    const atmosphereIntensity = atmosphereMaterial.uniforms.intensity!;
    const themeObserver = new MutationObserver(() => {
      atmosphereIntensity.value = host.closest(".dark") ? 1 : 0.32;
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    const gridPoints: THREE.Vector3[] = [];
    for (let lat = -75; lat <= 75; lat += 15) for (let lon = -180; lon < 180; lon += 4) gridPoints.push(ll(lat, lon, radius * 1.002), ll(lat, lon + 4, radius * 1.002));
    for (let lon = -180; lon < 180; lon += 15) for (let lat = -88; lat < 88; lat += 4) gridPoints.push(ll(lat, lon, radius * 1.002), ll(lat + 4, lon, radius * 1.002));
    const graticuleMaterial = new THREE.LineBasicMaterial({ color: colors.primary, transparent: true, opacity: 0.2 });
    globe.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(gridPoints), graticuleMaterial));

    // Rasterize the detailed country polygons once, then sample the mask with a Fibonacci sphere.
    const maskCanvas = document.createElement("canvas");
    const maskW = 720; const maskH = 360;
    maskCanvas.width = maskW; maskCanvas.height = maskH;
    const maskContext = maskCanvas.getContext("2d", { willReadFrequently: true });
    if (maskContext) {
      const xy = (ring: Position[]) => {
        if (ring.length < 3) return;
        maskContext.beginPath();
        ring.forEach(([lon, lat], index) => {
          const x = (lon + 180) / 360 * maskW;
          const y = (90 - lat) / 180 * maskH;
          if (index === 0) maskContext.moveTo(x, y); else maskContext.lineTo(x, y);
        });
        maskContext.closePath(); maskContext.fill();
      };
      const polygons = (coords: unknown): void => {
        if (!Array.isArray(coords)) return;
        if (coords.length && Array.isArray(coords[0]) && typeof coords[0][0] === "number") { xy(coords as Position[]); return; }
        coords.forEach(polygons);
      };
      maskContext.fillStyle = "#fff";
      land.features.forEach(({ geometry }) => { if (geometry) polygons(geometry.coordinates); });
      const pixels = maskContext.getImageData(0, 0, maskW, maskH).data;
      const landPositions: number[] = [];
      const count = 34000;
      for (let i = 0; i < count; i++) {
        const y = 1 - 2 * (i + 0.5) / count;
        const radial = Math.sqrt(1 - y * y);
        const theta = i * 2.399963;
        const x = Math.cos(theta) * radial;
        const z = Math.sin(theta) * radial;
        const lat = Math.asin(y) * 180 / Math.PI;
        const lon = ((Math.atan2(z, -x) * 180 / Math.PI - 180 + 540) % 360 + 360) % 360 - 180;
        const px = Math.min(maskW - 1, Math.floor((lon + 180) / 360 * maskW));
        const py = Math.min(maskH - 1, Math.floor((90 - lat) / 180 * maskH));
        if (pixels[(py * maskW + px) * 4 + 3]! > 0) landPositions.push(x * radius * 1.004, y * radius * 1.004, z * radius * 1.004);
      }
      const dotCanvas = document.createElement("canvas"); dotCanvas.width = dotCanvas.height = 64;
      const dotContext = dotCanvas.getContext("2d")!;
      const dotGradient = dotContext.createRadialGradient(32, 32, 0, 32, 32, 32);
      dotGradient.addColorStop(0, "#fff"); dotGradient.addColorStop(0.4, "#fff"); dotGradient.addColorStop(1, "rgba(255,255,255,0)");
      dotContext.fillStyle = dotGradient; dotContext.fillRect(0, 0, 64, 64);
      const dotTexture = new THREE.CanvasTexture(dotCanvas);
      textures.push(dotTexture);
      const landGeometry = new THREE.BufferGeometry(); landGeometry.setAttribute("position", new THREE.Float32BufferAttribute(landPositions, 3));
      globe.add(new THREE.Points(landGeometry, new THREE.PointsMaterial({ color: colors.secondary, size: 0.026, map: dotTexture, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending })));
    }

    const linePoints: THREE.Vector3[] = [];
    const addPath = (coordinates: unknown) => {
      if (!Array.isArray(coordinates) || !coordinates.length) return;
      if (typeof coordinates[0] === "number") return;
      if (Array.isArray(coordinates[0]) && typeof coordinates[0][0] === "number") {
        const ring = coordinates as Position[];
        for (let i = 0; i + 1 < ring.length; i++) linePoints.push(ll(ring[i]![1], ring[i]![0], radius * 1.004), ll(ring[i + 1]![1], ring[i + 1]![0], radius * 1.004));
      } else coordinates.forEach(addPath);
    };
    land.features.forEach(({ geometry }) => { if (geometry) addPath(geometry.coordinates); });
    const bordersMaterial = new THREE.LineBasicMaterial({ color: colors.secondary, transparent: true, opacity: 0.76, blending: THREE.AdditiveBlending, depthWrite: false });
    globe.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(linePoints), bordersMaterial));

    const dotCanvas = document.createElement("canvas"); dotCanvas.width = dotCanvas.height = 32;
    const dotContext = dotCanvas.getContext("2d")!;
    const dotGradient = dotContext.createRadialGradient(16, 16, 0, 16, 16, 16);
    dotGradient.addColorStop(0, "#fff"); dotGradient.addColorStop(1, "transparent"); dotContext.fillStyle = dotGradient; dotContext.fillRect(0, 0, 32, 32);
    const glowTexture = new THREE.CanvasTexture(dotCanvas);
    textures.push(glowTexture);
    const sites: Position[] = [[30.04,31.23],[51.5,-0.12],[35.7,139.7],[-33.9,151.2],[40.7,-74],[-23.5,-46.6],[25.2,55.3],[-1.3,36.8]];
    const rings: THREE.Mesh[] = [];
    sites.forEach(([lat, lon], index) => {
      const p = ll(lat, lon, radius * 1.01);
      const marker = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffffff })); marker.position.copy(p); globe.add(marker);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.04, 0.052, 32), new THREE.MeshBasicMaterial({ color: colors.primary, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      ring.position.copy(p); ring.lookAt(p.clone().multiplyScalar(2)); ring.userData.offset = index * 0.7; globe.add(ring); rings.push(ring);
    });
    const arcs: { curve: THREE.QuadraticBezierCurve3; pulse: THREE.Sprite; t: number; speed: number }[] = [];
    const connections: [number, number][] = [[0,1],[0,2],[0,6],[0,7],[1,4],[4,5],[2,3],[6,2]];
    connections.forEach(([from, to]) => {
      const [aLat, aLon] = sites[from]!; const [bLat, bLon] = sites[to]!;
      const a = ll(aLat, aLon, radius); const b = ll(bLat, bLon, radius); const distance = a.angleTo(b);
      const middle = a.clone().add(b).normalize().multiplyScalar(radius * (1 + 0.28 * distance));
      const curve = new THREE.QuadraticBezierCurve3(a, middle, b);
      globe.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(64)), new THREE.LineBasicMaterial({ color: colors.primary, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending })));
      const pulse = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: colors.primary.clone().lerp(colors.secondary, 0.4), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
      pulse.scale.setScalar(0.17); globe.add(pulse); arcs.push({ curve, pulse, t: Math.random(), speed: 0.002 + Math.random() * 0.003 });
    });

    const orbit = new THREE.Group(); orbit.rotation.set(0.9, 0, 0.4); root.add(orbit);
    const orbitPoints: THREE.Vector3[] = [];
    for (let i = 0; i <= 128; i++) { const t = i / 128 * Math.PI * 2; orbitPoints.push(new THREE.Vector3(Math.cos(t) * radius * 1.55, 0, Math.sin(t) * radius * 1.55)); }
    const orbitLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(orbitPoints), new THREE.LineDashedMaterial({ color: colors.primary, transparent: true, opacity: 0.35, dashSize: 0.08, gapSize: 0.06 }));
    orbitLine.computeLineDistances(); orbit.add(orbitLine);
    const satellite = new THREE.Group();
    satellite.add(new THREE.Mesh(new THREE.BoxGeometry(0.14,0.1,0.1), new THREE.MeshBasicMaterial({ color: colors.secondary, wireframe: true })));
    [-1,1].forEach(side => { const wing = new THREE.Mesh(new THREE.BoxGeometry(0.2,0.1,0.01), new THREE.MeshBasicMaterial({ color: colors.primary, wireframe: true })); wing.position.x = side * 0.2; satellite.add(wing); });
    orbit.add(satellite);
    const beamGeometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    scene.add(new THREE.Line(beamGeometry, new THREE.LineBasicMaterial({ color: colors.secondary, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending })));
    const spot = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: colors.secondary, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); spot.scale.setScalar(0.45); scene.add(spot);

    const starPositions: number[] = [];
    for (let i = 0; i < 900; i++) { const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(14 + Math.random() * 26); starPositions.push(v.x,v.y,v.z); }
    const starGeometry = new THREE.BufferGeometry(); starGeometry.setAttribute("position", new THREE.Float32BufferAttribute(starPositions, 3));
    const stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: colors.primary, size: 0.07, map: glowTexture, transparent: true, opacity: 0.55, depthWrite: false })); scene.add(stars);

    let mouseX = 0; let mouseY = 0; let raf = 0; let clock = 0; let mobilePortrait = false;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const onPointer = (event: PointerEvent) => { mouseX = event.clientX / window.innerWidth - 0.5; mouseY = event.clientY / window.innerHeight - 0.5; };
    const resize = () => {
      const width = canvas.clientWidth; const height = canvas.clientHeight; if (!width || !height) return;
      const aspect = width / height; mobilePortrait = width <= 900 && aspect <= 1;
      camera.position.z = mobilePortrait ? 5.2 : 6.2;
      renderer.setSize(width, height, false); camera.aspect = aspect; camera.updateProjectionMatrix();
      const visibleWidth = 4.76 * (camera.position.z / 6.2) * aspect;
      const direction = host.dir === "ltr" ? 1 : -1;
      if (width > 900) { const scale = Math.min(1, visibleWidth * 0.55 / 3.6); root.scale.setScalar(scale); root.position.set(direction * Math.min(2.8, aspect * 1.1) * scale, -0.28, 0); }
      else if (aspect > 1) { root.scale.setScalar(Math.min(0.8, visibleWidth * 0.5 / 3.6)); root.position.set(direction * visibleWidth * 0.22, 0, 0); }
      else { const scale = Math.min(1.15, visibleWidth * 0.94 / 3.2); root.scale.setScalar(scale); root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); }
    };
    const directionObserver = new MutationObserver(resize);
    directionObserver.observe(host, { attributes: true, attributeFilter: ["dir"] });
    const animate = () => {
      raf = requestAnimationFrame(animate); clock += 0.016;
      if (!reduced) globe.rotation.y += 0.0022;
      if (!mobilePortrait) { root.rotation.y += (mouseX * 0.35 - root.rotation.y) * 0.04; root.rotation.x += (mouseY * 0.2 - root.rotation.x) * 0.04; }
      rings.forEach(ring => { const k = ((clock * 0.8 + ring.userData.offset) % 2) / 2; ring.scale.setScalar(1 + k * 2.6); (ring.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k); });
      arcs.forEach(arc => { if (!reduced) arc.t = (arc.t + arc.speed) % 1; arc.pulse.position.copy(arc.curve.getPoint(arc.t)); });
      const angle = clock * 0.45; satellite.position.set(Math.cos(angle) * radius * 1.55, 0, Math.sin(angle) * radius * 1.55); satellite.rotation.y = -angle;
      const satelliteWorld = satellite.getWorldPosition(new THREE.Vector3());
      const groundPoint = satelliteWorld.clone().sub(root.position).normalize().multiplyScalar(radius * 1.01).add(root.position);
      beamGeometry.setFromPoints([satelliteWorld, groundPoint]); spot.position.copy(groundPoint);
      renderer.render(scene, camera);
    };
    window.addEventListener("resize", resize); window.addEventListener("pointermove", onPointer, { passive: true });
    resize(); animate();
    return () => {
      cancelAnimationFrame(raf); window.removeEventListener("resize", resize); window.removeEventListener("pointermove", onPointer); themeObserver.disconnect(); directionObserver.disconnect();
      scene.traverse(object => { if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.LineSegments || object instanceof THREE.Points) { object.geometry.dispose(); const materials = Array.isArray(object.material) ? object.material : [object.material]; materials.forEach(material => material.dispose()); } else if (object instanceof THREE.Sprite) object.material.dispose(); });
      textures.forEach(texture => texture.dispose()); renderer.dispose();
    };
  }, []);

  const words = headline.split(/\s+/);
  const highlight = words.length > 1 ? words.pop() : "";
  return (
    <section className="geo-top-hero" dir={locale === "ar" ? "rtl" : "ltr"}>
      <canvas ref={canvasRef} className="geo-top-hero__globe" aria-hidden="true" />
      <div className="geo-top-hero__scan" aria-hidden="true" />
      <div className="geo-top-hero__content">
        <div className="geo-top-hero__copy">
          <h1 dir="ltr">{words.join(" ")}{highlight && <> <em>{highlight}</em></>}</h1>
          <p>{description}</p>
        </div>
      </div>
    </section>
  );
}
