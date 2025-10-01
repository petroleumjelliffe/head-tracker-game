import React from "react";
import { Group } from "three";

/**
 * Procedural chessboard with basic pieces.
 * Each square is 1 unit; board centered at origin.
 */
export default function ChessBoard() {
  const squares = [];
  const size = 8; // 8x8 grid

  for (let x = 0; x < size; x++) {
    for (let z = 0; z < size; z++) {
      const isBlack = (x + z) % 2 === 1;
      squares.push(
        <mesh
          key={`${x}-${z}`}
          position={[x - size / 2 + 0.5, 0, z - size / 2 + 0.5]}
          receiveShadow
        >
          <boxGeometry args={[1, 0.05, 1]} />
          <meshStandardMaterial color={isBlack ? "#222" : "#eee"} />
        </mesh>
      );
    }
  }

  // Simple pawns as placeholders
  const pieces = [];
  for (let x = 0; x < size; x++) {
    // White pawns (near)
    pieces.push(
      <mesh key={`wp-${x}`} position={[x - size / 2 + 0.5, 0.4, 1.5]}>
        <cylinderGeometry args={[0.15, 0.2, 0.8, 16]} />
        <meshStandardMaterial color="#fff" />
      </mesh>
    );

    // Black pawns (far)
    pieces.push(
      <mesh key={`bp-${x}`} position={[x - size / 2 + 0.5, 0.4, -2.5]}>
        <cylinderGeometry args={[0.15, 0.2, 0.8, 16]} />
        <meshStandardMaterial color="#111" />
      </mesh>
    );
  }

  return (
    <group position={[0, -1, 0]}>
      {squares}
      {pieces}
    </group>
  );
}
