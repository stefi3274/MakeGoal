// Récupération des scores finaux depuis The Odds API (fonctions pures, sans accès réseau ni base).
// Le point d'accès /scores donne le score final seulement : ni mi-temps, ni corners.

export const CLES_SPORT_SCORES: Record<string, string> = {
  'Angleterre': 'soccer_epl',
  'Espagne': 'soccer_spain_la_liga',
  'Italie': 'soccer_italy_serie_a',
  'France': 'soccer_france_ligue_one',
  'Portugal': 'soccer_portugal_primeira_liga',
  'Ligue des Champions': 'soccer_uefa_champs_league'
};

const TRADUCTIONS: [RegExp, string][] = [
  [/\bathens\b/g, 'athenes'], [/\bbrugge\b/g, 'bruges'], [/\bbarcelona\b/g, 'barcelone'], [/\bpraha\b/g, 'prague'],
  [/\bmunchen\b/g, 'munich'], [/\bmunhen\b/g, 'munich'], [/\blisboa\b/g, 'lisbonne'], [/\bwarszawa\b/g, 'varsovie'],
  [/\bmoscow\b|\bmoskva\b/g, 'moscou'], [/\bmilano\b/g, 'milan'], [/\broma\b/g, 'rome'], [/\bnapoli\b/g, 'naples'],
  [/\bathletic bilbao\b/g, 'athletic']
];
const ALIAS: [string, string][] = [['psg', 'parissaintgermain'], ['om', 'marseille'], ['sportinglisbon', 'sportingcp'], ['internazionale', 'internazionalemilan']];

const norm = (nom: string) => {
  let n = nom.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  for (const [motif, r] of TRADUCTIONS) n = n.replace(motif, r);
  return n.replace(/\b(fc|cf|cd|ac|as|rc|club|real|deportivo|calcio|united|city)\b/g, '').replace(/[^a-z0-9]/g, '').trim();
};

export const memeEquipe = (local: string, api: string) => {
  const a = norm(local), b = norm(api);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a) || ALIAS.some(([x, y]) => (a === x && b === y) || (a === y && b === x));
};

export type EvenementScore = { completed?: boolean; home_team?: string; away_team?: string; scores?: { name: string; score: string }[] | null };
export type ScoreFinal = { home: string; away: string; ftH: number; ftA: number };

// Ne garde que les matchs terminés avec deux scores entiers plausibles.
export function scoresTermines(evs: unknown): ScoreFinal[] {
  if (!Array.isArray(evs)) return [];
  const out: ScoreFinal[] = [];
  for (const e of evs as EvenementScore[]) {
    if (!e || e.completed !== true || !e.home_team || !e.away_team || !Array.isArray(e.scores)) continue;
    const h = e.scores.find(s => s.name === e.home_team)?.score, a = e.scores.find(s => s.name === e.away_team)?.score;
    if (h === undefined || a === undefined || !/^\d{1,2}$/.test(String(h)) || !/^\d{1,2}$/.test(String(a))) continue;
    out.push({ home: e.home_team, away: e.away_team, ftH: Number(h), ftA: Number(a) });
  }
  return out;
}

// Associe un score de l'API à un match local (équipes dans le même sens que l'API). Ambiguïté => null.
export function trouverLocal<T extends { equipe1: string; equipe2: string }>(locaux: T[], s: ScoreFinal): T | null {
  const c = locaux.filter(m => memeEquipe(m.equipe1, s.home) && memeEquipe(m.equipe2, s.away));
  return c.length === 1 ? c[0] : null;
}
