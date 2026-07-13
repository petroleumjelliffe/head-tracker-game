import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Chess } from "chess.js";

// Playable chess inside the head-tracked diorama. The board straddles/sits behind
// the screen plane (z = 0): white's army (rank 1) is on the FAR side, black's
// (rank 8) is NEAREST the viewer, so with head tracking the near pieces pop
// toward the glass. Rules/legal moves come from chess.js; this file only renders
// the position and turns clicks into moves (local hot-seat — click both sides).

const LIGHT_SQ = "#d9c7a0";
const DARK_SQ = "#6b4a2f";
const WHITE_PC = "#ece9e0";
const BLACK_PC = "#3a3a42";
const SELECT_SQ = "#4a7dc4";   // selected square tint
const MOVE_DOT = "#5fd06a";    // legal-move marker

const HALF = 3.5;   // center the 8x8 grid on the origin
const FILES = "abcdefgh";

// square "e4" -> { file: 4, rank: 4 }; file/rank are 0-based file + 1-based rank.
const squareId = (fileIdx, rank) => FILES[fileIdx] + rank;

// A single piece built from primitives. All dims scale with the square size s;
// the base sits at local y = 0 (the board surface).
function Piece({ type, color, s }) {
  const mat = <meshStandardMaterial color={color} roughness={0.45} metalness={0.15} />;
  const base = (
    <mesh position={[0, 0.1 * s, 0]}>
      <cylinderGeometry args={[0.3 * s, 0.36 * s, 0.2 * s, 20]} />
      {mat}
    </mesh>
  );

  switch (type) {
    case "P":
      return (
        <group>
          {base}
          <mesh position={[0, 0.42 * s, 0]}>
            <cylinderGeometry args={[0.13 * s, 0.22 * s, 0.42 * s, 16]} />
            {mat}
          </mesh>
          <mesh position={[0, 0.72 * s, 0]}>
            <sphereGeometry args={[0.19 * s, 16, 16]} />
            {mat}
          </mesh>
        </group>
      );
    case "R":
      return (
        <group>
          {base}
          <mesh position={[0, 0.5 * s, 0]}>
            <cylinderGeometry args={[0.24 * s, 0.28 * s, 0.6 * s, 16]} />
            {mat}
          </mesh>
          <mesh position={[0, 0.86 * s, 0]}>
            <cylinderGeometry args={[0.3 * s, 0.25 * s, 0.16 * s, 16]} />
            {mat}
          </mesh>
        </group>
      );
    case "B":
      return (
        <group>
          {base}
          <mesh position={[0, 0.56 * s, 0]}>
            <coneGeometry args={[0.25 * s, 0.72 * s, 20]} />
            {mat}
          </mesh>
          <mesh position={[0, 1.0 * s, 0]}>
            <sphereGeometry args={[0.11 * s, 12, 12]} />
            {mat}
          </mesh>
        </group>
      );
    case "N":
      return (
        <group>
          {base}
          <mesh position={[0, 0.44 * s, 0]}>
            <cylinderGeometry args={[0.2 * s, 0.26 * s, 0.4 * s, 16]} />
            {mat}
          </mesh>
          <mesh position={[0.05 * s, 0.78 * s, 0.02 * s]} rotation={[0.35, 0, 0]}>
            <boxGeometry args={[0.26 * s, 0.46 * s, 0.5 * s]} />
            {mat}
          </mesh>
        </group>
      );
    case "Q":
      return (
        <group>
          {base}
          <mesh position={[0, 0.62 * s, 0]}>
            <cylinderGeometry args={[0.15 * s, 0.28 * s, 0.92 * s, 20]} />
            {mat}
          </mesh>
          <mesh position={[0, 1.15 * s, 0]}>
            <sphereGeometry args={[0.2 * s, 16, 16]} />
            {mat}
          </mesh>
        </group>
      );
    case "K":
      return (
        <group>
          {base}
          <mesh position={[0, 0.66 * s, 0]}>
            <cylinderGeometry args={[0.16 * s, 0.29 * s, 1.0 * s, 20]} />
            {mat}
          </mesh>
          <mesh position={[0, 1.26 * s, 0]}>
            <boxGeometry args={[0.1 * s, 0.36 * s, 0.1 * s]} />
            {mat}
          </mesh>
          <mesh position={[0, 1.28 * s, 0]}>
            <boxGeometry args={[0.28 * s, 0.1 * s, 0.1 * s]} />
            {mat}
          </mesh>
        </group>
      );
    default:
      return base;
  }
}

