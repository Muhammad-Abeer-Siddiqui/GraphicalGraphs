/**
 * 3D graph view (Three.js via React Three Fiber).
 *
 * Renders the same GraphModel as floating node cards in 3D space, with edges as
 * lines/tubes. The layout positions are reused from the 2D layout (x,y) with a
 * gentle z-displacement per layer so the graph has depth. Interaction: click to
 * select, hover to highlight. This is intentionally lightweight — the 2D view is
 * the analytical workhorse; the 3D view is for spatial intuition.
 */

import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Text, Line } from '@react-three/drei';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { useStore } from '@/store';
import { applyLayout, type LayoutName } from '@/graph/layouts';
import { useExecutionHighlight } from '@/graph/executionHighlight';
import { NODE_COLORS, nodeLabel, EDGE_COLORS } from './nodeVisuals';
import type { GraphNodeData, GraphEdgeData } from '@/types/graph';

interface Pos { x: number; y: number; z: number; }

const FOV = 55;
const DEPTH = 3.5;

function computePositions(nodes: GraphNodeData[], edges: GraphEdgeData[], layout: LayoutName): Map<string, Pos> {
  const flat = applyLayout({ nodes, edges }, layout);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  // Depth shows nesting: a function's body floats in front of the function.
  const depthOf = (n: GraphNodeData): number => {
    let depth = 0;
    for (let p = n.parentId ? byId.get(n.parentId) : undefined; p; p = p.parentId ? byId.get(p.parentId) : undefined) depth++;
    return depth;
  };
  return new Map(nodes.map((n) => {
    const p = flat[n.id] ?? { x: 0, y: 0 };
    return [n.id, { x: p.x / 60, y: -p.y / 60, z: depthOf(n) * DEPTH }];
  }));
}

function NodeCard({ data, pos, selected, active, dimmed, float, onSelect }: {
  data: GraphNodeData; pos: Pos; selected: boolean; active: boolean; dimmed: boolean; float: boolean; onSelect: (id: string) => void;
}) {
  const ref = useRef<THREE.Group>(null);
  const color = NODE_COLORS[data.category] ?? '#4d7dff';
  useFrame((state) => {
    if (!ref.current || !float) return;
    const t = state.clock.getElapsedTime();
    ref.current.position.y = pos.y + Math.sin(t * 1.2 + pos.x) * 0.12;
  });
  const size: [number, number] = [3.4, 1.1];
  return (
    <group ref={ref} position={[pos.x, pos.y, pos.z]} scale={active ? 1.2 : 1} onClick={(e) => { e.stopPropagation(); onSelect(data.id); }}>
      <mesh>
        <boxGeometry args={[size[0], size[1], 0.35]} />
        <meshStandardMaterial
          color={color}
          transparent
          opacity={dimmed ? 0.12 : selected || active ? 0.95 : 0.6}
          emissive={color}
          emissiveIntensity={active ? 0.55 : dimmed ? 0.05 : selected ? 0.8 : 0.25}
        />
      </mesh>
      <Text position={[0, 0.1, 0.2]} fontSize={0.28} color="#ffffff" fillOpacity={dimmed ? 0.25 : 1} anchorX="center" anchorY="middle" maxWidth={size[0] - 0.4}>
        {data.label.length > 22 ? data.label.slice(0, 21) + '…' : data.label}
      </Text>
      <Text position={[0, -0.32, 0.2]} fontSize={0.16} color="#ffffff" fillOpacity={dimmed ? 0.15 : 0.75} anchorX="center" anchorY="middle">
        {data.tag ?? nodeLabel(data.kind, data.category)}{data.recursive ? ' · RECURSIVE' : ''}
      </Text>
    </group>
  );
}

function Edges({ edges, posMap, activeId, dim }: { edges: GraphEdgeData[]; posMap: Map<string, Pos>; activeId: string | null; dim: boolean }) {
  return (
    <>
      {edges.map((e) => {
        const a = posMap.get(e.source);
        const b = posMap.get(e.target);
        // A self edge has no direction to draw; its node is labelled instead.
        if (!a || !b || a === b) return null;
        const active = e.id === activeId;
        const color = EDGE_COLORS[e.kind] ?? '#9fb3ff';
        // Tip sits at the target for forward edges, the source for back edges
        // (recursion / loop-back) so the cone always points along the flow.
        const tip = e.direction === 'back' ? a : b;
        const tail = e.direction === 'back' ? b : a;
        const dir = new THREE.Vector3(tip.x - tail.x, tip.y - tail.y, tip.z - tail.z).normalize();
        // Stop at the card's edge so the arrowhead is not buried inside it.
        const reach = Math.min(1.9 / Math.max(Math.abs(dir.x), 1e-6), 0.8 / Math.max(Math.abs(dir.y), 1e-6), 0.5 / Math.max(Math.abs(dir.z), 1e-6));
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        return (
          <group key={e.id}>
            <Line
              points={[[a.x, a.y, a.z], [b.x, b.y, b.z]]}
              color={color}
              lineWidth={active ? 3 : 1}
              transparent
              opacity={active ? 1 : dim ? 0.12 : 0.4}
            />
            <mesh position={[tip.x - dir.x * reach, tip.y - dir.y * reach, tip.z - dir.z * reach]} quaternion={quat}>
              <coneGeometry args={[0.12, 0.4, 8]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.4} />
            </mesh>
          </group>
        );
      })}
    </>
  );
}

