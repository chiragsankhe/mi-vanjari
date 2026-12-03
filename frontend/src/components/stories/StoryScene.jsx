import { useEffect, useRef } from 'react';

/**
 * The ONE Three.js animation every Wedding Story uses: a slowly turning golden-crimson heart with
 * rose petals drifting down. It carries no couple data, so there is no per-couple animation to maintain.
 * Loaded lazily (three.js is only downloaded on story pages), pauses off-screen, honours "reduce motion",
 * and falls back to the CSS gradient behind it when WebGL is unavailable.
 */
export default function StoryScene({ className = '' }) {
  const host = useRef(null);

  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};

    (async () => {
      const THREE = await import('three');
      const el = host.current;
      if (disposed || !el) return;

      let renderer;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      } catch {
        return; // no WebGL: the gradient background stays
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
      renderer.domElement.setAttribute('aria-hidden', 'true');
      el.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
      camera.position.set(0, 0.2, 10);
      scene.add(new THREE.AmbientLight(0xffe6cc, 0.85));
      const key = new THREE.PointLight(0xffd27a, 90, 60);
      key.position.set(4, 5, 9);
      scene.add(key);
      const rim = new THREE.PointLight(0xff6f7d, 55, 60);
      rim.position.set(-6, -2, 4);
      scene.add(rim);

      // Heart outline from the classic parametric curve (point down, upright)
      const shape = new THREE.Shape();
      for (let i = 0; i <= 120; i++) {
        const t = (i / 120) * Math.PI * 2;
        const x = (16 * Math.sin(t) ** 3) / 11;
        const y = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 11;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      }
      const heartGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.7, bevelEnabled: true, bevelSize: 0.14, bevelThickness: 0.16, bevelSegments: 8, curveSegments: 4 });
      heartGeo.center();
      const heartMat = new THREE.MeshStandardMaterial({ color: 0xc8283d, metalness: 0.55, roughness: 0.28, emissive: 0x3b0710, emissiveIntensity: 0.55 });
      const heart = new THREE.Mesh(heartGeo, heartMat);
      heart.scale.setScalar(1.05);
      scene.add(heart);

      // Golden ring that circles the heart
      const ringGeo = new THREE.TorusGeometry(2.7, 0.025, 12, 120);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xe3b55d, transparent: true, opacity: 0.7 });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = 1.15;
      scene.add(ring);

      // Petals
      const COUNT = 160;
      const pos = new Float32Array(COUNT * 3);
      const col = new Float32Array(COUNT * 3);
      const speed = new Float32Array(COUNT);
      const sway = new Float32Array(COUNT);
      const palette = [new THREE.Color(0xff8fa3), new THREE.Color(0xffc2cc), new THREE.Color(0xe3b55d), new THREE.Color(0xfff1d6)];
      for (let i = 0; i < COUNT; i++) {
        pos.set([(Math.random() - 0.5) * 16, Math.random() * 12 - 6, (Math.random() - 0.5) * 8], i * 3);
        const c = palette[i % palette.length];
        col.set([c.r, c.g, c.b], i * 3);
        speed[i] = 0.25 + Math.random() * 0.55;
        sway[i] = Math.random() * Math.PI * 2;
      }
      const petalGeo = new THREE.BufferGeometry();
      petalGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      petalGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const petalMat = new THREE.PointsMaterial({ size: 0.16, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false });
      const petals = new THREE.Points(petalGeo, petalMat);
      scene.add(petals);

      const resize = () => {
        const w = el.clientWidth || 1;
        const h = el.clientHeight || 1;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.position.z = w / h < 0.8 ? 13 : 10;
        camera.updateProjectionMatrix();
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(el);

      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const clock = new THREE.Clock();
      let raf = 0;
      let visible = true;
      const frame = () => {
        raf = requestAnimationFrame(frame);
        if (!visible) return;
        const dt = Math.min(clock.getDelta(), 0.05);
        const t = clock.elapsedTime;
        heart.rotation.y = Math.sin(t * 0.5) * 0.7;
        heart.scale.setScalar(1.05 + Math.sin(t * 2.2) * 0.035);
        ring.rotation.z += dt * 0.3;
        const p = petalGeo.attributes.position;
        for (let i = 0; i < COUNT; i++) {
          let y = p.getY(i) - speed[i] * dt;
          if (y < -6.5) y = 6.5;
          p.setY(i, y);
          p.setX(i, p.getX(i) + Math.sin(t + sway[i]) * dt * 0.35);
        }
        p.needsUpdate = true;
        renderer.render(scene, camera);
      };
      if (reduce) renderer.render(scene, camera); // one still frame, no motion
      else frame();

      const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
      io.observe(el);

      cleanup = () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        io.disconnect();
        [heartGeo, ringGeo, petalGeo, heartMat, ringMat, petalMat].forEach((x) => x.dispose());
        renderer.dispose();
        renderer.domElement.remove();
      };
      if (disposed) cleanup();
    })();

    return () => {
      disposed = true;
      cleanup();
    };
  }, []);

  return <div ref={host} className={`absolute inset-0 overflow-hidden ${className}`} />;
}
