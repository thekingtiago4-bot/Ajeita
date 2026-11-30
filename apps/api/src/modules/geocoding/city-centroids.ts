/**
 * Approximate centroids (lat, lng) of state capitals and large pilot-region cities.
 * Used only as a fallback when the client has no GPS fix (DEC-025). Key: "<city>|<UF>" normalized.
 */
export const CITY_CENTROIDS: Record<string, [number, number]> = {
  'rio branco|AC': [-9.9747, -67.8243],
  'maceio|AL': [-9.6658, -35.735],
  'macapa|AP': [0.0349, -51.0694],
  'manaus|AM': [-3.119, -60.0217],
  'salvador|BA': [-12.9777, -38.5016],
  'fortaleza|CE': [-3.7319, -38.5267],
  'brasilia|DF': [-15.7939, -47.8828],
  'vitoria|ES': [-20.3155, -40.3128],
  'goiania|GO': [-16.6869, -49.2648],
  'sao luis|MA': [-2.5307, -44.3068],
  'cuiaba|MT': [-15.601, -56.0974],
  'campo grande|MS': [-20.4697, -54.6201],
  'belo horizonte|MG': [-19.9167, -43.9345],
  'belem|PA': [-1.4558, -48.4902],
  'joao pessoa|PB': [-7.1195, -34.845],
  'curitiba|PR': [-25.4284, -49.2733],
  'recife|PE': [-8.0476, -34.877],
  'teresina|PI': [-5.0919, -42.8034],
  'rio de janeiro|RJ': [-22.9068, -43.1729],
  'natal|RN': [-5.7945, -35.211],
  'porto alegre|RS': [-30.0346, -51.2177],
  'porto velho|RO': [-8.7612, -63.9004],
  'boa vista|RR': [2.8235, -60.6758],
  'florianopolis|SC': [-27.5954, -48.548],
  'sao paulo|SP': [-23.5505, -46.6333],
  'aracaju|SE': [-10.9472, -37.0731],
  'palmas|TO': [-10.249, -48.3243],
  // Pilot region (Greater São Paulo + Campinas)
  'guarulhos|SP': [-23.4538, -46.5333],
  'santo andre|SP': [-23.6639, -46.5383],
  'sao bernardo do campo|SP': [-23.6914, -46.5646],
  'osasco|SP': [-23.5325, -46.7917],
  'barueri|SP': [-23.5057, -46.879],
  'campinas|SP': [-22.9099, -47.0626],
};

export function normalizeCity(city: string, state: string): string {
  const c = city
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  return `${c}|${state.toUpperCase()}`;
}
