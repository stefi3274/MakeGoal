// Post « Revue de presse » : une photo au centre et jusqu'à 4 citations de médias ou de personnalités,
// sur fond beige clair avec le vert menthe en couleur secondaire (noir et vert menthe), généré en PNG 1080 x 1440.
import { chargerImage } from './video';

export type CitationPresse = { source: string; texte: string };
export type RevuePresse = { match: string; sousTitre: string; photo: string; citations: CitationPresse[] };

export const MAX_CITATIONS = 4;
export const SOUS_TITRE_DEFAUT = 'Déclarations & polémiques';

const L = 1080, H = 1440;
const POLICE = '"Arial Black", Impact, "Helvetica Neue", Arial, sans-serif';
const POLICE_TEXTE = '"Arial", "Helvetica Neue", Helvetica, sans-serif';
const BEIGE = '#efe4cf', BEIGE_CLAIR = '#f9f3e5', CREME = '#fffaf0', NOIR = '#111111';
const MENTHE = '#2ee6a6', MENTHE_FONCE = '#0f9d6b';

export function citationsValides(rp: RevuePresse | null | undefined): CitationPresse[] {
  return ((rp && rp.citations) || []).filter(c => c && c.source && c.source.trim() && c.texte && c.texte.trim()).slice(0, MAX_CITATIONS);
}
export const revuePossible = (rp: RevuePresse | null | undefined) => citationsValides(rp).length > 0;

