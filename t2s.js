const LIMITE_MENSAGENS = 20;
const DB_NOME = 'LeitorTextoEdgeDB';
const DB_VERSAO = 1;
const STORE_MENSAGENS = 'mensagens';
const STORE_DICIONARIO = 'dicionario';
const STORE_CONFIG = 'config';

const LS_MENSAGENS = 't2s_mensagens_v1';
const LS_DICIONARIO = 't2s_dicionario_v1';
const LS_VOZ = 't2s_voz_selecionada_v1';

const ABREVIACOES_PADRAO = {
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
  bjs: 'beijos'
};

const campoTexto = document.getElementById('campoTexto');
const seletorVoz = document.getElementById('seletorVoz');
const btnFalar = document.getElementById('btnFalar');
const listaMensagensEl = document.getElementById('listaMensagens');
const contadorMensagensEl = document.getElementById('contadorMensagens');
const btnLimparHistorico = document.getElementById('btnLimparHistorico');
const formAbreviacao = document.getElementById('formAbreviacao');
const inputAbrev = document.getElementById('inputAbrev');
const inputExpansao = document.getElementById('inputExpansao');
const listaAbreviacoesEl = document.getElementById('listaAbreviacoes');
const contadorAbreviacoesEl = document.getElementById('contadorAbreviacoes');
const btnRestaurarPadrao = document.getElementById('btnRestaurarPadrao');
const statusDbEl = document.getElementById('statusDb');

let vozes = [];
let db = null;
let mensagens = [];
let dicionario = {};
let regexDicionario = null;
let itemFalandoAtual = null;

function abrirBanco() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB indisponível'));
      return;
    }
    const req = window.indexedDB.open(DB_NOME, DB_VERSAO);
    req.onupgradeneeded = function(event) {
      const banco = event.target.result;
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
    req.onsuccess = function(event) {
      resolve(event.target.result);
    };
    req.onerror = function() {
      reject(req.error || new Error('Erro ao abrir IndexedDB'));
    };
  });
}

function reqParaPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txCompleta(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transação abortada'));
  });
}

