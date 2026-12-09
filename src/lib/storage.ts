import { ABREVIACOES_PADRAO, type Dicionario } from './abbreviations';

export const LIMITE_MENSAGENS = 20;

const DB_NOME = 'LeitorTextoEdgeDB';
const DB_VERSAO = 1;
const STORE_MENSAGENS = 'mensagens';
const STORE_DICIONARIO = 'dicionario';
const STORE_CONFIG = 'config';

const LS_MENSAGENS = 't2s_mensagens_v1';
const LS_DICIONARIO = 't2s_dicionario_v1';
const LS_VOZ = 't2s_voz_selecionada_v1';

export interface Mensagem {
  id: number;
  texto: string;
  criadoEm: number;
}

interface RegistroDicionario {
  abreviacao: string;
  expansao: string;
}

interface RegistroConfig<T = unknown> {
  chave: string;
  valor: T;
}

function reqParaPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txCompleta(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transação abortada'));
  });
}

export function abrirBanco(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB indisponível'));
      return;
    }

    const req = window.indexedDB.open(DB_NOME, DB_VERSAO);
    req.onupgradeneeded = (event) => {
      const banco = (event.target as IDBOpenDBRequest).result;
      if (!banco.objectStoreNames.contains(STORE_MENSAGENS)) {
        banco.createObjectStore(STORE_MENSAGENS, { keyPath: 'id', autoIncrement: true });
      }
      if (!banco.objectStoreNames.contains(STORE_DICIONARIO)) {
        banco.createObjectStore(STORE_DICIONARIO, { keyPath: 'abreviacao' });
      }
      if (!banco.objectStoreNames.contains(STORE_CONFIG)) {
        banco.createObjectStore(STORE_CONFIG, { keyPath: 'chave' });
      }
    };
    req.onsuccess = (event) => {
      resolve((event.target as IDBOpenDBRequest).result);
    };
    req.onerror = () => {
      reject(req.error || new Error('Erro ao abrir IndexedDB'));
    };
  });
}

export async function carregarConfig(
  db: IDBDatabase | null,
  chave: string
): Promise<string | null> {
  if (db) {
    const tx = db.transaction(STORE_CONFIG, 'readonly');
    const reg = await reqParaPromise<RegistroConfig<string> | undefined>(
      tx.objectStore(STORE_CONFIG).get(chave)
    );
    return reg ? reg.valor : null;
  }
  if (chave === 'vozSelecionada') {
    return localStorage.getItem(LS_VOZ);
  }
  return null;
}

export async function salvarConfig(
  db: IDBDatabase | null,
  chave: string,
  valor: string
): Promise<void> {
  if (db) {
    const tx = db.transaction(STORE_CONFIG, 'readwrite');
    tx.objectStore(STORE_CONFIG).put({ chave, valor });
    await txCompleta(tx);
  } else if (chave === 'vozSelecionada') {
    localStorage.setItem(LS_VOZ, valor);
  }
}

export async function restaurarDicionarioPadrao(
  db: IDBDatabase | null
): Promise<Dicionario> {
  const dicionario = { ...ABREVIACOES_PADRAO };

  if (db) {
    const tx = db.transaction([STORE_DICIONARIO, STORE_CONFIG], 'readwrite');
    const store = tx.objectStore(STORE_DICIONARIO);
    store.clear();
    Object.entries(dicionario).forEach(([abreviacao, expansao]) => {
      store.put({ abreviacao, expansao });
    });
    tx.objectStore(STORE_CONFIG).put({ chave: 'dicionarioInicializado', valor: true });
    await txCompleta(tx);
  } else {
    localStorage.setItem(LS_DICIONARIO, JSON.stringify(dicionario));
  }

  return dicionario;
}

export async function carregarDicionario(db: IDBDatabase | null): Promise<Dicionario> {
  if (db) {
    const tx = db.transaction([STORE_DICIONARIO, STORE_CONFIG], 'readonly');
    const itens = await reqParaPromise<RegistroDicionario[]>(
      tx.objectStore(STORE_DICIONARIO).getAll()
    );
    const inicializado = await reqParaPromise<RegistroConfig<boolean> | undefined>(
      tx.objectStore(STORE_CONFIG).get('dicionarioInicializado')
    );

    if (!inicializado && itens.length === 0) {
      return restaurarDicionarioPadrao(db);
    }

    const mapa: Dicionario = {};
    itens.forEach((item) => {
      mapa[item.abreviacao] = item.expansao;
    });
    return mapa;
  }

  const salvo = localStorage.getItem(LS_DICIONARIO);
  if (!salvo) {
    const inicial = { ...ABREVIACOES_PADRAO };
    localStorage.setItem(LS_DICIONARIO, JSON.stringify(inicial));
    return inicial;
  }
  return JSON.parse(salvo) as Dicionario;
}