// Texte collé : une citation par ligne, « Source : "texte" » (guillemets facultatifs).
export function parserCitations(texte: string): CitationPresse[] {
  const out: CitationPresse[] = [];
  for (const brut of (texte || '').split(/\r?\n/)) {
    const ligne = brut.trim();
    const i = ligne.indexOf(':');
    if (i < 1) continue;
    const source = ligne.slice(0, i).trim().replace(/^[-•*\d.)\s]+/, '');
    const t = ligne.slice(i + 1).trim().replace(/^["«“”'’\s]+|["»“”'’\s]+$/g, '').trim();
    if (source && t) out.push({ source: source.slice(0, 60), texte: t.slice(0, 280) });
  }
  return out.slice(0, MAX_CITATIONS);
}

type Ctx = CanvasRenderingContext2D;

function parallelogramme(ctx: Ctx, x: number, y: number, w: number, h: number, pente: number) {
  ctx.beginPath(); ctx.moveTo(x + pente, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w - pente, y + h); ctx.lineTo(x, y + h); ctx.closePath();
}
function hexagone(ctx: Ctx, cx: number, cy: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i - Math.PI / 2; const px = cx + r * Math.cos(a), py = cy + r * Math.sin(a); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
  ctx.closePath();
}
function ajuster(ctx: Ctx, txt: string, taille: number, maxLarg: number, mini: number, poids = 900) {
  let t = taille; ctx.font = `${poids} ${t}px ${POLICE}`;
  while (ctx.measureText(txt).width > maxLarg && t > mini) { t -= 2; ctx.font = `${poids} ${t}px ${POLICE}`; }
  return t;
}
function lignes(ctx: Ctx, texte: string, largeur: number): string[] {
  // L'espace insécable reste collé au mot (« NOM : »).
  const mots = texte.split(/[ \t]+/).filter(Boolean);
  const out: string[] = []; let cur = '';
  for (const m of mots) {
    const essai = cur ? cur + ' ' + m : m;
    if (ctx.measureText(essai).width <= largeur || !cur) cur = essai; else { out.push(cur); cur = m; }
  }
  if (cur) out.push(cur);
  return out;
}

// Mesure une citation : renvoie les lignes de la source et du texte pour la plus grande taille qui tient dans hMax.
function mesurer(ctx: Ctx, c: CitationPresse, w: number, hMax: number) {
  const largeur = w - 64;
  for (let t = 32; t >= 15; t -= 1) {
    const tSrc = Math.round(t * 1.12), inter = Math.round(t * 1.28);
    ctx.font = `900 ${tSrc}px ${POLICE}`;
    const ls = lignes(ctx, c.source.toUpperCase() + '\u00A0:', largeur);
    ctx.font = `700 ${t}px ${POLICE_TEXTE}`;
    const lt = lignes(ctx, '“' + c.texte + '”', largeur);
    const h = 52 + tSrc + (ls.length - 1) * Math.round(tSrc * 1.2) + 14 + lt.length * inter + 18;
    if (h <= hMax || t === 15) return { t, tSrc, inter, ls, lt, h: Math.max(h, 150) };
  }
  return { t: 15, tSrc: 17, inter: 19, ls: [c.source], lt: [c.texte], h: 150 };
}

function boite(ctx: Ctx, x: number, y: number, w: number, c: CitationPresse, hMax: number) {
  const m = mesurer(ctx, c, w, hMax); const h = m.h; const b = 26;
  const chemin = () => { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h - b); ctx.lineTo(x + w - b, y + h); ctx.lineTo(x, y + h); ctx.closePath(); };
  ctx.save();
  ctx.translate(9, 9); chemin(); ctx.fillStyle = NOIR; ctx.fill(); ctx.translate(-9, -9);
  chemin(); ctx.fillStyle = CREME; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = NOIR; ctx.stroke();
  ctx.fillStyle = MENTHE; ctx.fillRect(x + 4, y + 4, 8, h - 8 - b / 2);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  let ty = y + 50 + m.tSrc;
  ctx.fillStyle = NOIR; ctx.font = `900 ${m.tSrc}px ${POLICE}`;
  m.ls.forEach(l => { ctx.fillText(l, x + 30, ty); ty += Math.round(m.tSrc * 1.2); });
  ty += 2;
  ctx.fillStyle = '#1f1f1f'; ctx.font = `700 ${m.t}px ${POLICE_TEXTE}`;
  m.lt.forEach(l => { ctx.fillText(l, x + 30, ty); ty += m.inter; });
  // Badge hexagonal noir avec guillemets, bord menthe.
  const hx = x + 40, hy = y - 4;
  hexagone(ctx, hx, hy, 40); ctx.fillStyle = NOIR; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = MENTHE; ctx.stroke();
  ctx.fillStyle = MENTHE; ctx.font = `900 64px ${POLICE}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText('“', hx, hy + 38);
  ctx.restore();
  return h;
}

function aDeLaTransparence(img: HTMLImageElement): boolean {
  const c = document.createElement('canvas'); c.width = 48; c.height = 48;
  const g = c.getContext('2d'); if (!g) return false;
  g.drawImage(img, 0, 0, 48, 48);
  const d = g.getImageData(0, 0, 48, 48).data; let n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 200) n++;
  return n > 48 * 48 * 0.12;
}

function graine(texte: string) {
  let h = 1779033703 ^ texte.length;
  for (let i = 0; i < texte.length; i++) { h = Math.imul(h ^ texte.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = (h ^ (h >>> 16)) >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function eclair(ctx: Ctx, rnd: () => number, x0: number, y0: number, x1: number, y1: number) {
  const n = 6; const pts: [number, number][] = [[x0, y0]];
  for (let i = 1; i < n; i++) { const t = i / n; pts.push([x0 + (x1 - x0) * t + (rnd() - 0.5) * 60, y0 + (y1 - y0) * t + (rnd() - 0.5) * 60]); }
  pts.push([x1, y1]);
  const trace = () => { ctx.beginPath(); pts.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)); };
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.shadowColor = MENTHE; ctx.shadowBlur = 18; ctx.strokeStyle = MENTHE; ctx.lineWidth = 5; trace(); ctx.stroke();
  ctx.restore();
}

function dessinerPhoto(ctx: Ctx, img: HTMLImageElement | null, bx: number, by: number, bw: number, bh: number) {
  if (!img) return;
  if (aDeLaTransparence(img)) {
    const r = Math.min(bw / img.naturalWidth, bh / img.naturalHeight);
    const w = img.naturalWidth * r, h = img.naturalHeight * r, x = bx + (bw - w) / 2, y = by + bh - h;
    ctx.save(); ctx.shadowColor = MENTHE; ctx.shadowBlur = 45; ctx.drawImage(img, x, y, w, h); ctx.shadowBlur = 0; ctx.drawImage(img, x, y, w, h); ctx.restore();
    return;
  }
  const c = document.createElement('canvas'); c.width = bw; c.height = bh;
  const g = c.getContext('2d'); if (!g) return;
  const r = Math.max(bw / img.naturalWidth, bh / img.naturalHeight);
  const w = img.naturalWidth * r, h = img.naturalHeight * r;
  g.drawImage(img, (bw - w) / 2, (bh - h) * 0.25, w, h);
  g.globalCompositeOperation = 'destination-in';
  const f = Math.round(bw * 0.12);
  const gx = g.createLinearGradient(0, 0, bw, 0); gx.addColorStop(0, 'rgba(0,0,0,0)'); gx.addColorStop(f / bw, 'rgba(0,0,0,1)'); gx.addColorStop(1 - f / bw, 'rgba(0,0,0,1)'); gx.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gx; g.fillRect(0, 0, bw, bh);
  const gy = g.createLinearGradient(0, 0, 0, bh); gy.addColorStop(0, 'rgba(0,0,0,0)'); gy.addColorStop(0.07, 'rgba(0,0,0,1)'); gy.addColorStop(0.9, 'rgba(0,0,0,1)'); gy.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gy; g.fillRect(0, 0, bw, bh);
  ctx.save(); ctx.shadowColor = 'rgba(46,230,166,0.6)'; ctx.shadowBlur = 36; ctx.drawImage(c, bx, by); ctx.shadowBlur = 0; ctx.drawImage(c, bx, by); ctx.restore();
}

export async function genererRevuePresse(rp: RevuePresse): Promise<Blob> {
  const cites = citationsValides(rp);
  if (!cites.length) throw new Error('Ajoutez au moins une citation (source et texte).');
  const img = rp.photo && /^https:\/\//i.test(rp.photo) ? await chargerImage(rp.photo) : null;
  const cv = document.createElement('canvas'); cv.width = L; cv.height = H;
  const ctx = cv.getContext('2d'); if (!ctx) throw new Error('Image impossible à créer sur cet appareil.');
  ctx.imageSmoothingQuality = 'high';
  const rnd = graine(rp.match + cites.map(c => c.source).join(','));

  // Fond beige clair, lumière centrale et fines diagonales.
  const fond = ctx.createRadialGradient(L / 2, 700, 80, L / 2, 760, 980);
  fond.addColorStop(0, BEIGE_CLAIR); fond.addColorStop(1, BEIGE);
  ctx.fillStyle = fond; ctx.fillRect(0, 0, L, H);
  ctx.save(); ctx.globalAlpha = 0.05; ctx.strokeStyle = NOIR; ctx.lineWidth = 2;
  for (let x = -H; x < L; x += 46) { ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x + H, 0); ctx.stroke(); }
  ctx.restore();

  // Photo au centre.
  const photoX = 250, photoY = 270, photoL = 580, photoH = 1040;
  for (let i = 0; i < 6; i++) {
    const cote = i % 2 ? 1 : -1; const ya = 340 + rnd() * 760;
    eclair(ctx, rnd, L / 2 + cote * (200 + rnd() * 40), ya, L / 2 + cote * (330 + rnd() * 80), ya + (rnd() - 0.5) * 220);
  }
  dessinerPhoto(ctx, img, photoX, photoY, photoL, photoH);
  for (let i = 0; i < 90; i++) {
    const a = rnd() * Math.PI * 2, r = 220 + rnd() * 300;
    const x = L / 2 + Math.cos(a) * r * 0.95, y = 800 + Math.sin(a) * r * 1.35;
    if (y < 260 || y > 1320) continue;
    ctx.fillStyle = rnd() > 0.4 ? MENTHE : NOIR; ctx.globalAlpha = 0.25 + rnd() * 0.55;
    const t = 2 + rnd() * 4; ctx.fillRect(x, y, t, t * (rnd() > 0.6 ? 3 : 1));
  }
  ctx.globalAlpha = 1;

  // Bandeau titre (noir, liseré menthe), pastille du match (menthe), sous-titre (crème bordé de noir).
  ctx.save();
  parallelogramme(ctx, 56, 54, 968, 120, 40); ctx.fillStyle = NOIR; ctx.fill();
  parallelogramme(ctx, 56, 54, 20, 120, 40); ctx.fillStyle = MENTHE; ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ajuster(ctx, 'REVUE DE PRESSE', 82, 820, 40, 900); ctx.fillText('REVUE DE PRESSE', 112, 116);
  // Deuxième ligne : sous-titre à gauche, pastille du match (menthe) à droite.
  const sous = (rp.sousTitre || SOUS_TITRE_DEFAUT).trim().toUpperCase();
  const match = (rp.match || '').trim().toUpperCase();
  const largSous = match ? 590 : 700;
  if (sous) {
    parallelogramme(ctx, 56, 192, largSous, 72, 26); ctx.fillStyle = CREME; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = NOIR; ctx.stroke();
    ctx.fillStyle = NOIR; ctx.textAlign = 'left'; ajuster(ctx, sous, 38, largSous - 100, 18, 900); ctx.fillText(sous, 100, 229);
  }
  if (match) {
    const px = 56 + largSous + 26, w = L - 56 - px;
    ctx.beginPath(); ctx.roundRect(px, 195, w, 66, 33); ctx.fillStyle = MENTHE; ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = NOIR; ctx.stroke();
    ctx.fillStyle = NOIR; ctx.textAlign = 'center'; ajuster(ctx, match, 28, w - 36, 14, 900); ctx.fillText(match, px + w / 2, 229);
  }
  ctx.restore();

  // Citations : en quinconce autour de la photo.
  const W = 340;
  const g = 52, d = L - 52 - W;
  const emplacements: Record<number, { x: number; y: number; w: number; hMax: number }[]> = {
    1: [{ x: (L - 700) / 2, y: 1010, w: 700, hMax: 260 }],
    2: [{ x: g, y: 350, w: W, hMax: 380 }, { x: d, y: 860, w: W, hMax: 380 }],
    3: [{ x: g, y: 350, w: W, hMax: 330 }, { x: d, y: 640, w: W, hMax: 340 }, { x: g, y: 920, w: W, hMax: 320 }],
    4: [{ x: g, y: 345, w: W, hMax: 290 }, { x: d, y: 530, w: W, hMax: 290 }, { x: g, y: 760, w: W, hMax: 290 }, { x: d, y: 960, w: W, hMax: 290 }]
  };
  (emplacements[cites.length] || emplacements[4]).forEach((e, i) => boite(ctx, e.x, e.y, e.w, cites[i], e.hMax));

  // Pied de page.
  ctx.fillStyle = NOIR; ctx.fillRect(0, H - 80, L, 80);
  ctx.fillStyle = MENTHE; ctx.fillRect(0, H - 84, L, 6);
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = '#ffffff'; ctx.font = `900 38px ${POLICE}`; ctx.fillText('MAKE', 50, H - 38);
  const wMake = ctx.measureText('MAKE').width; ctx.fillStyle = MENTHE; ctx.fillText('GOAL', 50 + wMake, H - 38);
  ctx.textAlign = 'right'; ctx.fillStyle = '#ffffff'; ctx.font = `700 28px ${POLICE}`; ctx.fillText('makegoal.vercel.app', L - 50, H - 38);

  return await new Promise<Blob>((ok, ko) => cv.toBlob(b => b ? ok(b) : ko(new Error('Image impossible à enregistrer.')), 'image/png'));
}
