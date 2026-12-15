import { CardId } from '../sim/balance';

export const TEAM = ['#3d8bff', '#ff4d5a'];
export const TEAM_DARK = ['#1d4fa8', '#a8202e'];
const OUT = '#1a1f2e';

export interface SpriteOpts {
  team: 0 | 1;
  t: number;
  face: number;
  lunge?: number;
  lx?: number;
  ly?: number;
  flash?: number;
  moving?: boolean;
  aim?: number;
  alpha?: number;
  noShadow?: boolean;
  noRing?: boolean;
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, stroke = true) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) ctx.stroke();
}

export function drawSprite(ctx: CanvasRenderingContext2D, card: CardId, px: number, py: number, rad: number, o: SpriteOpts) {
  ctx.save();
  if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
  const flying = card === 'wyrm';
  if (!o.noShadow) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(px, py + rad * (flying ? 1.45 : 0.55), rad * (flying ? 0.7 : 0.95), rad * (flying ? 0.28 : 0.4), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!o.noRing && card !== 'cannon') {
    ctx.strokeStyle = TEAM[o.team];
    ctx.lineWidth = Math.max(1.5, rad * 0.16);
    ctx.globalAlpha = (o.alpha ?? 1) * 0.9;
    ctx.beginPath();
    ctx.ellipse(px, py + rad * 0.55, rad * 1.02, rad * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = o.alpha ?? 1;
  }
  const bob = o.moving ? Math.sin(o.t * 12) * 0.07 : Math.sin(o.t * 3) * 0.02;
  const lunge = o.lunge ?? 0;
  const lx = (o.lx ?? 0) * lunge * rad * 0.7;
  const ly = (o.ly ?? 0) * lunge * rad * 0.7;
  ctx.translate(px + lx, py + ly + bob * rad - (flying ? rad * 0.9 : 0));
  ctx.scale(rad, rad);
  ctx.lineWidth = 0.1;
  ctx.strokeStyle = OUT;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const f = o.face >= 0 ? 1 : -1;
  const team = TEAM[o.team];
  const teamD = TEAM_DARK[o.team];
  switch (card) {
    case 'knight': {
      ctx.save();
      ctx.scale(f, 1);
      ctx.rotate(lunge * 0.9);
      ctx.beginPath();
      ctx.moveTo(0.7, 0.2);
      ctx.lineTo(1.5, -0.7);
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 0.34;
      ctx.stroke();
      ctx.strokeStyle = '#e9f1fa';
      ctx.lineWidth = 0.2;
      ctx.stroke();
      ctx.restore();
      ctx.lineWidth = 0.1;
      ctx.strokeStyle = OUT;
      circle(ctx, 0, 0.1, 0.92, '#8da3bd');
      circle(ctx, -f * 0.55, 0.15, 0.4, teamD);
      circle(ctx, 0, -0.18, 0.62, '#b9c9dc');
      ctx.fillStyle = '#1d2433';
      ctx.fillRect(-0.4, -0.25, 0.8, 0.14);
      ctx.fillStyle = team;
      ctx.beginPath();
      ctx.moveTo(-0.05, -0.8);
      ctx.quadraticCurveTo(f * 0.5, -1.25, f * 0.95, -0.6);
      ctx.quadraticCurveTo(f * 0.4, -0.75, -0.05, -0.55);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'colossus': {
      ctx.save();
      ctx.scale(1, 1);
      circle(ctx, -1.0, 0.35 - lunge * 0.4, 0.38, '#a98f78');
      circle(ctx, 1.0, 0.35 - lunge * 0.4, 0.38, '#a98f78');
      ctx.beginPath();
      ctx.roundRect(-0.85, -0.55, 1.7, 1.55, 0.35);
      ctx.fillStyle = '#c0a58b';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = teamD;
      ctx.fillRect(-0.85, 0.35, 1.7, 0.28);
      ctx.fillStyle = team;
      ctx.fillRect(-0.12, 0.35, 0.24, 0.28);
      circle(ctx, 0, -0.65, 0.5, '#d2b79c');
      ctx.fillStyle = '#2a2018';
      ctx.fillRect(-0.34, -0.78, 0.68, 0.12);
      ctx.beginPath();
      ctx.arc(-0.2, -0.66, 0.07, 0, 7);
      ctx.arc(0.2, -0.66, 0.07, 0, 7);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'bowmen': {
      ctx.save();
      ctx.scale(f, 1);
      ctx.beginPath();
      ctx.arc(0.75, 0.05, 0.85, -1.1, 1.1);
      ctx.strokeStyle = '#6b4423';
      ctx.lineWidth = 0.2;
      ctx.stroke();
      ctx.strokeStyle = '#eee';
      ctx.lineWidth = 0.05 + lunge * 0.04;
      ctx.beginPath();
      ctx.moveTo(1.15, -0.72 + 0);
      ctx.lineTo(0.75 - lunge * 0.5, 0.05);
      ctx.lineTo(1.15, 0.8);
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 0.1;
      circle(ctx, 0, 0.35, 0.72, '#3f9b4e');
      circle(ctx, 0, -0.2, 0.62, '#f1c7a1');
      ctx.fillStyle = '#2f7a3c';
      ctx.beginPath();
      ctx.arc(0, -0.3, 0.72, Math.PI, 0);
      ctx.lineTo(0.55, -0.05);
      ctx.lineTo(-0.55, -0.05);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = team;
      ctx.fillRect(-0.55, -0.1, 1.1, 0.12);
      ctx.fillStyle = OUT;
      ctx.beginPath();
      ctx.arc(-0.2 * f, -0.12, 0.06, 0, 7);
      ctx.arc(0.2 * f, -0.12, 0.06, 0, 7);
      ctx.fill();
      break;
    }
    case 'bones': {
      circle(ctx, 0, 0.35, 0.55, '#e9e6da');
      circle(ctx, 0, -0.1, 0.85, '#f4f1e6');
      ctx.fillStyle = OUT;
      ctx.beginPath();
      ctx.ellipse(-0.3, -0.12, 0.2, 0.26, 0, 0, 7);
      ctx.ellipse(0.3, -0.12, 0.2, 0.26, 0, 0, 7);
      ctx.fill();
      ctx.fillRect(-0.1, 0.3, 0.2, 0.3);
      ctx.fillStyle = team;
      ctx.fillRect(-0.6, 0.55, 1.2, 0.18);
      ctx.save();
      ctx.scale(f, 1);
      ctx.rotate(lunge);
      ctx.strokeStyle = '#d8d2c2';
      ctx.lineWidth = 0.2;
      ctx.beginPath();
      ctx.moveTo(0.7, 0.4);
      ctx.lineTo(1.4, -0.3);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'wyrm': {
      const flap = Math.sin(o.t * 14) * 0.5;
      ctx.fillStyle = '#7a4fd6';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * 0.4, 0);
        ctx.quadraticCurveTo(s * 1.6, -1.2 - flap, s * 1.9, 0.1 - flap * 0.6);
        ctx.quadraticCurveTo(s * 1.2, 0.2, s * 0.4, 0.55);
        ctx.fill();
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(0, 0.1, 0.62, 0.85, 0, 0, 7);
      ctx.fillStyle = '#3ec7a0';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#b6f1de';
      ctx.beginPath();
      ctx.ellipse(0, 0.3, 0.38, 0.5, 0, 0, 7);
      ctx.fill();
      circle(ctx, 0, -0.75, 0.5, '#3ec7a0');
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(-0.2, -0.82, 0.13, 0, 7);
      ctx.arc(0.2, -0.82, 0.13, 0, 7);
      ctx.fill();
      ctx.fillStyle = OUT;
      ctx.beginPath();
      ctx.arc(-0.2, -0.82, 0.06, 0, 7);
      ctx.arc(0.2, -0.82, 0.06, 0, 7);
      ctx.fill();
      ctx.fillStyle = team;
      ctx.beginPath();
      ctx.moveTo(-0.15, -1.15);
      ctx.lineTo(0, -1.5);
      ctx.lineTo(0.15, -1.15);
      ctx.fill();
      if (lunge > 0.3) circle(ctx, 0, -0.45, 0.2 + lunge * 0.2, '#ffb02e', false);
      break;
    }
    case 'bomber': {
      circle(ctx, 0, 0.3, 0.7, '#5b6b9a');
      circle(ctx, 0, -0.2, 0.62, '#f1c7a1');
      ctx.fillStyle = team;
      ctx.beginPath();
      ctx.arc(0, -0.28, 0.66, Math.PI, 0);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = OUT;
      ctx.beginPath();
      ctx.arc(-0.2, -0.12, 0.07, 0, 7);
      ctx.arc(0.2, -0.12, 0.07, 0, 7);
      ctx.fill();
      const bx = f * (0.85 - lunge * 0.5);
      const by = 0.2 - lunge * 0.7;
      circle(ctx, bx, by, 0.36, '#232733');
      ctx.strokeStyle = '#ffb02e';
      ctx.lineWidth = 0.08;
      ctx.beginPath();
      ctx.moveTo(bx, by - 0.36);
      ctx.lineTo(bx + 0.15, by - 0.6);
      ctx.stroke();
      circle(ctx, bx + 0.15, by - 0.62, 0.09 + Math.sin(o.t * 20) * 0.03, '#ffd34d', false);
      break;
    }
    case 'cannon': {
      ctx.fillStyle = 'rgba(0,0,0,0.0)';
      circle(ctx, -0.85, 0.65, 0.42, '#5a4630');
      circle(ctx, 0.85, 0.65, 0.42, '#5a4630');
      ctx.beginPath();
      ctx.roundRect(-1.1, 0.0, 2.2, 0.85, 0.3);
      ctx.fillStyle = '#7a5a3a';
      ctx.fill();
      ctx.stroke();
      ctx.save();
      ctx.translate(0, -0.1);
      ctx.rotate(o.aim ?? -Math.PI / 2);
      ctx.beginPath();
      ctx.roundRect(-0.15 + lunge * -0.25, -0.38, 1.7, 0.76, 0.3);
      ctx.fillStyle = '#394150';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#556073';
      ctx.fillRect(1.25 - lunge * 0.25, -0.43, 0.3, 0.86);
      ctx.restore();
      circle(ctx, 0, -0.1, 0.5, '#4a5568');
      circle(ctx, 0, -0.1, 0.22, team);
      break;
    }
    case 'rats': {
      ctx.save();
      ctx.scale(f, 1);
      ctx.strokeStyle = '#d28a9b';
      ctx.lineWidth = 0.14;
      ctx.beginPath();
      ctx.moveTo(-0.8, 0.3);
      ctx.quadraticCurveTo(-1.5, 0.8 + Math.sin(o.t * 10) * 0.3, -1.6, 0.1);
      ctx.stroke();
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 0.1;
      ctx.beginPath();
      ctx.ellipse(0, 0.2, 1.0, 0.72, 0, 0, 7);
      ctx.fillStyle = '#9a9aa8';
      ctx.fill();
      ctx.stroke();
      circle(ctx, 0.75, -0.15, 0.5, '#aeaebb');
      circle(ctx, 0.35, -0.55, 0.28, '#e8a6b6');
      circle(ctx, 0.95, -0.5, 0.26, '#e8a6b6');
      circle(ctx, 1.1, -0.1, 0.1, '#ff5470', false);
      ctx.fillStyle = OUT;
      ctx.beginPath();
      ctx.arc(0.75, -0.25, 0.07, 0, 7);
      ctx.fill();
      ctx.fillStyle = team;
      ctx.fillRect(-0.3, 0.15, 0.7, 0.18);
      ctx.restore();
      break;
    }
    case 'raider': {
      ctx.save();
      ctx.scale(f, 1);
      ctx.fillStyle = teamD;
      ctx.beginPath();
      ctx.moveTo(-0.5, -0.1);
      ctx.lineTo(-1.5 - Math.sin(o.t * 16) * 0.15, 0.1);
      ctx.lineTo(-0.5, 0.45);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      circle(ctx, 0, 0.2, 0.85, '#e0762c');
      circle(ctx, 0, -0.25, 0.62, '#f1c7a1');
      ctx.fillStyle = team;
      ctx.beginPath();
      ctx.moveTo(-0.15, -0.8);
      ctx.lineTo(0, -1.45);
      ctx.lineTo(0.15, -0.8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = OUT;
      ctx.beginPath();
      ctx.arc(-0.2, -0.2, 0.07, 0, 7);
      ctx.arc(0.2, -0.2, 0.07, 0, 7);
      ctx.fill();
      ctx.strokeStyle = OUT;
      ctx.beginPath();
      ctx.moveTo(-0.22, -0.34);
      ctx.lineTo(-0.06, -0.28);
      ctx.moveTo(0.22, -0.34);
      ctx.lineTo(0.06, -0.28);
      ctx.stroke();
      ctx.save();
      ctx.scale(f, 1);
      ctx.rotate(lunge * 1.1);
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 0.34;
      ctx.beginPath();
      ctx.moveTo(0.65, 0.3);
      ctx.lineTo(1.4, -0.4);
      ctx.stroke();
      ctx.strokeStyle = '#ffd34d';
      ctx.lineWidth = 0.2;
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'fireball': {
      const g = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 1.2);
      g.addColorStop(0, '#fff6c2');
      g.addColorStop(0.4, '#ffb02e');
      g.addColorStop(1, '#e8431a');
      ctx.fillStyle = g;
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const rr = i % 2 ? 0.8 : 1.15 + Math.sin(o.t * 12 + i) * 0.08;
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
  }
  if ((o.flash ?? 0) > 0) {
    ctx.globalAlpha = Math.min(1, (o.flash ?? 0) * 6) * 0.75;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(0, 0, card === 'colossus' ? 1.25 : 1.0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawCrown(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, fill: string, stroke = '#1a1f2e') {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(-1, 0.7);
  ctx.lineTo(-1.1, -0.6);
  ctx.lineTo(-0.5, -0.1);
  ctx.lineTo(0, -0.9);
  ctx.lineTo(0.5, -0.1);
  ctx.lineTo(1.1, -0.6);
  ctx.lineTo(1, 0.7);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 0.14;
  ctx.strokeStyle = stroke;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

export function cardIcon(card: CardId, size: number, team: 0 | 1 = 0): HTMLCanvasElement {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const c = document.createElement('canvas');
  c.width = c.height = Math.round(size * dpr);
  c.style.width = c.style.height = size + 'px';
  const ctx = c.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const unit: Record<CardId, number> = {
    knight: 0.3,
    colossus: 0.26,
    bowmen: 0.3,
    bones: 0.3,
    wyrm: 0.22,
    bomber: 0.3,
    fireball: 0.3,
    cannon: 0.27,
    rats: 0.26,
    raider: 0.27,
  };
  const r = size * unit[card];
  const cy = size * (card === 'wyrm' ? 0.62 : 0.5);
  const o = { team, t: 0.4, face: 1, noShadow: true, noRing: true, moving: false };
  if (card === 'bowmen') {
    drawSprite(ctx, card, size * 0.32, cy, r * 0.82, { ...o, face: 1 });
    drawSprite(ctx, card, size * 0.66, cy + size * 0.06, r * 0.82, { ...o, face: 1 });
  } else if (card === 'bones') {
    drawSprite(ctx, card, size * 0.3, cy + size * 0.08, r * 0.6, o);
    drawSprite(ctx, card, size * 0.7, cy + size * 0.08, r * 0.6, o);
    drawSprite(ctx, card, size * 0.5, cy - size * 0.1, r * 0.7, o);
  } else if (card === 'rats') {
    drawSprite(ctx, card, size * 0.4, cy - size * 0.05, r * 0.8, o);
    drawSprite(ctx, card, size * 0.62, cy + size * 0.14, r * 0.8, o);
  } else {
    drawSprite(ctx, card, size * 0.5, cy, r, o);
  }
  return c;
}
