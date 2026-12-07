// Rapprochement du texte d'un papier de pari (lu sur photo ou tapé) avec les offres ouvertes en caisse.
// Aucune cote n'est jamais lue sur le papier : seules les cotes des offres de la base sont utilisées.
// Fonction pure, sans accès réseau : testable seule.

export type OffreS = { id: string; match_id: string; marche: string; choix: string; libelle: string; cote: number };
export type MatchS = { id: string; equipe1: string; equipe2: string; offres: OffreS[] };

export type LigneScan = {
  texte: string;
  statut: 'ok' | 'ambigu' | 'introuvable' | 'pari_inconnu' | 'doublon';
  offre?: OffreS;
  match?: MatchS;
  raison?: string;
};
export type ResultatScan = { lignes: LigneScan[]; mise: number | null };

const MOTS_VIDES = new Set(['fc', 'ac', 'cf', 'sc', 'as', 'cd', 'ud', 'sv', 'de', 'du', 'des', 'la', 'le', 'les', 'el', 'al', 'the', 'of', 'and', 'et', 'club']);

export function normaliser(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[’'`´]/g, ' ').replace(/œ/g, 'oe').replace(/&/g, ' et ');
}

function jetons(s: string): string[] {
  // Les séparateurs (« - », « : », « / ») deviennent des jetons « | » pour distinguer deux mentions successives d'une même équipe.
  const sep = normaliser(s).replace(/\s[-–—]\s|[:/;|]/g, ' | ');
  return sep.replace(/[^a-z0-9.,+|]+/g, ' ').trim().split(/\s+/).filter(Boolean).map(t => t === '|' ? t : t.replace(/^[.,]+|[.,]+$/g, '')).filter(Boolean);
}

function lev(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
const ratio = (a: string, b: string) => 1 - lev(a, b) / Math.max(a.length, b.length, 1);

function motsEquipe(nom: string): string[] {
  const t = jetons(nom).filter(x => /[a-z]/.test(x));
  const sansVides = t.filter(x => !MOTS_VIDES.has(x));
  return sansVides.length ? sansVides : t;
}

// Un jeton de la ligne correspond-il à un mot de l'équipe ? (fautes de frappe, début de mot, sigle)
function jetonCorrespond(jl: string, mot: string): boolean {
  if (jl.length < 2 || !/[a-z]/.test(jl)) return false;
  if (jl === mot) return true;
  if (jl.length >= 3 && mot.length > jl.length && mot.startsWith(jl)) return true; // « man » pour manchester
  if (jl.length >= 4 && mot.length >= 4 && jl.startsWith(mot)) return true;
  if (jl.length >= 4 && mot.length >= 4 && jl.slice(0, 4) === mot.slice(0, 4)) return true; // « barca » / « barcelone »
  if (jl.length >= 4 && mot.length >= 4 && ratio(jl, mot) >= 0.75) return true;
  return false;
}

function sigles(nom: string): string[] {
  const t = jetons(nom).filter(x => /[a-z]/.test(x));
  const sansPetits = t.filter(x => !['de', 'du', 'des', 'la', 'le', 'les', 'of', 'el', 'al'].includes(x));
  const out = new Set<string>();
  if (sansPetits.length >= 2) out.add(sansPetits.map(x => x[0]).join(''));
  const sansClub = sansPetits.filter(x => !['fc', 'ac', 'cf', 'sc', 'as'].includes(x));
  if (sansClub.length >= 2) out.add(sansClub.map(x => x[0]).join(''));
  return Array.from(out).filter(x => x.length >= 2);
}

// Indices des jetons de la ligne qui évoquent l'équipe, et score (0 à 1).
function trouverEquipe(ligne: string[], nom: string): { score: number; idx: number[] } {
  const mots = motsEquipe(nom);
  if (!mots.length) return { score: 0, idx: [] };
  const idx: number[] = []; let trouves = 0;
  for (const mot of mots) {
    let ok = false;
    ligne.forEach((jl, i) => { if (jetonCorrespond(jl, mot)) { ok = true; idx.push(i); } });
    if (ok) trouves++;
  }
  let score = trouves / mots.length;
  if (!idx.length) {
    for (const s of sigles(nom)) {
      ligne.forEach((jl, i) => { if (jl === s) { idx.push(i); score = Math.max(score, 0.9); } });
    }
  }
  return { score, idx: Array.from(new Set(idx)) };
}

type Pari = { marche: 'ou' | 'dc' | '1x2'; choix: string } | { erreur: string };

const RE_PLUS = /(?:^|\s)(?:plus\s*(?:de|d)?|over|ov|o|\+)\s*(\d{1,2})[.,]\s*5(?!\d)/;
const RE_MOINS = /(?:^|\s)(?:moins\s*(?:de|d)?|under|un|u|-)\s*(\d{1,2})[.,]\s*5(?!\d)/;

function lirePari(texteNorm: string, jl: string[], eq1: number[], eq2: number[], aDeuxEquipes: boolean): Pari | null {
  const utilises = new Set([...eq1, ...eq2]);
  const t = texteNorm;
  const p = RE_PLUS.exec(t); if (p) return { marche: 'ou', choix: 'over_' + p[1] + '.5' };
  const m = RE_MOINS.exec(t); if (m) return { marche: 'ou', choix: 'under_' + m[1] + '.5' };
  const libres = jl.map((x, i) => ({ x, i })).filter(o => !utilises.has(o.i));
  const mots = libres.map(o => o.x);
  const a = (...v: string[]) => v.some(x => mots.includes(x));
  if (a('1x', '1n', 'x1', 'n1')) return { marche: 'dc', choix: '1X' };
  if (a('x2', '2x', 'n2', '2n')) return { marche: 'dc', choix: 'X2' };
  if (a('12', '21')) return { marche: 'dc', choix: '12' };
  // Victoire ou nul d'une équipe : « PSG ou nul », « PSG ou X »
  const nulPresent = a('nul', 'x', 'n', 'draw');
  if (a('ou') && nulPresent && !aDeuxEquipes) return { marche: 'dc', choix: eq1.length ? '1X' : 'X2' };
  if (nulPresent && !a('ou')) return { marche: '1x2', choix: 'X' };
  // Équipe nommée une seconde fois : « PSG - OM : PSG » donne la victoire de PSG.
  if (aDeuxEquipes) {
    const compter = (idx: number[]) => { const tri = [...idx].sort((x, y) => x - y); let n = 0; tri.forEach((v, k) => { if (k === 0 || v - tri[k - 1] > 1) n++; }); return n; };
    const n1 = compter(eq1), n2 = compter(eq2);
    if (n1 >= 2 && n2 < 2) return { marche: '1x2', choix: '1' };
    if (n2 >= 2 && n1 < 2) return { marche: '1x2', choix: '2' };
    if (a('1')) return { marche: '1x2', choix: '1' };
    if (a('2')) return { marche: '1x2', choix: '2' };
    return { erreur: 'Pronostic non lisible (1, X ou 2 ?)' };
  }
  // Une seule équipe : « PSG gagne », « victoire PSG », ou seulement le nom.
  return { marche: '1x2', choix: eq1.length ? '1' : '2' };
}

// Lit une mise éventuelle (« mise 500 », « 500 G »).
export function lireMise(texte: string): number | null {
  const t = normaliser(texte);
  const m = /(?:mise|montant|total)\D{0,6}(\d{2,5})/.exec(t) || /(\d{2,5})\s*(?:g|gdes|gourdes?|htg)\b/.exec(t);
  return m ? parseInt(m[1], 10) : null;
}

export function analyserPapier(texte: string, matchs: MatchS[]): ResultatScan {
  const lignes: LigneScan[] = [];
  const dejaPris = new Map<string, number>();
  let mise: number | null = null;
  const brutes = texte.split(/\r?\n/).map(l => l.trim()).filter(l => l.length >= 2).slice(0, 60);
  for (const brut of brutes) {
    const m = lireMise(brut);
    if (m !== null && !/\bvs?\b|-/.test(normaliser(brut).replace(/\d+\s*-\s*\d+/g, '')) ) { mise = m; continue; }
    const sansNumero = brut.replace(/^\s*\d{1,2}\s*[.)]\s+/, '').replace(/^\s*[-•*]\s+/, '');
    const jl = jetons(sansNumero);
    const candidats = matchs.map(mt => ({ mt, a: trouverEquipe(jl, mt.equipe1), b: trouverEquipe(jl, mt.equipe2) }))
      .map(c => ({ ...c, total: c.a.score + c.b.score, deux: c.a.score >= 0.5 && c.b.score >= 0.5 }));
    const avecDeux = candidats.filter(c => c.deux).sort((x, y) => y.total - x.total);
    let choisi = avecDeux[0];
    if (avecDeux.length > 1 && Math.abs(avecDeux[0].total - avecDeux[1].total) < 0.01) {
      lignes.push({ texte: brut, statut: 'ambigu', raison: 'Plusieurs matchs possibles : ' + avecDeux.slice(0, 2).map(c => c.mt.equipe1 + ' - ' + c.mt.equipe2).join(' ou ') });
      continue;
    }
    let seule = false;
    if (!choisi) {
      const un = candidats.filter(c => c.a.score >= 0.5 !== (c.b.score >= 0.5) && Math.max(c.a.score, c.b.score) >= 0.5).sort((x, y) => y.total - x.total);
      if (un.length === 1 || (un.length > 1 && un[0].total - un[1].total > 0.2)) { choisi = un[0]; seule = true; }
      else if (un.length > 1) { lignes.push({ texte: brut, statut: 'ambigu', raison: 'Plusieurs matchs possibles : ' + un.slice(0, 2).map(c => c.mt.equipe1 + ' - ' + c.mt.equipe2).join(' ou ') }); continue; }
    }
    if (!choisi) { lignes.push({ texte: brut, statut: 'introuvable', raison: 'Aucun match ouvert ne correspond.' }); continue; }
    const pari = lirePari(' ' + normaliser(sansNumero).replace(/\s+/g, ' ').trim(), jl, choisi.a.idx, choisi.b.idx, !seule);
    if (!pari || 'erreur' in pari) { lignes.push({ texte: brut, statut: 'pari_inconnu', match: choisi.mt, raison: pari && 'erreur' in pari ? pari.erreur : 'Pronostic non lisible.' }); continue; }
    const offre = choisi.mt.offres.find(o => o.marche === pari.marche && o.choix.toLowerCase() === pari.choix.toLowerCase());
    if (!offre) { lignes.push({ texte: brut, statut: 'pari_inconnu', match: choisi.mt, raison: 'Ce pari n\'existe pas en caisse pour ce match.' }); continue; }
    if (dejaPris.has(choisi.mt.id)) { lignes.push({ texte: brut, statut: 'doublon', match: choisi.mt, offre, raison: 'Ce match est déjà dans une autre ligne (un seul pari par match).' }); continue; }
    dejaPris.set(choisi.mt.id, lignes.length);
    lignes.push({ texte: brut, statut: 'ok', match: choisi.mt, offre });
  }
  return { lignes, mise };
}
