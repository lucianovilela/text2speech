'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  criarRegexDicionario,
  expandirAbreviacoes,
  type Dicionario,
} from '@/lib/abbreviations';
import {
  LIMITE_MENSAGENS,
  abrirBanco,
  carregarConfig,
  carregarDicionario,
  carregarMensagens,
  limparHistorico as limparHistoricoDb,
  removerAbreviacao as removerAbreviacaoDb,
  removerMensagem as removerMensagemDb,
  restaurarDicionarioPadrao as restaurarDicionarioPadraoDb,
  salvarAbreviacao as salvarAbreviacaoDb,
  salvarConfig,
  salvarMensagem as salvarMensagemDb,
  type Mensagem,
} from '@/lib/storage';

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

function registrarEvento(nome: string, parametros: Record<string, unknown> = {}) {
  if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
    window.gtag('event', nome, parametros);
  }
}

export default function LeitorVoz() {
  const [texto, setTexto] = useState('');
  const [vozes, setVozes] = useState<SpeechSynthesisVoice[]>([]);
  const [vozSelecionada, setVozSelecionada] = useState('');
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [dicionario, setDicionario] = useState<Dicionario>({});
  const [statusDb, setStatusDb] = useState('');
  const [falandoId, setFalandoId] = useState<number | null>(null);
  const [inputAbrev, setInputAbrev] = useState('');
  const [inputExpansao, setInputExpansao] = useState('');

  const dbRef = useRef<IDBDatabase | null>(null);
  const inputAbrevRef = useRef<HTMLInputElement>(null);

  const regexDicionario = useMemo(
    () => criarRegexDicionario(dicionario),
    [dicionario]
  );

  const entradasDicionario = useMemo(
    () =>
      Object.entries(dicionario).sort((a, b) =>
        a[0].localeCompare(b[0], 'pt-BR')
      ),
    [dicionario]
  );

  const carregarVozes = useCallback(async () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const disponiveis = window.speechSynthesis.getVoices();
    const vozesPT = disponiveis.filter(
      (v) => v.lang && v.lang.toLowerCase().includes('pt')
    );
    const listaFinal = vozesPT.length > 0 ? vozesPT : disponiveis;
    setVozes(listaFinal);

    if (listaFinal.length === 0) {
      setVozSelecionada('');
      return;
    }

    const vozSalva = await carregarConfig(dbRef.current, 'vozSelecionada').catch(
      () => null
    );

    if (vozSalva && listaFinal.some((v) => v.name === vozSalva)) {
      setVozSelecionada(vozSalva);
      return;
    }

    const vozNaturalEdge = listaFinal.find(
      (v) => v.name.includes('Antonio') || v.name.includes('Francisca')
    );
    setVozSelecionada(vozNaturalEdge?.name ?? listaFinal[0].name);
  }, []);

  useEffect(() => {
    let ativo = true;

    async function inicializar() {
      try {
        const banco = await abrirBanco();
        if (!ativo) return;
        dbRef.current = banco;
        setStatusDb('Banco local ativo (IndexedDB)');
      } catch {
        if (!ativo) return;
        dbRef.current = null;
        setStatusDb('Armazenamento local ativo (localStorage)');
      }

      const [dicInicial, msgsIniciais] = await Promise.all([
        carregarDicionario(dbRef.current),
        carregarMensagens(dbRef.current),
      ]);

      if (!ativo) return;
      setDicionario(dicInicial);
      setMensagens(msgsIniciais);
      await carregarVozes();
    }

    inicializar();

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener('voiceschanged', carregarVozes);
      return () => {
        ativo = false;
        window.speechSynthesis.removeEventListener('voiceschanged', carregarVozes);
      };
    }

    return () => {
      ativo = false;
    };
  }, [carregarVozes]);

  const falarTexto = useCallback(
    (conteudo: string, mensagemId: number | null = null) => {
      const limpo = conteudo.trim();
      if (!limpo || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return;
      }

      const textoParaFalar = expandirAbreviacoes(limpo, dicionario, regexDicionario);

      window.speechSynthesis.cancel();
      setFalandoId(null);

      const fala = new SpeechSynthesisUtterance(textoParaFalar);
      fala.lang = 'pt-BR';

      const vozEscolhida = vozes.find((v) => v.name === vozSelecionada);
      if (vozEscolhida) {
        fala.voice = vozEscolhida;
      }

      if (mensagemId !== null) {
        setFalandoId(mensagemId);
        fala.onend = () => setFalandoId(null);
        fala.onerror = () => setFalandoId(null);
        registrarEvento('repetir_mensagem');
      } else {
        registrarEvento('falar_mensagem');
      }

      window.speechSynthesis.speak(fala);
    },
    [dicionario, regexDicionario, vozSelecionada, vozes]
  );

  async function enviarMensagem() {
    const frase = texto.trim();
    if (!frase) return;

    falarTexto(frase);
    setTexto('');
    const atualizadas = await salvarMensagemDb(dbRef.current, mensagens, frase);
    setMensagens(atualizadas);
  }

  async function handleSelecionarVoz(novaVoz: string) {
    setVozSelecionada(novaVoz);
    await salvarConfig(dbRef.current, 'vozSelecionada', novaVoz).catch(() => {});
  }

  async function handleRemoverMensagem(id: number) {
    if (falandoId === id) {
      window.speechSynthesis.cancel();
      setFalandoId(null);
    }
    const atualizadas = await removerMensagemDb(dbRef.current, mensagens, id);
    setMensagens(atualizadas);
  }

  async function handleLimparHistorico() {
    if (mensagens.length === 0) return;
    await limparHistoricoDb(dbRef.current);
    setMensagens([]);
    setFalandoId(null);
  }

  async function handleSalvarAbreviacao(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const atualizado = await salvarAbreviacaoDb(
      dbRef.current,
      dicionario,
      inputAbrev,
      inputExpansao
    );
    setDicionario(atualizado);
    setInputAbrev('');
    setInputExpansao('');
    inputAbrevRef.current?.focus();
  }

  async function handleRemoverAbreviacao(abreviacao: string) {
    const atualizado = await removerAbreviacaoDb(
      dbRef.current,
      dicionario,
      abreviacao
    );
    setDicionario(atualizado);
  }

  async function handleRestaurarPadrao() {
    const padrao = await restaurarDicionarioPadraoDb(dbRef.current);
    setDicionario(padrao);
  }

  return (
    <main className="container">
      <h1>Leitor em Voz Alta</h1>
      <textarea
        id="campoTexto"
        enterKeyHint="send"
        placeholder="Digite sua frase aqui e pressione Enter..."
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            enviarMensagem();
          }
        }}
      />

      <div className="acoes">
        <button type="button" className="btn-primario" onClick={enviarMensagem}>
          Falar
        </button>
        <span className="status-db">{statusDb}</span>
      </div>

      <div className="controles">
        <label htmlFor="seletorVoz">Voz do Edge:</label>
        <select
          id="seletorVoz"
          value={vozSelecionada}
          onChange={(e) => handleSelecionarVoz(e.target.value)}
        >
          {vozes.length === 0 ? (
            <option value="">Voz padrão do sistema (pt-BR)</option>
          ) : (
            vozes.map((voz) => (
              <option key={`${voz.name}-${voz.lang}`} value={voz.name}>
                {voz.name} ({voz.lang})
              </option>
            ))
          )}
        </select>
      </div>

      <p className="dica">
        Pressione <strong>Enter</strong> para falar e salvar. Use{' '}
        <strong>Shift + Enter</strong> para pular linha sem falar.
      </p>

      <section className="secao">
        <div className="secao-cabecalho">
          <h2>
            Últimas mensagens{' '}
            <span className="contador">
              ({mensagens.length}/{LIMITE_MENSAGENS})
            </span>
          </h2>
          <button
            type="button"
            className="btn-secundario"
            onClick={handleLimparHistorico}
          >
            Limpar histórico
          </button>
        </div>

        <ul className="lista-mensagens">
          {mensagens.length === 0 ? (
            <li className="vazio">
              Nenhuma mensagem salva ainda. Digite acima e pressione Enter para falar
              e salvar.
            </li>
          ) : (
            mensagens.map((msg) => {
              const expandida = expandirAbreviacoes(
                msg.texto,
                dicionario,
                regexDicionario
              );
              return (
                <li
                  key={msg.id}
                  className={
                    falandoId === msg.id
                      ? 'mensagem-item falando'
                      : 'mensagem-item'
                  }
                  role="button"
                  tabIndex={0}
                  title="Clique para falar esta mensagem novamente"
                  onClick={() => falarTexto(msg.texto, msg.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      falarTexto(msg.texto, msg.id);
                    }
                  }}
                >
                  <div className="mensagem-conteudo">
                    <div className="mensagem-texto">{msg.texto}</div>
                    {expandida !== msg.texto ? (
                      <div className="mensagem-expandida">
                        Fala: &ldquo;{expandida}&rdquo;
                      </div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="btn-remover"
                    title="Remover mensagem"
                    aria-label="Remover mensagem"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoverMensagem(msg.id);
                    }}
                  >
                    ×
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </section>

      <section className="secao">
        <details className="dicionario-detalhes">
          <summary>
            Dicionário de abreviações ({entradasDicionario.length})
          </summary>
          <form className="dicionario-form" onSubmit={handleSalvarAbreviacao}>
            <input
              ref={inputAbrevRef}
              type="text"
              placeholder="Abreviação (ex: vc)"
              value={inputAbrev}
              onChange={(e) => setInputAbrev(e.target.value)}
              required
            />
            <input
              type="text"
              placeholder="Falar como (ex: você)"
              value={inputExpansao}
              onChange={(e) => setInputExpansao(e.target.value)}
              required
            />
            <button type="submit" className="btn-primario">
              Salvar
            </button>
          </form>

          <div className="dicionario-lista">
            {entradasDicionario.map(([abreviacao, expansao]) => (
              <span key={abreviacao} className="tag-abreviacao">
                <span>
                  {abreviacao} → {expansao}
                </span>
                <button
                  type="button"
                  title={`Remover "${abreviacao}"`}
                  aria-label={`Remover "${abreviacao}"`}
                  onClick={() => handleRemoverAbreviacao(abreviacao)}
                >
                  ×
                </button>
              </span>
            ))}
          </div>

          <div className="dicionario-rodape">
            <span className="status-db">
              As abreviações são substituídas automaticamente ao falar.
            </span>
            <button
              type="button"
              className="btn-secundario"
              onClick={handleRestaurarPadrao}
            >
              Restaurar padrões
            </button>
          </div>
        </details>
      </section>
    </main>
  );
}
