"use client";

import React, { useEffect, useRef, useState } from "react";

/**
 * Interactive 3D WebGL Book rendered with Three.js using the uploaded futuristic
 * encyclopedia artwork (`/images/hero-book.jpg`) mapped across hinged left/right
 * hardcover wings, a metallic gold spine, 3D layered page blocks, and a minimal
 * orbital glass halo.
 *
 * Strictly progressive & decorative (`aria-hidden="true"`): renders a clean
 * stylized fallback image immediately and layers live WebGL on top once loaded,
 * pausing continuous float when `prefers-reduced-motion: reduce` is active.
 */
export function Hero3DBook() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [webglReady, setWebglReady] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let cancelled = false;
    let rafId = 0;
    let cleanupFn: (() => void) | null = null;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    (async () => {
      try {
        const THREE = await import("three");
        if (cancelled || !container) return;

        const width = container.clientWidth || 520;
        const height = container.clientHeight || 420;

        const renderer = new THREE.WebGLRenderer({
          antialias: true,
          alpha: true,
          powerPreference: "high-performance",
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.15;

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
        camera.position.set(0, 0.35, 6.2);
        camera.lookAt(0, 0, 0);

        // Minimalist futuristic lighting rig
        const ambient = new THREE.AmbientLight(0xdbeafe, 1.45);
        scene.add(ambient);

        const keyLight = new THREE.DirectionalLight(0xfff4d6, 2.2);
        keyLight.position.set(3.5, 4.5, 5);
        scene.add(keyLight);

        const rimCyan = new THREE.PointLight(0x38bdf8, 4.5, 14);
        rimCyan.position.set(-3.2, 1.4, 2.8);
        scene.add(rimCyan);

        const rimGold = new THREE.PointLight(0xf59e0b, 3.8, 12);
        rimGold.position.set(3.2, -1.0, 2.6);
        scene.add(rimGold);

        const bookGroup = new THREE.Group();
        bookGroup.rotation.set(0.14, -0.22, 0);
        scene.add(bookGroup);

        // Load `/images/hero-book.jpg` and slice UV regions cleanly onto left & right 3D wings
        const textureLoader = new THREE.TextureLoader();
        const texture = await textureLoader.loadAsync("/images/hero-book.jpg");
        if (cancelled) {
          renderer.dispose();
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 4;

        const leftTex = texture.clone();
        leftTex.needsUpdate = true;
        leftTex.repeat.set(0.29, 0.84);
        leftTex.offset.set(0.20, 0.08);

        const rightTex = texture.clone();
        rightTex.needsUpdate = true;
        rightTex.repeat.set(0.29, 0.84);
        rightTex.offset.set(0.51, 0.08);

        const spineTex = texture.clone();
        spineTex.needsUpdate = true;
        spineTex.repeat.set(0.06, 0.84);
        spineTex.offset.set(0.455, 0.08);

        const wingWidth = 1.65;
        const wingHeight = 2.25;
        const coverDepth = 0.08;
        const pageDepth = 0.14;

        const darkEdgeMat = new THREE.MeshStandardMaterial({
          color: 0x0b1022,
          roughness: 0.35,
          metalness: 0.55,
        });
        const goldMat = new THREE.MeshStandardMaterial({
          color: 0xe6b450,
          roughness: 0.25,
          metalness: 0.88,
        });
        const pagesMat = new THREE.MeshStandardMaterial({
          color: 0xf4efe6,
          roughness: 0.85,
          metalness: 0.05,
        });

        // Spine cylinder
        const spineGeo = new THREE.CylinderGeometry(0.16, 0.16, wingHeight, 24);
        const spineMat = new THREE.MeshStandardMaterial({
          map: spineTex,
          roughness: 0.3,
          metalness: 0.65,
        });
        const spineMesh = new THREE.Mesh(spineGeo, spineMat);
        spineMesh.position.set(0, 0, -0.02);
        bookGroup.add(spineMesh);

        // Top & bottom gold spine bands
        for (const yOffset of [-wingHeight / 2 + 0.04, wingHeight / 2 - 0.04]) {
          const band = new THREE.Mesh(
            new THREE.CylinderGeometry(0.168, 0.168, 0.05, 24),
            goldMat
          );
          band.position.set(0, yOffset, -0.02);
          bookGroup.add(band);
        }

        // Left cover wing + layered pages
        const leftPivot = new THREE.Group();
        leftPivot.position.set(-0.08, 0, 0);
        leftPivot.rotation.y = 0.34;
        bookGroup.add(leftPivot);

        const leftCoverMat = new THREE.MeshStandardMaterial({
          map: leftTex,
          roughness: 0.28,
          metalness: 0.32,
        });
        const leftCover = new THREE.Mesh(
          new THREE.BoxGeometry(wingWidth, wingHeight, coverDepth),
          [goldMat, darkEdgeMat, goldMat, goldMat, leftCoverMat, darkEdgeMat]
        );
        leftCover.position.set(-wingWidth / 2, 0, 0);
        leftPivot.add(leftCover);

        const leftPages = new THREE.Mesh(
          new THREE.BoxGeometry(wingWidth * 0.94, wingHeight * 0.94, pageDepth),
          pagesMat
        );
        leftPages.position.set(-wingWidth / 2 + 0.02, 0, -pageDepth / 2 - coverDepth / 2);
        leftPivot.add(leftPages);

        // Right cover wing + layered pages
        const rightPivot = new THREE.Group();
        rightPivot.position.set(0.08, 0, 0);
        rightPivot.rotation.y = -0.34;
        bookGroup.add(rightPivot);

        const rightCoverMat = new THREE.MeshStandardMaterial({
          map: rightTex,
          roughness: 0.28,
          metalness: 0.32,
        });
        const rightCover = new THREE.Mesh(
          new THREE.BoxGeometry(wingWidth, wingHeight, coverDepth),
          [darkEdgeMat, goldMat, goldMat, goldMat, rightCoverMat, darkEdgeMat]
        );
        rightCover.position.set(wingWidth / 2, 0, 0);
        rightPivot.add(rightCover);

        const rightPages = new THREE.Mesh(
          new THREE.BoxGeometry(wingWidth * 0.94, wingHeight * 0.94, pageDepth),
          pagesMat
        );
        rightPages.position.set(wingWidth / 2 - 0.02, 0, -pageDepth / 2 - coverDepth / 2);
        rightPivot.add(rightPages);

        // Minimalist futuristic glass orbital halo around the book
        const haloGeo = new THREE.TorusGeometry(2.38, 0.016, 16, 100);
        const haloMat = new THREE.MeshPhysicalMaterial({
          color: 0xa5b4fc,
          transparent: true,
          opacity: 0.55,
          roughness: 0.1,
          metalness: 0.4,
        });
        const halo = new THREE.Mesh(haloGeo, haloMat);
        halo.rotation.set(1.25, 0.2, 0.15);
        scene.add(halo);

        // Floating subtle ambient motes (minimalist starlight dust)
        const particleCount = 65;
        const positions = new Float32Array(particleCount * 3);
        for (let i = 0; i < particleCount; i++) {
          positions[i * 3] = (Math.random() - 0.5) * 6.5;
          positions[i * 3 + 1] = (Math.random() - 0.5) * 4.2;
          positions[i * 3 + 2] = (Math.random() - 0.5) * 3.0;
        }
        const particleGeo = new THREE.BufferGeometry();
        particleGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        const particleMat = new THREE.PointsMaterial({
          color: 0x93c5fd,
          size: 0.032,
          transparent: true,
          opacity: 0.55,
        });
        const particles = new THREE.Points(particleGeo, particleMat);
        scene.add(particles);

        // Mount canvas cleanly
        container.innerHTML = "";
        renderer.domElement.style.width = "100%";
        renderer.domElement.style.height = "100%";
        renderer.domElement.style.display = "block";
        container.appendChild(renderer.domElement);
        setWebglReady(true);

        let targetRotX = 0.14;
        let targetRotY = -0.2;

        const onPointerMove = (e: PointerEvent) => {
          if (reducedMotion) return;
          const rect = container.getBoundingClientRect();
          const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
          const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
          targetRotY = -0.2 + nx * 0.34;
          targetRotX = 0.14 - ny * 0.22;
        };

        const onPointerLeave = () => {
          targetRotX = 0.14;
          targetRotY = -0.2;
        };

        const onResize = () => {
          if (!container) return;
          const w = container.clientWidth || 520;
          const h = container.clientHeight || 420;
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        };

        container.addEventListener("pointermove", onPointerMove, { passive: true });
        container.addEventListener("pointerleave", onPointerLeave);
        window.addEventListener("resize", onResize);

        const clock = new THREE.Clock();
        const animate = () => {
          if (cancelled) return;
          const t = clock.getElapsedTime();

          bookGroup.rotation.x += (targetRotX - bookGroup.rotation.x) * 0.06;
          bookGroup.rotation.y += (targetRotY - bookGroup.rotation.y) * 0.06;

          if (!reducedMotion) {
            bookGroup.position.y = Math.sin(t * 1.15) * 0.09;
            halo.rotation.z = t * 0.12;
            particles.rotation.y = t * 0.03;
          }

          renderer.render(scene, camera);
          if (!reducedMotion) {
            rafId = window.requestAnimationFrame(animate);
          }
        };

        animate();

        cleanupFn = () => {
          window.cancelAnimationFrame(rafId);
          container.removeEventListener("pointermove", onPointerMove);
          container.removeEventListener("pointerleave", onPointerLeave);
          window.removeEventListener("resize", onResize);
          renderer.dispose();
          texture.dispose();
          leftTex.dispose();
          rightTex.dispose();
          spineTex.dispose();
          haloGeo.dispose();
          haloMat.dispose();
          particleGeo.dispose();
          particleMat.dispose();
        };
      } catch {
        // Fallback image stays visible if WebGL is unavailable.
      }
    })();

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      cleanupFn?.();
    };
  }, []);

  return (
    <div className="lg-hero-3d-stage" aria-hidden="true">
      <div className="lg-hero-3d-glow" />
      <div
        ref={mountRef}
        className="lg-hero-3d-canvas"
        data-webgl={webglReady ? "on" : "fallback"}
      />
      {!webglReady && (
        <img
          src="/images/hero-book.jpg"
          alt=""
          className="lg-hero-3d-fallback"
          loading="eager"
          decoding="async"
        />
      )}
    </div>
  );
}
