import { supabaseAdmin, authentifier, estReponse, sansPlanter } from '../../../lib/caisseServeur';
import { offresDepuisMatch } from '../../../lib/caisseLot';
import { libelleOffre, FERMETURE_MINUTES, OUVERTURE_AUTO_JOURS } from '../../../lib/caisse';

// Offres ouvertes aux paris (matchs pas encore commencés), pour l'écran de caisse.
export async function GET(request: Request) { return sansPlanter(() => traiterGet(request)); }

// Tout match de football à venir saisi dans « Admin > Matchs » avec ses cotes 1/X/2 et sans aucune offre
// devient pariable : on crée ses offres (1X2, double chance, plus/moins 2.5 si présents) à partir de ces cotes.
// Un match qui a déjà des offres (même désactivées) n'est jamais touché. Une erreur ici ne bloque pas la liste.
async function ouvrirMatchsAvecCotes(): Promise<number> {
  try {
    const { data: ms } = await supabaseAdmin.from('matchs')
      .select('id, equipe1, equipe2, cote_1, cote_x, cote_2, cote_plus2_5, cote_moins2_5')
      .eq('sport', 'football').gt('date_match', new Date().toISOString()).lt('date_match', new Date(Date.now() + OUVERTURE_AUTO_JOURS * 86400000).toISOString())
      .not('cote_1', 'is', null).not('cote_x', 'is', null).not('cote_2', 'is', null).limit(300);
    const matchs = (ms || []) as { id: string; equipe1: string; equipe2: string; cote_1: number; cote_x: number; cote_2: number; cote_plus2_5: number | null; cote_moins2_5: number | null }[];
    if (!matchs.length) return 0;
    const { data: ex } = await supabaseAdmin.from('paris_offres').select('match_id').in('match_id', matchs.map(m => m.id));
    const deja = new Set((ex || []).map((o: { match_id: string }) => o.match_id));
    const lignes = matchs.filter(m => !deja.has(m.id)).flatMap(m =>
      offresDepuisMatch(m).map(o => ({ match_id: m.id, marche: o.marche, choix: o.choix, libelle: libelleOffre(o.marche, o.choix, m.equipe1, m.equipe2), cote: o.cote, actif: true })));
    if (!lignes.length) return 0;
    const { error } = await supabaseAdmin.from('paris_offres').upsert(lignes as never, { onConflict: 'match_id,marche,choix', ignoreDuplicates: true });
    if (error) { console.error('[caisse] ouverture automatique impossible', error.message); return 0; }
    return lignes.length;
  } catch (e) { console.error('[caisse] ouverture automatique', e); return 0; }
}

async function traiterGet(request: Request): Promise<Response> {
  const acteur = await authentifier(request);
  if (estReponse(acteur)) return acteur;
  await ouvrirMatchsAvecCotes();
  // On part des matchs à venir (au plus 300), puis de leurs offres ouvertes : jamais de longue liste d'identifiants.
  const ouverture = new Date(Date.now() + FERMETURE_MINUTES * 60000).toISOString();
  const { data: matchs } = await supabaseAdmin.from('matchs').select('id, equipe1, equipe2, competition, date_match, sport')
    .gt('date_match', ouverture).order('date_match', { ascending: true }).limit(300);
  const ids = ((matchs || []) as { id: string }[]).map(m => m.id);
  const { data: offres } = ids.length
    ? await supabaseAdmin.from('paris_offres').select('id, match_id, marche, choix, libelle, cote, legs').in('match_id', ids).eq('actif', true).is('resultat', null)
    : { data: [] as { match_id: string }[] };
  const parMatch = new Map<string, unknown[]>();
  for (const o of (offres || []) as { match_id: string }[]) parMatch.set(o.match_id, [...(parMatch.get(o.match_id) || []), o]);
  const res = ((matchs || []) as { id: string }[]).filter(m => parMatch.has(m.id)).map(m => ({ ...m, offres: parMatch.get(m.id) }));
  if (res.length) return Response.json({ matchs: res });
  return Response.json({ matchs: [], aide: await expliquerVide() });
}

// Quand la caisse est vide : dit pourquoi, en clair (sans toucher à rien).
async function expliquerVide(): Promise<string> {
  try {
    const maintenant = new Date().toISOString();
    const { data: aVenir } = await supabaseAdmin.from('matchs').select('id, sport, cote_1, cote_x, cote_2').gt('date_match', maintenant).limit(500);
    const l = (aVenir || []) as { id: string; sport: string | null; cote_1: number | null; cote_x: number | null; cote_2: number | null }[];
    if (!l.length) return 'Aucun match à venir dans la base. Vérifiez la date et l\'heure des matchs (un match déjà commencé n\'apparaît plus).';
    const foot = l.filter(m => m.sport === 'football');
    if (!foot.length) return l.length + ' match(s) à venir, mais aucun en football (seul le football est ouvert en caisse).';
    const sansCotes = foot.filter(m => !m.cote_1 || !m.cote_x || !m.cote_2);
    if (sansCotes.length === foot.length) return foot.length + ' match(s) de football à venir, mais sans cotes 1 / X / 2 complètes. Saisissez-les dans Admin Matchs ou collez-les dans Admin Marchés.';
    return 'Les matchs à venir ont des offres désactivées ou sont déjà commencés, ou à plus de ' + OUVERTURE_AUTO_JOURS + ' jours. Vérifiez dans Admin Marchés.';
  } catch { return ''; }
}
