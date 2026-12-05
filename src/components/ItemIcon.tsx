import { useEffect, useRef } from 'react';
import type { GameItem } from '../game/types';
import { getItemIconCanvas } from '../game/sprites';

interface ItemIconProps {
  item: GameItem;
  size?: number;
  className?: string;
}

export function ItemIcon({ item, size = 36, className = '' }: ItemIconProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const icon = getItemIconCanvas(item);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(icon, 0, 0, canvas.width, canvas.height);
  }, [item]);

  return (
    <canvas
      ref={canvasRef}
      width={24}
      height={24}
      style={{ width: size, height: size, imageRendering: 'pixelated' }}
      className={`block shrink-0 ${className}`}
    />
  );
}
