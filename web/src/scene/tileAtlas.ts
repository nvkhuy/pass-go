import * as THREE from 'three';
import type { BoardData, TileDef } from '../generated';

const ATLAS_COLS = 8;
const ATLAS_ROWS = 5;
const CELL_W = 256;
const CELL_H = 384;

export const ATLAS_WIDTH = ATLAS_COLS * CELL_W; // 2048
export const ATLAS_HEIGHT = ATLAS_ROWS * CELL_H; // 1920

export function tileUvRect(tileIndex: number): {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
} {
  const col = tileIndex % ATLAS_COLS;
  const row = Math.floor(tileIndex / ATLAS_COLS);
  const u0 = col / ATLAS_COLS;
  const u1 = (col + 1) / ATLAS_COLS;
  // Canvas Y=0 is top; WebGL V=1 is top
  const v1 = 1 - row / ATLAS_ROWS;
  const v0 = 1 - (row + 1) / ATLAS_ROWS;
  return { u0, v0, u1, v1 };
}

function drawPattern(
  ctx: CanvasRenderingContext2D,
  groupId: number,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 3;

  switch (groupId % 4) {
    case 0: // diagonal stripes
      for (let i = -h; i < w + h; i += 18) {
        ctx.beginPath();
        ctx.moveTo(x + i, y);
        ctx.lineTo(x + i - h, y + h);
        ctx.stroke();
      }
      break;
    case 1: // dots
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      for (let dx = 14; dx < w; dx += 24) {
        for (let dy = 14; dy < h; dy += 24) {
          ctx.beginPath();
          ctx.arc(x + dx, y + dy, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    case 2: // vertical bars
      for (let dx = 12; dx < w; dx += 20) {
        ctx.beginPath();
        ctx.moveTo(x + dx, y);
        ctx.lineTo(x + dx, y + h);
        ctx.stroke();
      }
      break;
    case 3: // crosshatch
      for (let i = -h; i < w + h; i += 24) {
        ctx.beginPath();
        ctx.moveTo(x + i, y);
        ctx.lineTo(x + i + h, y + h);
        ctx.moveTo(x + i, y);
        ctx.lineTo(x + i - h, y + h);
        ctx.stroke();
      }
      break;
  }
  ctx.restore();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  startY: number,
  maxWidth: number,
  lineHeight: number,
) {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);

  lines.forEach((ln, idx) => {
    ctx.fillText(ln, cx, startY + idx * lineHeight);
  });
}

function drawTileCell(
  ctx: CanvasRenderingContext2D,
  tile: TileDef,
  board: BoardData,
  ox: number,
  oy: number,
) {
  // Warm parchment ivory card face
  ctx.fillStyle = '#f6f1e4';
  ctx.fillRect(ox, oy, CELL_W, CELL_H);

  // Subtle dark coastal border
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 6;
  ctx.strokeRect(ox + 3, oy + 3, CELL_W - 6, CELL_H - 6);

  const cx = ox + CELL_W / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const k = tile.kind;
  if (k.kind === 'STREET') {
    const group = board.groups.find((g) => g.id === k.group);
    const hex = group?.hex ?? '#64748b';
    const badge = group?.badge ?? '?';

    // Top colour band (faces board center)
    const bandH = 88;
    ctx.fillStyle = hex;
    ctx.fillRect(ox + 6, oy + 6, CELL_W - 12, bandH);
    drawPattern(ctx, k.group, ox + 6, oy + 6, CELL_W - 12, bandH);

    // Colour-blind badge circle
    ctx.fillStyle = 'rgba(15,23,42,0.75)';
    ctx.beginPath();
    ctx.arc(ox + CELL_W - 34, oy + 46, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(badge, ox + CELL_W - 34, oy + 47);

    // District name
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 26px system-ui, sans-serif';
    wrapText(ctx, tile.name.toUpperCase(), cx, oy + 150, CELL_W - 28, 32);

    // Price footer
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(`$${k.price}`, cx, oy + CELL_H - 44);
  } else if (k.kind === 'STATION') {
    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(ox + 6, oy + 6, CELL_W - 12, 64);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('TRANSIT', cx, oy + 38);

    // Stylized compass-train emblem
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(cx, oy + 190, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 42px system-ui, sans-serif';
    ctx.fillText('⚓', cx, oy + 193);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 24px system-ui, sans-serif';
    wrapText(ctx, tile.name.toUpperCase(), cx, oy + 266, CELL_W - 24, 28);

    ctx.fillStyle = '#334155';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(`$${k.price}`, cx, oy + CELL_H - 36);
  } else if (k.kind === 'UTILITY') {
    ctx.fillStyle = '#0f766e';
    ctx.fillRect(ox + 6, oy + 6, CELL_W - 12, 64);
    ctx.fillStyle = '#f0fdfa';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('UTILITY', cx, oy + 38);

    ctx.fillStyle = '#0f766e';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText(tile.index === 12 ? '⚡' : '💧', cx, oy + 185);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 24px system-ui, sans-serif';
    wrapText(ctx, tile.name.toUpperCase(), cx, oy + 265, CELL_W - 24, 28);

    ctx.fillStyle = '#334155';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(`$${k.price}`, cx, oy + CELL_H - 36);
  } else if (k.kind === 'CARD') {
    const isFortune = k.deck === 'FORTUNE';
    ctx.fillStyle = isFortune ? '#f59e0b' : '#2563eb';
    ctx.fillRect(ox + 6, oy + 6, CELL_W - 12, CELL_H - 12);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(ox + 22, oy + 22, CELL_W - 44, CELL_H - 44);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 88px system-ui, sans-serif';
    ctx.fillText(isFortune ? '✦' : '❖', cx, oy + 175);
    ctx.font = 'bold 32px system-ui, sans-serif';
    ctx.fillText(isFortune ? 'FORTUNE' : 'TREASURY', cx, oy + 285);
  } else if (k.kind === 'TAX') {
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(ox + 6, oy + 6, CELL_W - 12, 64);
    ctx.fillStyle = '#fef2f2';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('TAX', cx, oy + 38);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 28px system-ui, sans-serif';
    wrapText(ctx, tile.name.toUpperCase(), cx, oy + 175, CELL_W - 24, 34);

    ctx.fillStyle = '#991b1b';
    ctx.font = 'bold 36px system-ui, sans-serif';
    ctx.fillText(`PAY $${k.amount}`, cx, oy + CELL_H - 64);
  } else if (k.kind === 'GO') {
    ctx.fillStyle = '#065f46';
    ctx.fillRect(ox + 6, oy + 6, CELL_W - 12, CELL_H - 12);
    ctx.fillStyle = '#ecfdf5';
    ctx.font = 'bold 46px system-ui, sans-serif';
    ctx.fillText('PASS GO', cx, oy + 140);
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(`COLLECT $${board.goSalary}`, cx, oy + 230);
    ctx.font = 'bold 54px system-ui, sans-serif';
    ctx.fillText('←', cx, oy + 310);
  } else if (k.kind === 'JAIL') {
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(ox + 6, oy + 6, CELL_W - 12, CELL_H - 12);
    // Inner orange-slate detention box
    ctx.fillStyle = '#ea580c';
    ctx.fillRect(ox + 68, oy + 14, CELL_W - 82, 210);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 5;
    for (let b = 0; b < 5; b++) {
      const bx = ox + 86 + b * 34;
      ctx.beginPath();
      ctx.moveTo(bx, oy + 14);
      ctx.lineTo(bx, oy + 224);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('DETENTION', ox + 155, oy + 120);

    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('JUST VISITING', cx, oy + CELL_H - 54);
  } else if (k.kind === 'FREE_PARKING') {
    ctx.fillStyle = '#0369a1';
    ctx.fillRect(ox + 6, oy + 6, CELL_W - 12, CELL_H - 12);
    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText('⛵', cx, oy + 150);
    ctx.font = 'bold 34px system-ui, sans-serif';
    wrapText(ctx, 'CIVIC PLAZA', cx, oy + 255, CELL_W - 24, 38);
  } else if (k.kind === 'GO_TO_JAIL') {
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(ox + 6, oy + 6, CELL_W - 12, CELL_H - 12);
    ctx.fillStyle = '#fef2f2';
    ctx.font = 'bold 60px system-ui, sans-serif';
    ctx.fillText('⚖', cx, oy + 140);
    ctx.font = 'bold 32px system-ui, sans-serif';
    wrapText(ctx, 'GO TO DETENTION', cx, oy + 245, CELL_W - 24, 38);
  }
}

export function createBoardAtlasTexture(board: BoardData): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_WIDTH;
  canvas.height = ATLAS_HEIGHT;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f6f1e4';
  ctx.fillRect(0, 0, ATLAS_WIDTH, ATLAS_HEIGHT);

  for (const tile of board.tiles) {
    const col = tile.index % ATLAS_COLS;
    const row = Math.floor(tile.index / ATLAS_COLS);
    drawTileCell(ctx, tile, board, col * CELL_W, row * CELL_H);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}