/** Move the camera back until the whole graph fits, whenever its shape changes. */
function FitCamera({ posMap, frameKey }: { posMap: Map<string, Pos>; frameKey: string }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  const latest = useRef({ posMap, size });
  latest.current = { posMap, size };
  useEffect(() => {
    const { posMap: positions, size: view } = latest.current;
    if (!controls || !positions.size) return;
    const box = new THREE.Box3();
    for (const p of positions.values()) box.expandByPoint(new THREE.Vector3(p.x, p.y, p.z));
    const center = box.getCenter(new THREE.Vector3());
    const extent = box.getSize(new THREE.Vector3()).addScalar(4); // room for the cards themselves
    const perUnit = 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const distance = Math.max(extent.y / perUnit, extent.x / (perUnit * (view.width / Math.max(1, view.height)))) + extent.z / 2;
    camera.position.set(center.x, center.y, center.z + distance);
    camera.far = Math.max(1000, distance * 4);
    camera.updateProjectionMatrix();
    controls.target.copy(center);
    controls.update();
  }, [frameKey, controls, camera]);
  return null;
}

/** Glow around bright nodes. Takes over rendering while mounted. */
function Bloom() {
  const { gl, scene, camera, size } = useThree();
  const composer = useMemo(() => {
    const c = new EffectComposer(gl);
    c.addPass(new RenderPass(scene, camera));
    c.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.4, 0.6));
    c.addPass(new OutputPass());
    return c;
  }, [gl, scene, camera]);
  useEffect(() => composer.setSize(size.width, size.height), [composer, size]);
  useEffect(() => () => {
    composer.passes.forEach((p) => p.dispose());
    composer.dispose();
  }, [composer]);
  useFrame(() => composer.render(), 1);
  return null;
}

function Scene() {
  const nodes = useStore((s) => s.graphNodes);
  const edges = useStore((s) => s.graphEdges);
  const layout = useStore((s) => s.settings.layout) as LayoutName;
  const float = useStore((s) => s.settings.animation && !s.settings.reducedMotion);
  const bloom = useStore((s) => s.settings.bloom && s.settings.theme === 'dark');
  const selectedNodeId = useStore((s) => s.selectedNodeId);
  const setSelectedNodeId = useStore((s) => s.setSelectedNodeId);
  const { activeNodeId, activeEdgeId, pathNodeIds, dimEnabled } = useExecutionHighlight();

  const posMap = useMemo(() => computePositions(nodes, edges, layout), [nodes, edges, layout]);
  const frameKey = useMemo(() => `${layout}|${nodes.map((n) => n.id).join()}`, [nodes, layout]);

  return (
    <>
      <ambientLight intensity={0.6} />
      <pointLight position={[10, 10, 10]} intensity={1.2} />
      <pointLight position={[-10, -5, -10]} intensity={0.5} color="#a06bff" />
      <Edges edges={edges} posMap={posMap} activeId={activeEdgeId} dim={dimEnabled} />
      {nodes.map((n) => (
        <NodeCard
          key={n.id}
          data={n}
          pos={posMap.get(n.id)!}
          selected={selectedNodeId === n.id}
          active={activeNodeId === n.id}
          dimmed={dimEnabled && !pathNodeIds.has(n.id)}
          float={float}
          onSelect={setSelectedNodeId}
        />
      ))}
      <OrbitControls makeDefault enableDamping dampingFactor={0.1} />
      <FitCamera posMap={posMap} frameKey={frameKey} />
      {bloom && <Bloom />}
    </>
  );
}

export function Graph3D() {
  const theme = useStore((s) => s.settings.theme);
  const bg = theme === 'light' ? '#eef2f8' : '#05060c';
  return (
    <div className="h-full w-full">
      {/* preserveDrawingBuffer lets PNG export read the canvas after a frame is drawn. */}
      <Canvas camera={{ position: [0, 0, 18], fov: FOV }} dpr={[1, 2]} gl={{ preserveDrawingBuffer: true }}>
        <color attach="background" args={[bg]} />
        <Scene />
      </Canvas>
    </div>
  );
}
