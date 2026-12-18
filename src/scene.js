
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function createScene(container) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1120);

    // Perspective projection
    const camera = new THREE.PerspectiveCamera(
        45, 1, 0.1, 100
    );

    camera.position.set(8, 7, 12);

    // Renderer
    const renderer = new THREE.WebGLRenderer({
        antialias: true
    });

    renderer.setPixelRatio(
        Math.min(window.devicePixelRatio, 2)
    );

    container.appendChild(renderer.domElement);

    // Camera rotation and zoom
    const controls = new OrbitControls(
        camera, renderer.domElement
    );

    controls.enableDamping = true;
    controls.minAzimuthAngle = -Math.PI / 4;
controls.maxAzimuthAngle = Math.PI / 4;

controls.minPolarAngle = Math.PI / 6;
controls.maxPolarAngle = Math.PI / 2;

controls.minDistance = 7;
controls.maxDistance = 25;
    controls.target.set(0, 1.5, 0);

    // Lighting
    scene.add(
        new THREE.AmbientLight(0xffffff, 1.5)
    );

    const light = new THREE.DirectionalLight(
        0xffffff, 3
    );

    light.position.set(5, 10, 5);
    scene.add(light);

    // Ground grid
    const grid = new THREE.GridHelper(
        30, 30, 0x334155, 0x1e293b
    );

    scene.add(grid);

    const storageGroup = new THREE.Group();
    scene.add(storageGroup);

    function addBox(group, w, h, d, color, x, y, z) {
        const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(w, h, d),
            new THREE.MeshStandardMaterial({
                color,
                metalness: 0.3,
                roughness: 0.5
            })
        );

        mesh.position.set(x, y, z);
        group.add(mesh);

        return mesh;
    }

    function makeLabel(text) {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 64;

        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#111827';
        ctx.fillRect(0, 0, 256, 64);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 32px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, 128, 32);

        const texture = new THREE.CanvasTexture(canvas);

        const sprite = new THREE.Sprite(
            new THREE.SpriteMaterial({
                map: texture,
                transparent: true,
                depthTest: false,
                depthWrite: false
            })
        );
        
        sprite.renderOrder = 10;
        sprite.scale.set(1.35, 0.34, 1);
        return sprite;
    }

    // Generate 3D disks from RAID data
    function updateDisks(array) {
        storageGroup.traverse(obj => {
            obj.geometry?.dispose();

            if (obj.material) {
                obj.material.map?.dispose();
                obj.material.dispose();
            }
        });

        storageGroup.clear();

        const count = array.disks.length;

        array.disks.forEach((disk, index) => {
            const group = new THREE.Group();
            const failed = disk === null;

            group.position.x =
                (index - (count - 1) / 2) * 2.1;

            // Disk enclosure
            addBox(
                group, 1.65, 3.5, 1.2,
                failed ? 0x7f1d1d : 0x334155,
                0, 1.8, 0
            );

            // Four data blocks
            for (let stripe = 0; stripe < 4; stripe++) {
                const isParity =
                    array.level === 5 &&
                    stripe % count === index;

                const color = failed
                    ? 0xef4444
                    : isParity
                    ? 0xf59e0b
                    : 0x3b82f6;

                const y = 0.65 + stripe * 0.7;

                addBox(
                    group, 1.3, 0.48, 0.15,
                    color, 0, y, 0.67
                );

                const blockLabel = makeLabel(
                    failed ? 'LOST' :
                    isParity ? `P: ${disk[stripe]}` :
                    String(disk[stripe])
                );

                blockLabel.scale.set(0.85, 0.22, 1);
                blockLabel.position.set(0, y, 0.8);
                group.add(blockLabel);
            }

            // Status light
            const led = new THREE.Mesh(
                new THREE.SphereGeometry(0.1, 16, 16),
                new THREE.MeshStandardMaterial({
                    color: failed ? 0xff0000 : 0x22c55e,
                    emissive: failed ? 0xff0000 : 0x22c55e,
                    emissiveIntensity: 1.2
                })
            );

            led.position.set(0.55, 3.25, 0.68);
            group.add(led);

            const label = makeLabel(
                `DISK ${index + 1}`
            );

            label.position.set(0, 4, 0);
            group.add(label);

            storageGroup.add(group);
        });
    }

    function resize() {
        const width = Math.max(container.clientWidth, 1);
        const height = Math.max(container.clientHeight, 1);

        renderer.setSize(width, height);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
    }

    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();

    renderer.setAnimationLoop(() => {
        controls.update();
        renderer.render(scene, camera);
    });

    
// Animated data transfer during recovery

async function animateRecovery(array, failedIndex) {
    const count = array.disks.length;

    const animationGroup = new THREE.Group();
    scene.add(animationGroup);

    const transfers = [];

    const targetX =
        (failedIndex - (count - 1) / 2) * 2.1;

    for (let i = 0; i < count; i++) {
        if (array.disks[i] === null) continue;

        const sourceX =
            (i - (count - 1) / 2) * 2.1;

        const start = new THREE.Vector3(
            sourceX, 3.6, 0.8
        );

        const end = new THREE.Vector3(
            targetX, 3.6, 0.8
        );

        const middle = new THREE.Vector3(
            (sourceX + targetX) / 2,
            6,
            0.8
        );

        // Curved data transfer path
        const curve = new THREE.QuadraticBezierCurve3(
            start, middle, end
        );

        const geometry =
            new THREE.BufferGeometry().setFromPoints(
                curve.getPoints(50)
            );

        const line = new THREE.Line(
            geometry,
            new THREE.LineBasicMaterial({
                color: 0x38bdf8,
                transparent: true,
                opacity: 0.7
            })
        );

        animationGroup.add(line);

        // Glowing data particles
        for (let p = 0; p < 5; p++) {
            const particle = new THREE.Mesh(
                new THREE.SphereGeometry(
                    0.09, 16, 16
                ),
                new THREE.MeshStandardMaterial({
                    color: 0x67e8f9,
                    emissive: 0x38bdf8,
                    emissiveIntensity: 2
                })
            );

            particle.position.copy(start);

            animationGroup.add(particle);

            transfers.push({
                particle,
                curve,
                offset: p / 5
            });
        }
    }

    const duration = 2200;
    const startTime = performance.now();

    try {
        await new Promise(resolve => {
            function animate(now) {
                const elapsed = now - startTime;

                for (const item of transfers) {
                    const progress =
                        (elapsed / 800 + item.offset) % 1;

                    item.particle.position.copy(
                        item.curve.getPoint(progress)
                    );
                }

                if (elapsed < duration) {
                    requestAnimationFrame(animate);
                } else {
                    resolve();
                }
            }

            requestAnimationFrame(animate);
        });
    } finally {
        scene.remove(animationGroup);

        animationGroup.traverse(object => {
            object.geometry?.dispose();
            object.material?.dispose();
        });
    }
}

return { updateDisks, animateRecovery };

}