function escaparRegex(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function atualizarRegexDicionario() {
  const chaves = Object.keys(dicionario)
    .filter(k => k.trim().length > 0)
    .sort((a, b) => b.length - a.length);

  if (chaves.length === 0) {
    regexDicionario = null;
    return;
  }

  const grupo = chaves.map(escaparRegex).join('|');
  regexDicionario = new RegExp(`(^|[^\\p{L}\\p{N}_])(${grupo})(?=$|[^\\p{L}\\p{N}_])`, 'giu');
}

function expandirAbreviacoes(texto) {
  if (!texto || !regexDicionario) return texto;
  return texto.replace(regexDicionario, (match, prefixo, termo) => {
    const substituicao = dicionario[termo.toLowerCase()];
    return substituicao !== undefined ? `${prefixo}${substituicao}` : match;
  });
}

async function carregarConfig(chave) {
  if (db) {
    const tx = db.transaction(STORE_CONFIG, 'readonly');
    const reg = await reqParaPromise(tx.objectStore(STORE_CONFIG).get(chave));
    return reg ? reg.valor : null;
  }
  if (chave === 'vozSelecionada') {
    return localStorage.getItem(LS_VOZ);
  }
  return null;
}

async function salvarConfig(chave, valor) {
  if (db) {
    const tx = db.transaction(STORE_CONFIG, 'readwrite');
    tx.objectStore(STORE_CONFIG).put({ chave, valor });
    await txCompleta(tx);
  } else if (chave === 'vozSelecionada') {
    localStorage.setItem(LS_VOZ, valor);
  }
}

async function carregarDicionario() {
  if (db) {
    const tx = db.transaction([STORE_DICIONARIO, STORE_CONFIG], 'readonly');
    const itens = await reqParaPromise(tx.objectStore(STORE_DICIONARIO).getAll());
    const inicializado = await reqParaPromise(tx.objectStore(STORE_CONFIG).get('dicionarioInicializado'));

    if (!inicializado && itens.length === 0) {
      await restaurarDicionarioPadrao();
      return;
    }

    const mapa = {};
    itens.forEach(item => {
      mapa[item.abreviacao] = item.expansao;
    });
    dicionario = mapa;
  } else {
    const salvo = localStorage.getItem(LS_DICIONARIO);
    if (!salvo) {
      dicionario = { ...ABREVIACOES_PADRAO };
      localStorage.setItem(LS_DICIONARIO, JSON.stringify(dicionario));
    } else {
      dicionario = JSON.parse(salvo);
    }
  }

  atualizarRegexDicionario();
  renderizarDicionario();
}

async function restaurarDicionarioPadrao() {
  dicionario = { ...ABREVIACOES_PADRAO };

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

  atualizarRegexDicionario();
  renderizarDicionario();
  renderizarMensagens();
}

async function salvarAbreviacao(abreviacao, expansao) {
  const chave = abreviacao.trim().toLowerCase();
  const valor = expansao.trim();
  if (!chave || !valor) return;

  dicionario[chave] = valor;

  if (db) {
    const tx = db.transaction([STORE_DICIONARIO, STORE_CONFIG], 'readwrite');
    tx.objectStore(STORE_DICIONARIO).put({ abreviacao: chave, expansao: valor });
    tx.objectStore(STORE_CONFIG).put({ chave: 'dicionarioInicializado', valor: true });
    await txCompleta(tx);
  } else {
    localStorage.setItem(LS_DICIONARIO, JSON.stringify(dicionario));
  }

  atualizarRegexDicionario();
  renderizarDicionario();
  renderizarMensagens();
}

async function removerAbreviacao(abreviacao) {
  delete dicionario[abreviacao];

  if (db) {
    const tx = db.transaction(STORE_DICIONARIO, 'readwrite');
    tx.objectStore(STORE_DICIONARIO).delete(abreviacao);
    await txCompleta(tx);
  } else {
    localStorage.setItem(LS_DICIONARIO, JSON.stringify(dicionario));
  }

  atualizarRegexDicionario();
  renderizarDicionario();
  renderizarMensagens();
}

async function carregarMensagens() {
  if (db) {
    const tx = db.transaction(STORE_MENSAGENS, 'readonly');
    const todas = await reqParaPromise(tx.objectStore(STORE_MENSAGENS).getAll());
    todas.sort((a, b) => b.id - a.id);
    mensagens = todas.slice(0, LIMITE_MENSAGENS);
  } else {
    const salvo = localStorage.getItem(LS_MENSAGENS);
    mensagens = salvo ? JSON.parse(salvo).slice(0, LIMITE_MENSAGENS) : [];
  }
  renderizarMensagens();
}

async function salvarMensagem(texto) {
  const limpo = texto.trim();
  if (!limpo) return;

  if (db) {
    const tx = db.transaction(STORE_MENSAGENS, 'readwrite');
    const store = tx.objectStore(STORE_MENSAGENS);
    const existentes = await reqParaPromise(store.getAll());

    existentes
      .filter(m => m.texto === limpo)
      .forEach(m => store.delete(m.id));

    store.add({ texto: limpo, criadoEm: Date.now() });
    await txCompleta(tx);

    const txLimpeza = db.transaction(STORE_MENSAGENS, 'readwrite');
    const storeLimpeza = txLimpeza.objectStore(STORE_MENSAGENS);
    const atualizadas = await reqParaPromise(storeLimpeza.getAll());
    atualizadas.sort((a, b) => b.id - a.id);

    atualizadas.slice(LIMITE_MENSAGENS).forEach(m => storeLimpeza.delete(m.id));
    await txCompleta(txLimpeza);

    mensagens = atualizadas.slice(0, LIMITE_MENSAGENS);
  } else {
    mensagens = [
      { id: Date.now(), texto: limpo, criadoEm: Date.now() },
      ...mensagens.filter(m => m.texto !== limpo)
    ].slice(0, LIMITE_MENSAGENS);
    localStorage.setItem(LS_MENSAGENS, JSON.stringify(mensagens));
  }

  renderizarMensagens();
}

async function removerMensagem(id) {
  if (db) {
    const tx = db.transaction(STORE_MENSAGENS, 'readwrite');
    tx.objectStore(STORE_MENSAGENS).delete(id);
    await txCompleta(tx);
  }
  mensagens = mensagens.filter(m => m.id !== id);
  if (!db) {
    localStorage.setItem(LS_MENSAGENS, JSON.stringify(mensagens));
  }
  renderizarMensagens();
}

async function limparHistorico() {
  if (db) {
    const tx = db.transaction(STORE_MENSAGENS, 'readwrite');
    tx.objectStore(STORE_MENSAGENS).clear();
    await txCompleta(tx);
  } else {
    localStorage.removeItem(LS_MENSAGENS);
  }
  mensagens = [];
  renderizarMensagens();
}

function renderizarMensagens() {
  contadorMensagensEl.textContent = `(${mensagens.length}/${LIMITE_MENSAGENS})`;
  listaMensagensEl.innerHTML = '';

  if (mensagens.length === 0) {
    const vazio = document.createElement('li');
    vazio.className = 'vazio';
    vazio.textContent = 'Nenhuma mensagem salva ainda. Digite acima e pressione Enter para falar e salvar.';
    listaMensagensEl.appendChild(vazio);
    return;
  }

  mensagens.forEach(msg => {
    const item = document.createElement('li');
    item.className = 'mensagem-item';
    item.setAttribute('role', 'button');
    item.setAttribute('tabindex', '0');
    item.title = 'Clique para falar esta mensagem novamente';

    const conteudo = document.createElement('div');
    conteudo.className = 'mensagem-conteudo';

    const textoEl = document.createElement('div');
    textoEl.className = 'mensagem-texto';
    textoEl.textContent = msg.texto;
    conteudo.appendChild(textoEl);

    const expandida = expandirAbreviacoes(msg.texto);
    if (expandida !== msg.texto) {
      const expandidaEl = document.createElement('div');
      expandidaEl.className = 'mensagem-expandida';
      expandidaEl.textContent = `Fala: "${expandida}"`;
      conteudo.appendChild(expandidaEl);
    }

    const btnRemover = document.createElement('button');
    btnRemover.type = 'button';
    btnRemover.className = 'btn-remover';
    btnRemover.textContent = '×';
    btnRemover.title = 'Remover mensagem';
    btnRemover.addEventListener('click', event => {
      event.stopPropagation();
      removerMensagem(msg.id);
    });

    item.addEventListener('click', () => {
      falarTexto(msg.texto, item);
    });
    item.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        falarTexto(msg.texto, item);
      }
    });

    item.appendChild(conteudo);
    item.appendChild(btnRemover);
    listaMensagensEl.appendChild(item);
  });
}

