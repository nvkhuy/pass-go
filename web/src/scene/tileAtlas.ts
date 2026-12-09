import * as THREE from 'three';
import type { BoardData, TileDef } from '../generated';

const ATLAS_COLS = 8;
const ATLAS_ROWS = 5;
const CELL_W = 320;
const CELL_H = 480;

export const ATLAS_WIDTH = ATLAS_COLS * CELL_W; // 2560
export const ATLAS_HEIGHT = ATLAS_ROWS * CELL_H; // 2400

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
  const v1 = 1 - row / ATLAS_ROWS;
  const v0 = 1 - (row + 1) / ATLAS_ROWS;
  return { u0, v0, u1, v1 };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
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
  ctx.lineWidth = 4;

  switch (groupId % 4) {
    case 0:
      for (let i = -h; i < w + h; i += 22) {
        ctx.beginPath();
        ctx.moveTo(x + i, y);
        ctx.lineTo(x + i - h, y + h);
        ctx.stroke();
      }
      break;
    case 1:
      ctx.fillStyle = 'rgba(255,255,255,0.24)';
      for (let dx = 18; dx < w; dx += 28) {
        for (let dy = 18; dy < h; dy += 28) {
          ctx.beginPath();
          ctx.arc(x + dx, y + dy, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    case 2:
      for (let dx = 14; dx < w; dx += 24) {
        ctx.beginPath();
        ctx.moveTo(x + dx, y);
        ctx.lineTo(x + dx, y + h);
        ctx.stroke();
      }
      break;
    case 3:
      for (let i = -h; i < w + h; i += 28) {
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

  const offsetY = startY - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((ln, idx) => {
    ctx.fillText(ln, cx, offsetY + idx * lineHeight);
  });
}

// --- Custom Crisp Vector Toy-Style Tile Icons (zero OS emojis) ---

function drawTransitIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle sunny cream emblem plaque
  ctx.fillStyle = '#fff9e6';
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 6;
  drawRoundedRect(ctx, -96, -74, 192, 148, 22);
  ctx.fill();
  ctx.stroke();

  // Bold silhouette locomotive / harbor rail train
  ctx.fillStyle = '#1e293b';
  // Boiler body
  drawRoundedRect(ctx, -64, -22, 118, 46, 12);
  ctx.fill();
  // Cab
  drawRoundedRect(ctx, 14, -52, 46, 52, 8);
  ctx.fill();
  // Cab roof
  drawRoundedRect(ctx, 8, -58, 58, 12, 5);
  ctx.fill();
  // Smokestack
  ctx.beginPath();
  ctx.moveTo(-48, -22);
  ctx.lineTo(-56, -50);
  ctx.lineTo(-30, -50);
  ctx.lineTo(-36, -22);
  ctx.closePath();
  ctx.fill();
  // Cowcatcher
  ctx.beginPath();
  ctx.moveTo(-64, 24);
  ctx.lineTo(-80, 34);
  ctx.lineTo(-56, 34);
  ctx.closePath();
  ctx.fill();
  // Cab window
  ctx.fillStyle = '#fef3c7';
  drawRoundedRect(ctx, 24, -40, 26, 20, 4);
  ctx.fill();
  // Wheels
  ctx.fillStyle = '#1e293b';
  for (const wx of [-40, -6, 32]) {
    ctx.beginPath();
    ctx.arc(wx, 34, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(wx, 34, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
  }
  // Track bar
  ctx.fillStyle = '#b45309';
  drawRoundedRect(ctx, -78, 52, 156, 8, 4);
  ctx.fill();

  ctx.restore();
}

function drawLightbulbIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  ctx.translate(cx, cy);

  // Sunburst rays
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 62, Math.sin(a) * 62 - 14);
    ctx.lineTo(Math.cos(a) * 80, Math.sin(a) * 80 - 14);
    ctx.stroke();
  }

  // Bulb glass
  ctx.fillStyle = '#fde047';
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(0, -14, 46, Math.PI * 0.78, Math.PI * 0.22, false);
  ctx.lineTo(24, 34);
  ctx.lineTo(-24, 34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner highlight
  ctx.fillStyle = '#fef9c3';
  ctx.beginPath();
  ctx.arc(-14, -24, 13, 0, Math.PI * 2);
  ctx.fill();

  // Filament
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-12, 22);
  ctx.lineTo(-8, -8);
  ctx.lineTo(0, 2);
  ctx.lineTo(8, -8);
  ctx.lineTo(12, 22);
  ctx.stroke();

  // Screw cap
  ctx.fillStyle = '#94a3b8';
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 6;
  drawRoundedRect(ctx, -22, 34, 44, 24, 6);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-20, 46);
  ctx.lineTo(20, 46);
  ctx.stroke();

  ctx.restore();
}

function drawWaterworksIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  ctx.translate(cx, cy);

  // Pipe / faucet body
  ctx.fillStyle = '#e2e8f0';
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 7;
  drawRoundedRect(ctx, -68, -14, 114, 32, 10);
  ctx.fill();
  ctx.stroke();

  // Downward spout
  drawRoundedRect(ctx, 22, -14, 34, 52, 10);
  ctx.fill();
  ctx.stroke();

  // Valve stem & wheel handle
  ctx.fillStyle = '#0ea5e9';
  drawRoundedRect(ctx, -18, -42, 24, 28, 4);
  ctx.fill();
  ctx.stroke();
  drawRoundedRect(ctx, -46, -58, 80, 18, 9);
  ctx.fill();
  ctx.stroke();

  // Big bright water droplet
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(39, 44);
  ctx.bezierCurveTo(60, 68, 58, 84, 39, 84);
  ctx.bezierCurveTo(20, 84, 18, 68, 39, 44);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawTreasuryChestIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  ctx.translate(cx, cy);

  // Glow aura
  ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
  ctx.beginPath();
  ctx.arc(0, 0, 84, 0, Math.PI * 2);
  ctx.fill();

  // Chest body
  ctx.fillStyle = '#0284c7';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 7;
  drawRoundedRect(ctx, -66, -12, 132, 74, 12);
  ctx.fill();
  ctx.stroke();

  // Chest domed lid
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.roundRect(-72, -58, 144, 52, [24, 24, 6, 6]);
  ctx.fill();
  ctx.stroke();

  // Gold straps
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(-44, -56, 18, 116);
  ctx.fillRect(26, -56, 18, 116);
  ctx.strokeRect(-44, -56, 18, 116);
  ctx.strokeRect(26, -56, 18, 116);

  // Center golden lock clasp
  ctx.fillStyle = '#f59e0b';
  drawRoundedRect(ctx, -18, -22, 36, 40, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(0, -4, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawTaxIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, isHarbor: boolean) {
  ctx.save();
  ctx.translate(cx, cy);

  if (isHarbor) {
    // Golden diamond ring emblem
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(0, 14, 38, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 14, 45, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 14, 31, 0, Math.PI * 2);
    ctx.stroke();

    // Faceted gem
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, -56);
    ctx.lineTo(30, -34);
    ctx.lineTo(18, -14);
    ctx.lineTo(-18, -14);
    ctx.lineTo(-30, -34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Stacked golden coin seal
    for (let i = 2; i >= 0; i--) {
      const y = i * 16 - 12;
      ctx.fillStyle = i === 0 ? '#fbbf24' : '#f59e0b';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.ellipse(0, y, 52, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#78350f';
    ctx.font = '900 32px "Fredoka", "Nunito", system-ui, sans-serif';
    ctx.fillText('$', 0, -10);
  }

  ctx.restore();
}

function drawSailboatIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  ctx.translate(cx, cy);

  // Hull
  ctx.fillStyle = '#e63946';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(-74, 24);
  ctx.lineTo(74, 24);
  ctx.lineTo(52, 62);
  ctx.lineTo(-52, 62);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Mast
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(0, 24);
  ctx.lineTo(0, -68);
  ctx.stroke();

  // Main sail
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(6, -62);
  ctx.lineTo(64, 14);
  ctx.lineTo(6, 14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Front jib sail
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.moveTo(-6, -48);
  ctx.lineTo(-54, 14);
  ctx.lineTo(-6, 14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Water wave
  ctx.strokeStyle = '#0ea5e9';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-76, 76);
  ctx.quadraticCurveTo(-38, 64, 0, 76);
  ctx.quadraticCurveTo(38, 88, 76, 76);
  ctx.stroke();

  ctx.restore();
}

function drawWardenBadgeIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  ctx.translate(cx, cy);

  // Shield badge
  ctx.fillStyle = '#2563eb';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(0, -68);
  ctx.lineTo(62, -42);
  ctx.lineTo(52, 26);
  ctx.quadraticCurveTo(0, 74, 0, 74);
  ctx.quadraticCurveTo(0, 74, -52, 26);
  ctx.lineTo(-62, -42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Golden star inside shield
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 34 : 15;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawTileCell(
  ctx: CanvasRenderingContext2D,
  tile: TileDef,
  board: BoardData,
  ox: number,
  oy: number,
) {
  // Crisp sunlit mint-cream ceramic tile base (Monopoly GO! palette)
  ctx.fillStyle = '#eaf6ee';
  ctx.fillRect(ox, oy, CELL_W, CELL_H);

  // Subtle top glossy highlight inside tile
  const shine = ctx.createLinearGradient(ox, oy, ox, oy + CELL_H);
  shine.addColorStop(0, 'rgba(255,255,255,0.65)');
  shine.addColorStop(0.5, 'rgba(255,255,255,0.08)');
  shine.addColorStop(1, 'rgba(20,83,45,0.06)');
  ctx.fillStyle = shine;
  ctx.fillRect(ox, oy, CELL_W, CELL_H);

  // Crisp slate-teal tile border
  ctx.strokeStyle = '#2d4f49';
  ctx.lineWidth = 7;
  ctx.strokeRect(ox + 3.5, oy + 3.5, CELL_W - 7, CELL_H - 7);

  const cx = ox + CELL_W / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fontFamily = '"Fredoka", "Nunito", system-ui, sans-serif';

  const k = tile.kind;
  if (k.kind === 'STREET') {
    const group = board.groups.find((g) => g.id === k.group);
    const hex = group?.hex ?? '#64748b';
    const badge = group?.badge ?? '?';

    // Top color band (faces board center — paired with raised 3D glossy bar on Board3D)
    const bandH = 104;
    ctx.fillStyle = hex;
    ctx.fillRect(ox + 7, oy + 7, CELL_W - 14, bandH);
    drawPattern(ctx, k.group, ox + 7, oy + 7, CELL_W - 14, bandH);

    // Crisp separator line under band
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(ox + 7, oy + 7 + bandH, CELL_W - 14, 5);

    // Clean color-blind pill badge positioned neatly just below the raised 3D color bar
    ctx.fillStyle = hex;
    ctx.beginPath();
    ctx.arc(ox + CELL_W - 40, oy + bandH + 40, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 24px ${fontFamily}`;
    ctx.fillText(badge, ox + CELL_W - 40, oy + bandH + 42);

    // Street name (bold, dark ink, high contrast)
    ctx.fillStyle = '#0f2922';
    ctx.font = `900 36px ${fontFamily}`;
    wrapText(ctx, tile.name.toUpperCase(), cx, oy + 242, CELL_W - 34, 42);

    // Crisp price pill at bottom
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    drawRoundedRect(ctx, cx - 76, oy + CELL_H - 96, 152, 56, 16);
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = `900 34px ${fontFamily}`;
    ctx.fillText(`$${k.price}`, cx, oy + CELL_H - 66);
  } else if (k.kind === 'STATION') {
    // Bright crisp cream-white raised railroad/transit tile look
    ctx.fillStyle = '#fdfcf6';
    ctx.fillRect(ox + 7, oy + 7, CELL_W - 14, CELL_H - 14);

    ctx.fillStyle = '#0f172a';
    ctx.font = `800 28px ${fontFamily}`;
    wrapText(ctx, tile.name.toUpperCase(), cx, oy + 76, CELL_W - 30, 34);

    drawTransitIcon(ctx, cx, oy + 242);

    ctx.fillStyle = '#0f172a';
    ctx.font = `900 34px ${fontFamily}`;
    ctx.fillText(`$${k.price}`, cx, oy + CELL_H - 54);
  } else if (k.kind === 'UTILITY') {
    ctx.fillStyle = '#0f172a';
    ctx.font = `800 28px ${fontFamily}`;
    wrapText(ctx, tile.name.toUpperCase(), cx, oy + 78, CELL_W - 30, 34);

    if (tile.index === 12) {
      drawLightbulbIcon(ctx, cx, oy + 240);
    } else {
      drawWaterworksIcon(ctx, cx, oy + 240);
    }

    ctx.fillStyle = '#0f172a';
    ctx.font = `900 34px ${fontFamily}`;
    ctx.fillText(`$${k.price}`, cx, oy + CELL_H - 54);
  } else if (k.kind === 'CARD') {
    const isFortune = k.deck === 'FORTUNE';
    if (isFortune) {
      // Bright vibrant ? in distinct colors across tiles 7 (magenta), 22 (cyan), 36 (orange)
      const qColor = tile.index === 7 ? '#d946ef' : tile.index === 22 ? '#0ea5e9' : '#f97316';
      ctx.fillStyle = '#0f2922';
      ctx.font = `800 32px ${fontFamily}`;
      ctx.fillText('FORTUNE', cx, oy + 72);

      ctx.save();
      ctx.font = `900 248px ${fontFamily}`;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 22;
      ctx.strokeText('?', cx, oy + 276);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 10;
      ctx.strokeText('?', cx, oy + 276);
      ctx.fillStyle = qColor;
      ctx.fillText('?', cx, oy + 276);
      ctx.restore();
    } else {
      ctx.fillStyle = '#0f2922';
      ctx.font = `800 32px ${fontFamily}`;
      ctx.fillText('TREASURY', cx, oy + 72);

      drawTreasuryChestIcon(ctx, cx, oy + 266);
    }
  } else if (k.kind === 'TAX') {
    ctx.fillStyle = '#0f172a';
    ctx.font = `800 30px ${fontFamily}`;
    wrapText(ctx, tile.name.toUpperCase(), cx, oy + 78, CELL_W - 32, 34);

    drawTaxIcon(ctx, cx, oy + 240, tile.index === 38);

    ctx.fillStyle = '#b91c1c';
    ctx.font = `900 34px ${fontFamily}`;
    ctx.fillText(`PAY $${k.amount}`, cx, oy + CELL_H - 54);
  } else if (k.kind === 'GO') {
    // Crisp bright PASS GO corner with bold red directional arrow
    ctx.fillStyle = '#eaf7ee';
    ctx.fillRect(ox + 7, oy + 7, CELL_W - 14, CELL_H - 14);

    ctx.fillStyle = '#0f2922';
    ctx.font = `800 28px ${fontFamily}`;
    ctx.fillText(`COLLECT $${board.goSalary}`, cx, oy + 86);
    ctx.font = `700 22px ${fontFamily}`;
    ctx.fillStyle = '#334155';
    ctx.fillText('AS YOU PASS', cx, oy + 122);

    // Big bold PASS GO emblem
    ctx.save();
    ctx.fillStyle = '#e63946';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 10;
    ctx.font = `900 88px ${fontFamily}`;
    ctx.strokeText('GO', cx, oy + 242);
    ctx.fillText('GO', cx, oy + 242);
    ctx.fillStyle = '#0f2922';
    ctx.font = `900 36px ${fontFamily}`;
    ctx.fillText('PASS', cx, oy + 174);
    ctx.restore();

    // Chunky red directional arrow pointing left (toward Harbor Alley)
    ctx.fillStyle = '#e63946';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(ox + 42, oy + 372);
    ctx.lineTo(ox + 124, oy + 324);
    ctx.lineTo(ox + 124, oy + 352);
    ctx.lineTo(ox + 276, oy + 352);
    ctx.lineTo(ox + 276, oy + 392);
    ctx.lineTo(ox + 124, oy + 392);
    ctx.lineTo(ox + 124, oy + 420);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (k.kind === 'JAIL') {
    // Classic bright corner cell: sunny orange Detention square inside cream walkway
    ctx.fillStyle = '#eaf6ee';
    ctx.fillRect(ox + 7, oy + 7, CELL_W - 14, CELL_H - 14);

    // Orange inner cell block
    ctx.fillStyle = '#f97316';
    ctx.fillRect(ox + 84, oy + 12, CELL_W - 96, 300);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 7;
    ctx.strokeRect(ox + 84, oy + 12, CELL_W - 96, 300);

    // White barred window inside detention
    ctx.fillStyle = '#ffffff';
    drawRoundedRect(ctx, ox + 114, oy + 52, 162, 174, 14);
    ctx.fill();
    ctx.stroke();

    ctx.lineWidth = 7;
    for (let b = 0; b < 5; b++) {
      const bx = ox + 138 + b * 28;
      ctx.beginPath();
      ctx.moveTo(bx, oy + 52);
      ctx.lineTo(bx, oy + 226);
      ctx.stroke();
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = `900 28px ${fontFamily}`;
    ctx.fillText('DETENTION', ox + 196, oy + 272);

    ctx.fillStyle = '#0f2922';
    ctx.font = `900 30px ${fontFamily}`;
    ctx.fillText('JUST VISITING', cx, oy + CELL_H - 68);
  } else if (k.kind === 'FREE_PARKING') {
    ctx.fillStyle = '#eaf6ee';
    ctx.fillRect(ox + 7, oy + 7, CELL_W - 14, CELL_H - 14);

    ctx.fillStyle = '#0f2922';
    ctx.font = `900 34px ${fontFamily}`;
    ctx.fillText('CIVIC PLAZA', cx, oy + 86);

    drawSailboatIcon(ctx, cx, oy + 242);

    ctx.fillStyle = '#0284c7';
    ctx.font = `800 26px ${fontFamily}`;
    ctx.fillText('FREE HARBOR', cx, oy + CELL_H - 64);
  } else if (k.kind === 'GO_TO_JAIL') {
    ctx.fillStyle = '#eaf6ee';
    ctx.fillRect(ox + 7, oy + 7, CELL_W - 14, CELL_H - 14);

    ctx.fillStyle = '#b91c1c';
    ctx.font = `900 34px ${fontFamily}`;
    ctx.fillText('GO TO', cx, oy + 76);

    drawWardenBadgeIcon(ctx, cx, oy + 236);

    ctx.fillStyle = '#0f2922';
    ctx.font = `900 34px ${fontFamily}`;
    ctx.fillText('DETENTION', cx, oy + CELL_H - 66);
  }
}

export function createBoardAtlasTexture(board: BoardData): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_WIDTH;
  canvas.height = ATLAS_HEIGHT;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#eaf6ee';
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
