// Sincronização automática com o banco (Meu Pluggy): ao abrir o app ou voltar para a aba, se o
// Pluggy recebeu dados do banco depois da última sincronização (temNovidade) ou se ela tiver mais
// de HORAS_ENTRE_SINCRONIZACOES, o app busca de novo sozinho.

export const HORAS_ENTRE_SINCRONIZACOES = 6;
/** A partir daqui a tela Mês avisa que os lançamentos estão desatualizados. */
export const HORAS_DESATUALIZADO = 24;

const HORA = 60 * 60 * 1000;

/** A sincronização mais antiga entre as conexões (null se alguma nunca foi sincronizada ou não há conexões). */
export function ultimaSincronizacao(datas: (string | null)[]): Date | null {
  if (!datas.length || datas.some((d) => !d)) return null;
  return new Date(Math.min(...datas.map((d) => new Date(d!).getTime())));
}

/** Precisa sincronizar? Sim se há conexão e alguma está sem sincronizar há mais de `horas`. */
export function precisaSincronizar(datas: (string | null)[], agora: Date, horas = HORAS_ENTRE_SINCRONIZACOES): boolean {
  if (!datas.length) return false;
  const ultima = ultimaSincronizacao(datas);
  return !ultima || agora.getTime() - ultima.getTime() >= horas * HORA;
}

/** O Pluggy atualizou algum banco depois da última vez que trouxemos os dados dele? */
export function temNovidade(conexoes: { sincronizado_em: string | null; atualizado_no_pluggy: string | null | undefined }[]): boolean {
  return conexoes.some(
    (c) =>
      !!c.atualizado_no_pluggy &&
      (!c.sincronizado_em || new Date(c.atualizado_no_pluggy).getTime() > new Date(c.sincronizado_em).getTime()),
  );
}

/** "agora há pouco", "há 40 min", "há 3 h", "há 2 dias". */
export function haQuanto(data: Date, agora: Date): string {
  const min = Math.max(0, Math.floor((agora.getTime() - data.getTime()) / 60000));
  if (min < 5) return "agora há pouco";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const dias = Math.floor(h / 24);
  return dias === 1 ? "há 1 dia" : `há ${dias} dias`;
}
