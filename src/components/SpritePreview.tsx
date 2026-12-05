import React, { useEffect, useRef } from 'react';
import { SpriteEngine } from '../game/sprites';
import type { AnimPose, HeroEquipmentVisual, WeaponItem } from '../game/types';

interface SpritePreviewProps {
  spriteKey: string;
  size?: number;
  animated?: boolean;
  pose?: AnimPose;
  weapon?: WeaponItem | null;
  equipment?: HeroEquipmentVisual | null;
  flip?: boolean;
  className?: string;
}

export const SpritePreview: React.FC<SpritePreviewProps> = ({
  spriteKey,
  size = 64,
  animated = false,
  pose = 'idle',
  weapon = null,
  equipment = null,
  flip = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    const pad = Math.round(size * 0.08);
    const drawSz = size - pad * 2;
    const visual: HeroEquipmentVisual | WeaponItem | null = equipment || weapon;

    if (!animated) {
      ctx.clearRect(0, 0, size, size);
      SpriteEngine.drawFrame(ctx, spriteKey, pose, 0, pad, pad, drawSz, flip, visual);
      return;
    }

    let raf = 0;
    const loop = (now: number) => {
      ctx.clearRect(0, 0, size, size);
      SpriteEngine.drawFrame(
        ctx,
        spriteKey,
        pose,
        (now / 1000) * 5,
        pad,
        pad,
        drawSz,
        flip,
        visual
      );
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [spriteKey, size, animated, pose, weapon, equipment, flip]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      className={`pixelated block shrink-0 ${className}`}
    />
  );
};
