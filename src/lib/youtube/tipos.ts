export type VideoYoutube = {
  id: string;
  titulo: string;
  canalId: string;
  canalNome: string;
  publicadoEm: string | null;
  duracaoSegundos: number | null;
  incorporavel: boolean;
  publico: boolean;
  aoVivo: boolean;
};

export interface ProvedorYoutube {
  nome: string;
  /** IDs de vídeos para a consulta (search.list: 100 unidades da cota diária). */
  buscar(consulta: string): Promise<string[]>;
  /** Detalhes atuais dos vídeos (videos.list: 1 unidade por chamada, até 50 IDs). */
  detalhes(ids: string[]): Promise<VideoYoutube[]>;
}

export class YoutubeIndisponivel extends Error {
  constructor(mensagem: string, readonly temporario: boolean) {
    super(mensagem);
    this.name = "YoutubeIndisponivel";
  }
}