export async function salvarAbreviacao(
  db: IDBDatabase | null,
  dicionarioAtual: Dicionario,
  abreviacao: string,
  expansao: string
): Promise<Dicionario> {
  const chave = abreviacao.trim().toLowerCase();
  const valor = expansao.trim();
  if (!chave || !valor) return dicionarioAtual;

  const atualizado: Dicionario = { ...dicionarioAtual, [chave]: valor };

  if (db) {
    const tx = db.transaction([STORE_DICIONARIO, STORE_CONFIG], 'readwrite');
    tx.objectStore(STORE_DICIONARIO).put({ abreviacao: chave, expansao: valor });
    tx.objectStore(STORE_CONFIG).put({ chave: 'dicionarioInicializado', valor: true });
    await txCompleta(tx);
  } else {
    localStorage.setItem(LS_DICIONARIO, JSON.stringify(atualizado));
  }

  return atualizado;
}

export async function removerAbreviacao(
  db: IDBDatabase | null,
  dicionarioAtual: Dicionario,
  abreviacao: string
): Promise<Dicionario> {
  const atualizado: Dicionario = { ...dicionarioAtual };
  delete atualizado[abreviacao];

  if (db) {
    const tx = db.transaction(STORE_DICIONARIO, 'readwrite');
    tx.objectStore(STORE_DICIONARIO).delete(abreviacao);
    await txCompleta(tx);
  } else {
    localStorage.setItem(LS_DICIONARIO, JSON.stringify(atualizado));
  }

  return atualizado;
}

export async function carregarMensagens(db: IDBDatabase | null): Promise<Mensagem[]> {
  if (db) {
    const tx = db.transaction(STORE_MENSAGENS, 'readonly');
    const todas = await reqParaPromise<Mensagem[]>(tx.objectStore(STORE_MENSAGENS).getAll());
    todas.sort((a, b) => b.id - a.id);
    return todas.slice(0, LIMITE_MENSAGENS);
  }

  const salvo = localStorage.getItem(LS_MENSAGENS);
  return salvo ? (JSON.parse(salvo) as Mensagem[]).slice(0, LIMITE_MENSAGENS) : [];
}

export async function salvarMensagem(
  db: IDBDatabase | null,
  mensagensAtuais: Mensagem[],
  texto: string
): Promise<Mensagem[]> {
  const limpo = texto.trim();
  if (!limpo) return mensagensAtuais;

  if (db) {
    const tx = db.transaction(STORE_MENSAGENS, 'readwrite');
    const store = tx.objectStore(STORE_MENSAGENS);
    const existentes = await reqParaPromise<Mensagem[]>(store.getAll());

    existentes
      .filter((m) => m.texto === limpo)
      .forEach((m) => store.delete(m.id));

    store.add({ texto: limpo, criadoEm: Date.now() });
    await txCompleta(tx);

    const txLimpeza = db.transaction(STORE_MENSAGENS, 'readwrite');
    const storeLimpeza = txLimpeza.objectStore(STORE_MENSAGENS);
    const atualizadas = await reqParaPromise<Mensagem[]>(storeLimpeza.getAll());
    atualizadas.sort((a, b) => b.id - a.id);

    atualizadas.slice(LIMITE_MENSAGENS).forEach((m) => storeLimpeza.delete(m.id));
    await txCompleta(txLimpeza);

    return atualizadas.slice(0, LIMITE_MENSAGENS);
  }

  const atualizadas: Mensagem[] = [
    { id: Date.now(), texto: limpo, criadoEm: Date.now() },
    ...mensagensAtuais.filter((m) => m.texto !== limpo),
  ].slice(0, LIMITE_MENSAGENS);
  localStorage.setItem(LS_MENSAGENS, JSON.stringify(atualizadas));
  return atualizadas;
}

export async function removerMensagem(
  db: IDBDatabase | null,
  mensagensAtuais: Mensagem[],
  id: number
): Promise<Mensagem[]> {
  if (db) {
    const tx = db.transaction(STORE_MENSAGENS, 'readwrite');
    tx.objectStore(STORE_MENSAGENS).delete(id);
    await txCompleta(tx);
  }
  const atualizadas = mensagensAtuais.filter((m) => m.id !== id);
  if (!db) {
    localStorage.setItem(LS_MENSAGENS, JSON.stringify(atualizadas));
  }
  return atualizadas;
}

export async function limparHistorico(db: IDBDatabase | null): Promise<void> {
  if (db) {
    const tx = db.transaction(STORE_MENSAGENS, 'readwrite');
    tx.objectStore(STORE_MENSAGENS).clear();
    await txCompleta(tx);
  } else {
    localStorage.removeItem(LS_MENSAGENS);
  }
}