function renderizarDicionario() {
  const entradas = Object.entries(dicionario).sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
  contadorAbreviacoesEl.textContent = entradas.length;
  listaAbreviacoesEl.innerHTML = '';

  entradas.forEach(([abreviacao, expansao]) => {
    const tag = document.createElement('span');
    tag.className = 'tag-abreviacao';

    const rotulo = document.createElement('span');
    rotulo.textContent = `${abreviacao} → ${expansao}`;

    const btnExcluir = document.createElement('button');
    btnExcluir.type = 'button';
    btnExcluir.textContent = '×';
    btnExcluir.title = `Remover "${abreviacao}"`;
    btnExcluir.addEventListener('click', () => removerAbreviacao(abreviacao));

    tag.appendChild(rotulo);
    tag.appendChild(btnExcluir);
    listaAbreviacoesEl.appendChild(tag);
  });
}

// Carrega as vozes disponíveis no Edge (incluindo as vozes neurais naturais)
async function carregarVozes() {
  vozes = window.speechSynthesis.getVoices();
  const vozSalva = await carregarConfig('vozSelecionada').catch(() => null);
  seletorVoz.innerHTML = '';

  // Filtra prioritariamente vozes em português, mas mantém outras caso não ache
  const vozesPT = vozes.filter(v => v.lang && v.lang.toLowerCase().includes('pt'));
  const listaFinal = vozesPT.length > 0 ? vozesPT : vozes;

  if (listaFinal.length === 0) {
    const option = document.createElement('option');
    option.textContent = 'Voz padrão do sistema (pt-BR)';
    option.value = '';
    seletorVoz.appendChild(option);
    return;
  }

  listaFinal.forEach(voz => {
    const option = document.createElement('option');
    option.textContent = `${voz.name} (${voz.lang})`;
    option.value = voz.name;

    if (vozSalva && voz.name === vozSalva) {
      option.selected = true;
    } else if (!vozSalva && (voz.name.includes('Antonio') || voz.name.includes('Francisca'))) {
      // Seleciona automaticamente a voz "Antonio" ou "Francisca" (vozes naturais do Edge) se existir
      option.selected = true;
    }

    seletorVoz.appendChild(option);
  });
}

