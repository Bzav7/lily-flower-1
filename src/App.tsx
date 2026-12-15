import { useCallback, useEffect, useRef, useState } from 'react';
import { LilyStage } from './lily/LilyStage';
import { generateRandomSeed } from './lily/prng';

function getInitialSeed(): number {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('seed');
    if (raw) {
      const parsed = Number.parseInt(raw, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        return parsed;
      }
    }
  }
  return generateRandomSeed();
}

export default function App() {
  const [seed, setSeed] = useState<number>(() => getInitialSeed());
  const [isDragging, setIsDragging] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<LilyStage | null>(null);
  const seedRef = useRef<number>(seed);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    try {
      const stage = new LilyStage(host, seedRef.current, {
        onDragStateChange: setIsDragging,
      });
      stageRef.current = stage;
      setWebglError(null);

      return () => {
        stage.dispose();
        stageRef.current = null;
      };
    } catch {
      setWebglError(
        'WebGL is unavailable in this browser. Enable hardware acceleration or switch to a WebGL-capable browser to view the particle lily.',
      );
      return undefined;
    }
  }, []);

  const handleNewSeed = useCallback(() => {
    const next = generateRandomSeed(seedRef.current);
    seedRef.current = next;
    setSeed(next);
    stageRef.current?.loadSeed(next, false);
  }, []);

  return (
    <main className="lily-page">
      <div
        ref={hostRef}
        className="lily-canvas-host"
        data-dragging={isDragging ? 'true' : 'false'}
        aria-label="Interactive generative particle art of a lily flower. Drag to rotate."
        role="img"
      />

      {webglError && (
        <div className="lily-fallback" role="alert">
          <p>{webglError}</p>
        </div>
      )}

      <header className="lily-chrome">
        <div className="lily-identity">
          <h1 className="lily-title">Lily Flower</h1>
          <p className="lily-seed" aria-live="polite">
            Seed #{seed}
          </p>
        </div>

        <button type="button" className="new-seed-button" onClick={handleNewSeed}>
          New Seed
        </button>
      </header>
    </main>
  );
}
