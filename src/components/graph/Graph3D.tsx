/**
 * 3D graph view (Three.js via React Three Fiber).
 *
 * Renders the same GraphModel as floating node cards in 3D space, with edges as
 * lines/tubes. The layout positions are reused from the 2D layout (x,y) with a
 * gentle z-displacement per layer so the graph has depth. Interaction: click to
 * select, hover to highlight. This is intentionally lightweight — the 2D view is
 * the analytical workhorse; the 3D view is for spatial intuition.
 */

import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Text, Line } from '@react-three/drei';
import * as THREE from 'three';
import { useStore } from '@/store';
import { applyLayout } from '@/graph/layouts';
import { NODE_COLORS, EDGE_COLORS } from './nodeVisuals';
import type { GraphNodeData, GraphEdgeData } from '@/types/graph';

interface Pos { x: number; y: number; z: number; }

function computePositions(nodes: GraphNodeData[], edges: GraphEdgeData[], layout: string): Map<string, Pos> {
  const model = { nodes, edges: edges.map((e) => ({ ...e, source: e.source, target: e.target })) };
  const flat = applyLayout(model as any, (layout as any) || 'force');
  const pos = new Map<string, Pos>();
  for (const n of nodes) {
    const p = flat[n.id] ?? { x: 0, y: 0 };
    pos.set(n.id, { x: p.x / 60, y: -p.y / 60, z: (Math.sin(n.id.length) * 4) });
  }
  return pos;
}

function NodeCard({ data, pos, selected, onSelect }: {
  data: GraphNodeData; pos: Pos; selected: boolean; onSelect: (id: string) => void;
}) {
  const ref = useRef<THREE.Group>(null);
  const color = NODE_COLORS[data.category] ?? '#4d7dff';
  useFrame((state) => {
    if (!ref.current) return;
    const t = state.clock.getElapsedTime();
    ref.current.position.y = pos.y + Math.sin(t * 1.2 + pos.x) * 0.12;
  });
  const size: [number, number] = [3.4, 1.1];
  return (
    <group ref={ref} position={[pos.x, pos.y, pos.z]} onClick={(e) => { e.stopPropagation(); onSelect(data.id); }}>
      <mesh>
        <boxGeometry args={[size[0], size[1], 0.35]} />
        <meshStandardMaterial
          color={color}
          transparent
          opacity={selected ? 0.95 : 0.6}
          emissive={color}
          emissiveIntensity={selected ? 0.8 : 0.25}
        />
      </mesh>
      <Text position={[0, 0.1, 0.2]} fontSize={0.28} color="#ffffff" anchorX="center" anchorY="middle" maxWidth={size[0] - 0.4}>
        {data.label.length > 22 ? data.label.slice(0, 21) + '…' : data.label}
      </Text>
      <Text position={[0, -0.32, 0.2]} fontSize={0.16} color={color} anchorX="center" anchorY="middle">
        {data.category.toUpperCase()}
      </Text>
    </group>
  );
}

function Edges({ edges, posMap }: { edges: GraphEdgeData[]; posMap: Map<string, Pos> }) {
  return (
    <>
      {edges.map((e) => {
        const a = posMap.get(e.source);
        const b = posMap.get(e.target);
        if (!a || !b) return null;
        const color = EDGE_COLORS[e.kind] ?? '#9fb3ff';
        // Tip sits at the target for forward edges, the source for back edges
        // (recursion / loop-back) so the cone always points along the flow.
        const tip = e.direction === 'back' ? a : b;
        const tail = e.direction === 'back' ? b : a;
        const dir = new THREE.Vector3(tip.x - tail.x, tip.y - tail.y, tip.z - tail.z).normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        return (
          <group key={e.id}>
            <Line
              points={[[a.x, a.y, a.z], [b.x, b.y, b.z]]}
              color={color}
              lineWidth={1}
              transparent
              opacity={0.4}
            />
            <mesh position={[tip.x, tip.y, tip.z]} quaternion={quat}>
              <coneGeometry args={[0.12, 0.4, 8]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.4} />
            </mesh>
          </group>
        );
      })}
    </>
  );
}

function Scene() {
  const nodes = useStore((s) => s.graphNodes);
  const edges = useStore((s) => s.graphEdges);
  const layout = useStore((s) => s.settings.layout);
  const selectedNodeId = useStore((s) => s.selectedNodeId);
  const setSelectedNodeId = useStore((s) => s.setSelectedNodeId);

  const posMap = useMemo(() => computePositions(nodes, edges, layout), [nodes, edges, layout]);

  return (
    <>
      <ambientLight intensity={0.6} />
      <pointLight position={[10, 10, 10]} intensity={1.2} />
      <pointLight position={[-10, -5, -10]} intensity={0.5} color="#a06bff" />
      <Edges edges={edges} posMap={posMap} />
      {nodes.map((n) => (
        <NodeCard
          key={n.id}
          data={n}
          pos={posMap.get(n.id) ?? { x: 0, y: 0, z: 0 }}
          selected={selectedNodeId === n.id}
          onSelect={setSelectedNodeId}
        />
      ))}
      <OrbitControls enableDamping dampingFactor={0.1} />
    </>
  );
}

export function Graph3D() {
  const theme = useStore((s) => s.settings.theme);
  const bg = theme === 'light' ? '#eef2f8' : '#05060c';
  return (
    <div className="h-full w-full">
      <Canvas camera={{ position: [0, 0, 18], fov: 55 }} dpr={[1, 2]}>
        <color attach="background" args={[bg]} />
        <Scene />
      </Canvas>
    </div>
  );
}