function registrarEvento(nome, parametros = {}) {
  if (typeof window.gtag === 'function') {
    window.gtag('event', nome, parametros);
  }
}

function limparDestaqueFala() {
  if (itemFalandoAtual) {
    itemFalandoAtual.classList.remove('falando');
    itemFalandoAtual = null;
  }
}

function falarTexto(texto, elementoOrigem = null) {
  const limpo = texto.trim();
  if (!limpo) return;

  const textoParaFalar = expandirAbreviacoes(limpo);

  // Cancela qualquer fala anterior em andamento para não encavalar
  window.speechSynthesis.cancel();
  limparDestaqueFala();

  const fala = new SpeechSynthesisUtterance(textoParaFalar);
  fala.lang = 'pt-BR';

  // Aplica a voz selecionada no menu
  const vozEscolhida = vozes.find(v => v.name === seletorVoz.value);
  if (vozEscolhida) {
    fala.voice = vozEscolhida;
  }

  if (elementoOrigem) {
    itemFalandoAtual = elementoOrigem;
    elementoOrigem.classList.add('falando');
    fala.onend = limparDestaqueFala;
    fala.onerror = limparDestaqueFala;
    registrarEvento('repetir_mensagem');
  } else {
    registrarEvento('falar_mensagem');
  }

  window.speechSynthesis.speak(fala);
}

async function enviarMensagem() {
  const frase = campoTexto.value.trim();
  if (!frase) return;

  falarTexto(frase);
  campoTexto.value = '';
  await salvarMensagem(frase);
}

// Escuta a tecla Enter dentro da caixa de texto
campoTexto.addEventListener('keydown', function(event) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault(); // Evita pular linha ao apertar Enter
    enviarMensagem();
  }
});

btnFalar.addEventListener('click', enviarMensagem);

seletorVoz.addEventListener('change', () => {
  salvarConfig('vozSelecionada', seletorVoz.value).catch(() => {});
});

btnLimparHistorico.addEventListener('click', () => {
  if (mensagens.length > 0) {
    limparHistorico();
  }
});

formAbreviacao.addEventListener('submit', async event => {
  event.preventDefault();
  await salvarAbreviacao(inputAbrev.value, inputExpansao.value);
  inputAbrev.value = '';
  inputExpansao.value = '';
  inputAbrev.focus();
});

btnRestaurarPadrao.addEventListener('click', () => {
  restaurarDicionarioPadrao();
});

async function inicializar() {
  try {
    db = await abrirBanco();
    statusDbEl.textContent = 'Banco local ativo (IndexedDB)';
  } catch (erro) {
    db = null;
    statusDbEl.textContent = 'Armazenamento local ativo (localStorage)';
  }

  await carregarDicionario();
  await carregarMensagens();

  // O Edge carrega as vozes de forma assíncrona
  window.speechSynthesis.onvoiceschanged = carregarVozes;
  await carregarVozes();
}

inicializar();
