import { CardId } from '../sim/balance';
import { Palette, Stroke, TEAM, TEAM_DARK } from './tokens';

export { TEAM, TEAM_DARK };
export const OUT = Stroke.outline;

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

/** Subtle foil / emboss highlight on crowns, shields, frames */
function foil(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const g = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
  g.addColorStop(0, 'rgba(255,255,255,0.35)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.05)');
  g.addColorStop(1, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

export function drawSprite(ctx: CanvasRenderingContext2D, card: CardId, px: number, py: number, rad: number, o: SpriteOpts) {
  ctx.save();
  if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
  const flying = card === 'wyrm';
  if (!o.noShadow) {
    ctx.fillStyle = Palette.shadow;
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
  ctx.lineWidth = Stroke.base;
  ctx.strokeStyle = OUT;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const f = o.face >= 0 ? 1 : -1;
  const team = TEAM[o.team];
  const teamD = TEAM_DARK[o.team];
  switch (card) {
    case 'knight': {
      /* Shield — crisp silhouette, restrained foil */
      ctx.beginPath();
      ctx.moveTo(-0.85, -0.15);
      ctx.lineTo(-0.85, 0.55);
      ctx.quadraticCurveTo(-0.85, 1.05, 0, 1.25);
      ctx.quadraticCurveTo(0.85, 1.05, 0.85, 0.55);
      ctx.lineTo(0.85, -0.15);
      ctx.closePath();
      ctx.fillStyle = '#8FA0B4';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = teamD;
      ctx.beginPath();
      ctx.moveTo(-0.55, 0.05);
      ctx.lineTo(-0.55, 0.5);
      ctx.quadraticCurveTo(-0.55, 0.85, 0, 1.0);
      ctx.quadraticCurveTo(0.55, 0.85, 0.55, 0.5);
      ctx.lineTo(0.55, 0.05);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = team;
      ctx.fillRect(-0.12, 0.05, 0.24, 0.85);
      foil(ctx, 0, 0.35, 0.55);
      /* Sword */
      ctx.save();
      ctx.scale(f, 1);
      ctx.rotate(lunge * 0.9);
      ctx.beginPath();
      ctx.moveTo(0.55, 0.15);
      ctx.lineTo(1.45, -0.75);
      ctx.strokeStyle = OUT;
      ctx.lineWidth = Stroke.thick + 0.12;
      ctx.stroke();
      ctx.strokeStyle = Palette.paper;
      ctx.lineWidth = Stroke.medium;
      ctx.stroke();
      ctx.restore();
      ctx.lineWidth = Stroke.base;
      ctx.strokeStyle = OUT;
      /* Head + plume */
      circle(ctx, 0, -0.35, 0.52, '#A8B4C4');
      circle(ctx, 0, -0.42, 0.38, Palette.skin);
      ctx.fillStyle = team;
      ctx.beginPath();
      ctx.moveTo(-0.08, -0.85);
      ctx.quadraticCurveTo(f * 0.55, -1.35, f * 1.0, -0.55);
      ctx.quadraticCurveTo(f * 0.35, -0.72, -0.08, -0.55);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'colossus': {
      circle(ctx, -1.0, 0.35 - lunge * 0.4, 0.38, '#A89078');
      circle(ctx, 1.0, 0.35 - lunge * 0.4, 0.38, '#A89078');
      ctx.beginPath();
      ctx.roundRect(-0.95, -0.55, 1.9, 1.6, 0.28);
      ctx.fillStyle = '#C4A890';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = teamD;
      ctx.fillRect(-0.95, 0.32, 1.9, 0.3);
      ctx.fillStyle = team;
      ctx.fillRect(-0.14, 0.32, 0.28, 0.3);
      circle(ctx, 0, -0.7, 0.52, '#D2B89C');
      ctx.fillStyle = OUT;
      ctx.fillRect(-0.36, -0.82, 0.72, 0.12);
      ctx.beginPath();
      ctx.arc(-0.2, -0.7, 0.07, 0, 7);
      ctx.arc(0.2, -0.7, 0.07, 0, 7);
      ctx.fillStyle = Palette.white;
      ctx.fill();
      break;
    }
    case 'bowmen': {
      ctx.save();
      ctx.scale(f, 1);
      ctx.beginPath();
      ctx.arc(0.75, 0.05, 0.85, -1.1, 1.1);
      ctx.strokeStyle = Palette.wood;
      ctx.lineWidth = Stroke.medium;
      ctx.stroke();
      ctx.strokeStyle = Palette.paper;
      ctx.lineWidth = Stroke.hair + lunge * 0.04;
      ctx.beginPath();
      ctx.moveTo(1.15, -0.72);
      ctx.lineTo(0.75 - lunge * 0.5, 0.05);
      ctx.lineTo(1.15, 0.8);
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = OUT;
      ctx.lineWidth = Stroke.base;
      circle(ctx, 0, 0.35, 0.72, '#3F8A4E');
      circle(ctx, 0, -0.2, 0.58, Palette.skin);
      ctx.fillStyle = '#2F6E3C';
      ctx.beginPath();
      ctx.arc(0, -0.3, 0.68, Math.PI, 0);
      ctx.lineTo(0.55, -0.05);
      ctx.lineTo(-0.55, -0.05);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = team;
      ctx.fillRect(-0.55, -0.08, 1.1, 0.12);
      ctx.fillStyle = OUT;
      ctx.beginPath();
      ctx.arc(-0.2 * f, -0.12, 0.06, 0, 7);
      ctx.arc(0.2 * f, -0.12, 0.06, 0, 7);
      ctx.fill();
      break;
    }
    case 'bones': {
      circle(ctx, 0, 0.35, 0.52, Palette.bone);
      circle(ctx, 0, -0.1, 0.82, '#F2EEE4');
      ctx.fillStyle = OUT;
      ctx.beginPath();
      ctx.ellipse(-0.28, -0.12, 0.18, 0.24, 0, 0, 7);
      ctx.ellipse(0.28, -0.12, 0.18, 0.24, 0, 0, 7);
      ctx.fill();
      ctx.fillRect(-0.08, 0.28, 0.16, 0.28);
      ctx.fillStyle = team;
      ctx.fillRect(-0.55, 0.52, 1.1, 0.16);
      ctx.save();
      ctx.scale(f, 1);
      ctx.rotate(lunge);
      ctx.strokeStyle = '#D0C8B6';
      ctx.lineWidth = Stroke.medium;
      ctx.beginPath();
      ctx.moveTo(0.65, 0.35);
      ctx.lineTo(1.35, -0.25);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'wyrm': {
      const flap = Math.sin(o.t * 14) * 0.5;
      ctx.fillStyle = '#5A7A6A';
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
      ctx.fillStyle = '#3A9A82';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#A8E0D0';
      ctx.beginPath();
      ctx.ellipse(0, 0.3, 0.38, 0.5, 0, 0, 7);
      ctx.fill();
      circle(ctx, 0, -0.75, 0.5, '#3A9A82');
      ctx.fillStyle = Palette.white;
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
      if (lunge > 0.3) circle(ctx, 0, -0.45, 0.2 + lunge * 0.2, Palette.spell, false);
      break;
    }
    case 'bomber': {
      circle(ctx, 0, 0.3, 0.7, '#5A6888');
      circle(ctx, 0, -0.2, 0.58, Palette.skin);
      ctx.fillStyle = team;
      ctx.beginPath();
      ctx.arc(0, -0.28, 0.64, Math.PI, 0);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = OUT;
      ctx.beginPath();
      ctx.arc(-0.2, -0.12, 0.07, 0, 7);
      ctx.arc(0.2, -0.12, 0.07, 0, 7);
      ctx.fill();
      const bx = f * (0.85 - lunge * 0.5);
      const by = 0.2 - lunge * 0.7;
      circle(ctx, bx, by, 0.36, Palette.ink);
      ctx.strokeStyle = Palette.spell;
      ctx.lineWidth = Stroke.thin;
      ctx.beginPath();
      ctx.moveTo(bx, by - 0.36);
      ctx.lineTo(bx + 0.15, by - 0.6);
      ctx.stroke();
      circle(ctx, bx + 0.15, by - 0.62, 0.09 + Math.sin(o.t * 20) * 0.03, Palette.crownLite, false);
      break;
    }
    case 'cannon': {
      circle(ctx, -0.85, 0.65, 0.42, '#5A4630');
      circle(ctx, 0.85, 0.65, 0.42, '#5A4630');
      ctx.beginPath();
      ctx.roundRect(-1.1, 0.0, 2.2, 0.85, 0.28);
      ctx.fillStyle = '#7A5A3A';
      ctx.fill();
      ctx.stroke();
      ctx.save();
      ctx.translate(0, -0.1);
      ctx.rotate(o.aim ?? -Math.PI / 2);
      ctx.beginPath();
      ctx.roundRect(-0.15 + lunge * -0.25, -0.38, 1.7, 0.76, 0.28);
      ctx.fillStyle = Palette.metal;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = Palette.metalHi;
      ctx.fillRect(1.25 - lunge * 0.25, -0.43, 0.3, 0.86);
      ctx.restore();
      circle(ctx, 0, -0.1, 0.5, '#4A5568');
      circle(ctx, 0, -0.1, 0.22, team);
      foil(ctx, 0, -0.1, 0.22);
      break;
    }
    case 'rats': {
      ctx.save();
      ctx.scale(f, 1);
      ctx.strokeStyle = '#C88898';
      ctx.lineWidth = Stroke.medium;
      ctx.beginPath();
      ctx.moveTo(-0.8, 0.3);
      ctx.quadraticCurveTo(-1.5, 0.8 + Math.sin(o.t * 10) * 0.3, -1.6, 0.1);
      ctx.stroke();
      ctx.strokeStyle = OUT;
      ctx.lineWidth = Stroke.base;
      ctx.beginPath();
      ctx.ellipse(0, 0.2, 1.0, 0.72, 0, 0, 7);
      ctx.fillStyle = '#9A9AA8';
      ctx.fill();
      ctx.stroke();
      circle(ctx, 0.75, -0.15, 0.5, '#AEAEBB');
      circle(ctx, 0.35, -0.55, 0.28, '#E0A0B0');
      circle(ctx, 0.95, -0.5, 0.26, '#E0A0B0');
      circle(ctx, 1.1, -0.1, 0.1, team, false);
      ctx.fillStyle = OUT;
      ctx.beginPath();
      ctx.arc(0.75, -0.25, 0.07, 0, 7);
      ctx.fill();
      ctx.fillStyle = team;
      ctx.fillRect(-0.3, 0.15, 0.7, 0.16);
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
      circle(ctx, 0, 0.2, 0.85, '#D07838');
      circle(ctx, 0, -0.25, 0.58, Palette.skin);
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
      ctx.lineWidth = Stroke.thick + 0.12;
      ctx.beginPath();
      ctx.moveTo(0.65, 0.3);
      ctx.lineTo(1.4, -0.4);
      ctx.stroke();
      ctx.strokeStyle = Palette.crown;
      ctx.lineWidth = Stroke.medium;
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'fireball': {
      const g = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 1.2);
      g.addColorStop(0, Palette.spellCore);
      g.addColorStop(0.4, Palette.spell);
      g.addColorStop(1, Palette.spellHot);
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
    ctx.fillStyle = Palette.white;
    ctx.beginPath();
    ctx.arc(0, 0, card === 'colossus' ? 1.25 : 1.0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawCrown(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, fill: string, stroke = OUT) {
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
  ctx.lineWidth = Stroke.medium;
  ctx.strokeStyle = stroke;
  ctx.lineJoin = 'round';
  ctx.stroke();
  /* restrained foil */
  const g = ctx.createLinearGradient(-1, -0.9, 1, 0.7);
  g.addColorStop(0, 'rgba(255,255,255,0.4)');
  g.addColorStop(0.5, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.15)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
}

export function cardIcon(card: CardId, size: number, team: 0 | 1 = 0): HTMLCanvasElement {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const c = document.createElement('canvas');
  c.width = c.height = Math.round(size * dpr);
  c.style.width = c.style.height = size + 'px';
  const ctx = c.getContext('2d')!;
  ctx.scale(dpr, dpr);
  /* Scale differentiation — tanks larger, swarms denser */
  const unit: Record<CardId, number> = {
    knight: 0.3,
    colossus: 0.28,
    bowmen: 0.3,
    bones: 0.28,
    wyrm: 0.22,
    bomber: 0.3,
    fireball: 0.3,
    cannon: 0.27,
    rats: 0.26,
    raider: 0.28,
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