export default function ChessBoard({
  widthCm = 40,
  heightCm = 29,
  onStatus,
  resetSignal = 0,
}) {
  // Fit the board within ~80% of the window width; keep it square in depth so it
  // spans the same distance in front of and behind the screen.
  const s = Math.min(widthCm * 0.8, 44) / 8;
  const th = 0.14 * s;                 // square tile thickness
  const surfaceY = -heightCm / 2;      // board top aligned with the box floor

  // chess.js holds the authoritative game state; a tick forces a re-render after
  // each mutation (chess.js mutates in place rather than returning new state).
  const gameRef = useRef();
  if (!gameRef.current) gameRef.current = new Chess();
  const game = gameRef.current;
  const [, tick] = useReducer((x) => x + 1, 0);

  const [selected, setSelected] = useState(null);   // e.g. "e2" or null
  const [targets, setTargets] = useState([]);       // legal destination squares

  const report = useMemo(
    () => (g) => {
      onStatus?.({
        turn: g.turn(),
        inCheck: g.inCheck(),
        checkmate: g.isCheckmate(),
        stalemate: g.isStalemate(),
        draw: g.isDraw(),
        gameOver: g.isGameOver(),
      });
    },
    [onStatus],
  );

  // Report initial status once mounted.
  useEffect(() => { report(game); }, [report, game]);

  // Reset when the parent bumps resetSignal (skip the initial value).
  const firstReset = useRef(true);
  useEffect(() => {
    if (firstReset.current) { firstReset.current = false; return; }
    game.reset();
    setSelected(null);
    setTargets([]);
    tick();
    report(game);
  }, [resetSignal, game, report]);

  function clickSquare(square) {
    if (game.isGameOver()) return;
    const piece = game.get(square);

    // Completing a move onto a highlighted target.
    if (selected && targets.includes(square)) {
      // Always promote to queen for now (auto-queen).
      game.move({ from: selected, to: square, promotion: "q" });
      setSelected(null);
      setTargets([]);
      tick();
      report(game);
      return;
    }

    // (Re)selecting one of the side-to-move's own pieces.
    if (piece && piece.color === game.turn()) {
      setSelected(square);
      setTargets(game.moves({ square, verbose: true }).map((m) => m.to));
      return;
    }

    // Anything else clears the selection.
    setSelected(null);
    setTargets([]);
  }

  const board = game.board();

  // Flatten the position into renderable pieces. board[i][j]: i=0 is rank 8.
  const pieces = [];
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 8; j++) {
      const cell = board[i][j];
      if (!cell) continue;
      const rank = 8 - i;
      pieces.push({
        square: cell.square,
        type: cell.type.toUpperCase(),
        color: cell.color === "w" ? WHITE_PC : BLACK_PC,
        x: (j - HALF) * s,
        z: (rank - 1 - HALF) * s,
      });
    }
  }

  // Tiles, keyed by algebraic square so a click knows where it landed.
  const tiles = useMemo(() => {
    const out = [];
    for (let f = 0; f < 8; f++) {
      for (let rank = 1; rank <= 8; rank++) {
        out.push({
          square: squareId(f, rank),
          x: (f - HALF) * s,
          z: (rank - 1 - HALF) * s,
          light: (f + (rank - 1)) % 2 === 1,
        });
      }
    }
    return out;
  }, [s]);

  const boardSpan = 8 * s;
  const zOffset = -boardSpan / 2;   // push the whole board behind the screen (z <= 0)
  const targetSet = new Set(targets);

  const setCursor = (on) => { document.body.style.cursor = on ? "pointer" : "default"; };

  return (
    <group>
      <group position={[0, 0, zOffset]}>
        {/* subtle rim around the board */}
        <mesh position={[0, surfaceY - th, 0]}>
          <boxGeometry args={[boardSpan + 0.5 * s, th, boardSpan + 0.5 * s]} />
          <meshStandardMaterial color="#241a12" roughness={0.8} />
        </mesh>

        {tiles.map((t) => {
          const isSelected = t.square === selected;
          const isTarget = targetSet.has(t.square);
          const color = isSelected ? SELECT_SQ : t.light ? LIGHT_SQ : DARK_SQ;
          return (
            <group key={t.square}>
              <mesh
                position={[t.x, surfaceY - th / 2, t.z]}
                onClick={(e) => { e.stopPropagation(); clickSquare(t.square); }}
                onPointerOver={(e) => { e.stopPropagation(); setCursor(true); }}
                onPointerOut={() => setCursor(false)}
              >
                <boxGeometry args={[s, th, s]} />
                <meshStandardMaterial
                  color={color}
                  roughness={0.65}
                  emissive={isSelected ? SELECT_SQ : "#000000"}
                  emissiveIntensity={isSelected ? 0.35 : 0}
                />
              </mesh>
              {isTarget && (
                <mesh position={[t.x, surfaceY + 0.06 * s, t.z]}>
                  <cylinderGeometry args={[0.16 * s, 0.16 * s, 0.05 * s, 20]} />
                  <meshStandardMaterial
                    color={MOVE_DOT}
                    emissive={MOVE_DOT}
                    emissiveIntensity={0.6}
                    transparent
                    opacity={0.85}
                  />
                </mesh>
              )}
            </group>
          );
        })}

        {pieces.map((p) => (
          <group
            key={p.square}
            position={[p.x, surfaceY, p.z]}
            onClick={(e) => { e.stopPropagation(); clickSquare(p.square); }}
            onPointerOver={(e) => { e.stopPropagation(); setCursor(true); }}
            onPointerOut={() => setCursor(false)}
          >
            <Piece type={p.type} color={p.color} s={s} />
          </group>
        ))}
      </group>
    </group>
  );
}
