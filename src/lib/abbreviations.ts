export type Dicionario = Record<string, string>;

export const ABREVIACOES_PADRAO: Dicionario = {
  vc: 'você',
  vcs: 'vocês',
  tmb: 'também',
  tb: 'também',
  tbm: 'também',
  ts: 'tudo',
  td: 'tudo',
  pq: 'porque',
  q: 'que',
  cmg: 'comigo',
  ctg: 'contigo',
  msg: 'mensagem',
  msgs: 'mensagens',
  obg: 'obrigado',
  obgd: 'obrigado',
  pfv: 'por favor',
  pf: 'por favor',
  blz: 'beleza',
  hj: 'hoje',
  kd: 'cadê',
  qnd: 'quando',
  qdo: 'quando',
  msm: 'mesmo',
  mto: 'muito',
  mt: 'muito',
  nd: 'nada',
  ngm: 'ninguém',
  algm: 'alguém',
  vdd: 'verdade',
  sdds: 'saudades',
  dps: 'depois',
  sla: 'sei lá',
  ctz: 'certeza',
  vlw: 'valeu',
  flw: 'falou',
  tmj: 'tamo junto',
  glr: 'galera',
  mds: 'meu Deus',
  fds: 'fim de semana',
  hrs: 'horas',
  hr: 'hora',
  obs: 'observação',
  att: 'atenciosamente',
  abs: 'abraços',
  bjs: 'beijos',
};

function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function criarRegexDicionario(dicionario: Dicionario): RegExp | null {
  const chaves = Object.keys(dicionario)
    .filter((k) => k.trim().length > 0)
    .sort((a, b) => b.length - a.length);

  if (chaves.length === 0) {
    return null;
  }

  const grupo = chaves.map(escaparRegex).join('|');
  return new RegExp(`(^|[^\\p{L}\\p{N}_])(${grupo})(?=$|[^\\p{L}\\p{N}_])`, 'giu');
}

export function expandirAbreviacoes(
  texto: string,
  dicionario: Dicionario,
  regex: RegExp | null
): string {
  if (!texto || !regex) return texto;
  return texto.replace(regex, (match, prefixo: string, termo: string) => {
    const substituicao = dicionario[termo.toLowerCase()];
    return substituicao !== undefined ? `${prefixo}${substituicao}` : match;
  });
}
