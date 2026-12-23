'use strict';

const $ = id => document.getElementById(id);
let sessao = sessionStorage.getItem('atv_token');
let dados = null;   // tudo que veio do banco
let eu = null;
let ocupado = 0;    // gravações em andamento

/* ---------- API do Supabase ---------- */
async function chamar(funcao, corpo) {
  const r = await fetch(`${CONFIG.url}/rest/v1/rpc/${funcao}`, {
    method: 'POST',
    headers: { apikey: CONFIG.chave, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  }).catch(() => { throw new Error('Sem conexão. Nada foi salvo; confira a internet e tente de novo.'); });
  const texto = await r.text();
  const json = texto ? JSON.parse(texto) : null;
  if (!r.ok) {
    if (json?.message?.startsWith('Sessão expirada')) limparSessao();
    throw new Error(json?.message || 'Erro ' + r.status);
  }
  return json;
}
const rpc = (funcao, corpo = {}) => chamar(funcao, { p_token: sessao, ...corpo });

/* ---------- Carga ---------- */
let pedido = 0, aplicado = 0;
async function carregar() {
  const meu = ++pedido;
  const d = await rpc('atv_dados');
  if (meu < aplicado || !sessao) return false;
  aplicado = meu;
  eu = d.usuarios.find(u => u.email === d.eu);
  const respPor = new Map(d.respostas.map(r => [r.empresa_id + '|' + r.atividade_id, r]));
  const histPor = new Map();
  for (const h of d.historico.filter(h => h.tipo === 'alteracao')) {
    const k = h.empresa_id + '|' + h.atividade_id;
    if (!histPor.has(k)) histPor.set(k, []);
    histPor.get(k).push(h);
  }
  dados = { ...d, respostas: respPor, histPor };
  return true;
}

/* ---------- Ajudas ---------- */
function el(tag, props = {}, ...filhos) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...filhos);
  return e;
}
const nomeDe = email => dados.usuarios.find(u => u.email === email)?.nome || email || '';
const quando = iso => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const etapa = () => !dados.liberacao && dados.usuarios.some(u => u.papel === 'assistente' && !u.confirmado_em) ? 1 : 2;
const sobrescreveu = h => h.autor_anterior && h.autor_anterior !== h.feito_por;
const atividade = id => dados.atividades.find(a => a.id === id);
const empresa = id => dados.empresas.find(e => e.id === id);
const valorDe = (e, a) => dados.respostas.get(e + '|' + a)?.valor || '';

function possoEditar() {
  if (eu.papel === 'master') return true;
  if (eu.confirmado_em) return false;
  return eu.papel === 'assistente' ? etapa() === 1 : etapa() === 2;
}

const NOME_ETAPA = { 1: 'Ederson e Talita', 2: 'Analistas' };

// visão escolhida: atual, uma versão salva (v:id) ou o que mudou desde uma versão (d:id)
function visao() {
  const [tipo, id] = $('fVisao').value.split(':');
  return { tipo: tipo || 'atual', versao: dados.versoes.find(v => v.id === Number(id)) };
}
function mudou(e, a) {
  const { tipo, versao } = visao();
  return tipo === 'd' && (versao.dados[e + '|' + a] || '') !== valorDe(e, a);
}

function opcoes(select, lista, atual) {
  const chave = JSON.stringify(lista);
  if (select.dataset.chave !== chave) {
    select.dataset.chave = chave;
    select.replaceChildren(...lista.map(([valor, rotulo]) => el('option', { value: valor, textContent: rotulo })));
  }
  if (lista.some(([v]) => v === atual)) select.value = atual;
}

/* ---------- Divisão Ederson/Talita ---------- */
const DIVIDIR = 'dividir';

// opções de responsável; a divisão já gravada aparece com as porcentagens
function responsaveis(atual) {
  const lista = [['', '—'], ...dados.pessoas.map(p => [p.nome, p.nome])];
  if (atual && !lista.some(([v]) => v === atual)) lista.push([atual, atual]);
  lista.push([DIVIDIR, 'Ederson/Talita (informar %)']);
  return lista;
}

// devolve "Ederson X% / Talita Y%" ou null se cancelar
function pedirDivisao(titulo, atual) {
  const [, e = '', t = ''] = /^Ederson (\d+)% \/ Talita (\d+)%$/.exec(atual) || [];
  return new Promise(resolver => {
    const numero = valor => el('input', { type: 'number', min: 1, max: 99, step: 1, required: true, value: valor });
    const ed = numero(e), ta = numero(t);
    const erro = el('p', { className: 'erro' });
    const dialogo = el('dialog', { id: 'divisao' });
    const fechar = valor => { dialogo.remove(); resolver(valor); };
    // ao digitar um lado, o outro completa 100
    const completar = (de, para) => () => {
      const n = Number(de.value);
      para.value = Number.isInteger(n) && n >= 1 && n <= 99 ? 100 - n : '';
      erro.textContent = '';
    };
    ed.oninput = completar(ed, ta);
    ta.oninput = completar(ta, ed);
    const form = el('form', { noValidate: true },
      el('h3', { textContent: 'Quanto cada um faz?' }), el('p', { textContent: titulo }),
      el('label', {}, 'Ederson (%) ', ed), el('label', {}, 'Talita (%) ', ta), erro,
      el('button', { className: 'principal', textContent: 'Salvar' }), ' ',
      el('button', { type: 'button', textContent: 'Cancelar', onclick: () => fechar(null) }));
    form.onsubmit = ev => {
      ev.preventDefault();
      if (!ed.checkValidity() || !ta.checkValidity() || Number(ed.value) + Number(ta.value) !== 100) {
        erro.textContent = 'Informe as duas porcentagens: números inteiros de 1 a 99 que somem 100.';
        return;
      }
      fechar(`Ederson ${Number(ed.value)}% / Talita ${Number(ta.value)}%`);
    };
    dialogo.oncancel = () => fechar(null);
    dialogo.append(form);
    document.body.append(dialogo);
    dialogo.showModal();
  });
}

/* ---------- Telas ---------- */
function desenhar() {
  $('quem').textContent = `${eu.nome} (${eu.papel})`;

  const chips = dados.usuarios.filter(u => u.papel !== 'master').map(u => {
    const c = el('span', { className: 'chip' + (u.confirmado_em ? ' ok' : '') },
      `${u.nome}: ${u.confirmado_em ? 'confirmou em ' + quando(u.confirmado_em) : 'pendente'}`);
    if (u.confirmado_em && eu.papel === 'master') {
      c.append(el('button', { type: 'button', textContent: 'reabrir', onclick: () => reabrir(u) }));
    }
    return c;
  });
  const extras = [];
  if (dados.liberacao) {
    extras.push(el('span', { textContent: `Liberado por ${nomeDe(dados.liberacao.por)} em ${quando(dados.liberacao.em)}` }));
  }
  if (eu.papel === 'master') {
    if (etapa() === 1) extras.push(el('button', { type: 'button', className: 'principal', textContent: 'Liberar analistas', onclick: () => liberar(true) }));
    else if (dados.liberacao) extras.push(el('button', { type: 'button', textContent: 'Voltar para os assistentes', onclick: () => liberar(false) }));
  }
  $('status').replaceChildren(el('strong', { textContent: etapa() === 1 ? 'Etapa 1: assistentes' : 'Etapa 2: analistas' }), ...chips, ...extras);

  let aviso = '';
  if (eu.confirmado_em) aviso = 'Você confirmou seu preenchimento. A tela está só para leitura.';
  else if (eu.papel === 'analista' && etapa() === 1) aviso = 'Aguardando Ederson e Talita confirmarem. Por enquanto, só leitura.';
  else if (eu.papel === 'assistente' && etapa() === 2) aviso = 'A etapa dos assistentes foi encerrada.';
  $('aviso').textContent = aviso;
  $('aviso').hidden = !aviso;

  $('confirmar').hidden = eu.papel === 'master' || !possoEditar();

  const grupos = [...new Set(dados.empresas.map(e => e.grupo))];
  opcoes($('fGrupo'), [['', 'Todos os grupos'], ...grupos.map(g => [g, g])], $('fGrupo').value);
  opcoes($('mAtividade'), dados.atividades.filter(a => !a.livre).map(a => [a.id, a.nome]), $('mAtividade').value);
  opcoes($('mPessoa'), responsaveis('').slice(1), $('mPessoa').value);
  opcoes($('hPessoa'), [['', 'Todas as pessoas'], ...dados.usuarios.map(u => [u.email, u.nome])], $('hPessoa').value);

  const versoes = dados.versoes.map((v, i) => [v, i + 1]);
  opcoes($('fVisao'), [['atual', 'Como está agora'],
    ...versoes.map(([v, n]) => [`v:${v.id}`, `Versão ${n}: ${NOME_ETAPA[v.etapa]} (${quando(v.criada_em)})`]),
    ...versoes.filter(([v]) => v.etapa === 1).map(([v, n]) => [`d:${v.id}`, `O que mudou depois da versão ${n}`]),
  ], $('fVisao').value);

  opcoes($('hEmpresa'), [['', 'Todas as empresas'], ...dados.empresas.map(e => [String(e.id), e.nome])], $('hEmpresa').value);
  opcoes($('hAtividade'), [['', 'Todas as atividades'], ...dados.atividades.map(a => [a.id, a.nome])], $('hAtividade').value);

  desenharGrade();
  desenharHistorico();
  $('abaPainel').hidden = eu.papel !== 'master';   // o painel é dos masters
  $('abaVol').hidden = eu.papel !== 'master';
  if (eu.papel !== 'master' && (!$('telaPainel').hidden || !$('telaVolumetria').hidden)) mostrarAba('grade');
  opcoesPainel();
  desenharPainel();
  desenharVolumetria();
}

function visiveis() {
  const grupo = $('fGrupo').value;
  const busca = $('fBusca').value.trim().toLowerCase();
  return dados.empresas.filter(e =>
    (!grupo || e.grupo === grupo) &&
    (!busca || e.nome.toLowerCase().includes(busca)) &&
    (visao().tipo !== 'd' || dados.atividades.some(a => mudou(e.id, a.id))));
}

function desenharGrade() {
  const { tipo, versao } = visao();
  const editar = possoEditar() && tipo === 'atual';
  $('massa').hidden = !editar;
  const cab = el('tr', {}, el('th', { textContent: 'Empresa / Grupo' }),
    ...dados.atividades.map(a => el('th', { textContent: a.nome })));

  const linhas = visiveis().map(e => el('tr', {},
    el('td', {}, el('strong', { textContent: e.nome }), el('small', { textContent: e.grupo })),
    ...dados.atividades.map(a => {
      const chave = e.id + '|' + a.id;
      const valor = tipo === 'v' ? versao.dados[chave] || '' : valorDe(e.id, a.id);
      let campo;
      if (a.livre) {
        campo = el('textarea', { rows: 1, value: valor, maxLength: 1000 });
      } else {
        campo = el('select', { className: valor === 'Não fazemos' ? 'nao' : valor.startsWith('Ederson ') ? 'divisao' : '' });
        opcoes(campo, responsaveis(valor), valor);
      }
      campo.disabled = !editar;
      campo.setAttribute('aria-label', `${a.nome} - ${e.nome}`);
      campo.onchange = async () => {
        let novo = campo.value;
        campo.blur();
        if (!a.livre && novo === DIVIDIR) {
          novo = await pedirDivisao(`${e.nome} · ${a.nome}`, valor);
          if (novo === null) { campo.value = valor; return; }
        }
        await salvar([[e.id, a.id, novo, valor]]);
      };

      const resp = dados.respostas.get(chave);
      const td = el('td', {}, campo);
      td.dataset.valor = valor;
      if (tipo === 'v') return td;
      if (resp) td.title = `${nomeDe(resp.atualizado_por)} em ${quando(resp.atualizado_em)}`;
      if (tipo === 'd') {
        if (mudou(e.id, a.id)) {
          td.className = 'mudou';
          td.append(el('small', { className: 'troca',
            textContent: `Era ${versao.dados[chave] || 'vazio'} · ${nomeDe(resp?.atualizado_por)} mudou` }));
        }
        return td;
      }
      const trocas = (dados.histPor.get(chave) || []).filter(sobrescreveu);
      if (trocas.length) {
        const ultima = trocas.at(-1);
        td.className = 'mudou';
        td.append(el('button', {
          type: 'button',
          textContent: `${nomeDe(ultima.feito_por)} alterou ${nomeDe(ultima.autor_anterior)}`,
          onclick: () => detalhar(e, a),
        }));
      }
      return td;
    })));

  visiveis().forEach((e, i) => { linhas[i].dataset.id = e.id; });
  if (!linhas.length) {
    linhas.push(el('tr', {}, el('td', { textContent: tipo === 'd' ? 'Nada mudou depois desta versão.' : 'Nenhuma empresa encontrada.' })));
  }
  aplicarGrade(el('thead', {}, cab), el('tbody', {}, ...linhas));
}

// troca só as células que mudaram e nunca a que está em uso
function aplicarGrade(cabecalho, corpo) {
  const tabela = $('grade');
  const ids = tb => [...tb.rows].map(r => r.dataset.id).join();
  const atual = tabela.tBodies[0];
  if (!atual || ids(atual) !== ids(corpo) || tabela.tHead.textContent !== cabecalho.textContent) {
    tabela.replaceChildren(cabecalho, corpo);
    return;
  }
  const retrato = td => {
    const c = td.querySelector('select,textarea');
    return td.outerHTML + (c ? c.value + c.disabled : '');
  };
  [...corpo.rows].forEach((linha, i) => [...linha.cells].forEach((nova, j) => {
    const velha = atual.rows[i].cells[j];
    if (!velha.contains(document.activeElement) && retrato(velha) !== retrato(nova)) velha.replaceWith(nova);
  }));
}

function frase(h) {
  return `${quando(h.feito_em)} · ${nomeDe(h.feito_por)}: ${h.valor_anterior || 'vazio'} → ${h.valor_novo || 'vazio'}` +
    (h.autor_anterior ? ` (antes preenchido por ${nomeDe(h.autor_anterior)})` : '');
}

function detalhar(e, a) {
  $('detalheTexto').replaceChildren(el('h3', { textContent: `${e.nome} · ${a.nome}` }),
    el('ul', {}, ...(dados.histPor.get(e.id + '|' + a.id) || []).map(h => el('li', { textContent: frase(h) }))));
  $('detalhe').showModal();
}

const COLUNAS_HIST = ['Quando', 'Quem fez', 'O quê', 'Empresa', 'Atividade', 'Antes', 'Preenchido antes por', 'Depois'];

// linhas do histórico já filtradas, da mais nova para a mais antiga
function historicoFiltrado() {
  const pessoa = $('hPessoa').value, emp = $('hEmpresa').value, ativ = $('hAtividade').value;
  return dados.historico
    .filter(h => (!pessoa || h.feito_por === pessoa) &&
      (!emp || String(h.empresa_id) === emp) &&
      (!ativ || h.atividade_id === ativ) &&
      (!$('hSobre').checked || sobrescreveu(h)))
    .reverse();
}

function colunas(h) {
  const acao = h.tipo === 'confirmou' ? 'Confirmou o preenchimento'
    : h.tipo === 'reabriu' ? 'Reabriu ' + nomeDe(h.alvo)
    : h.tipo === 'liberou' ? 'Liberou as analistas'
    : h.tipo === 'voltou' ? 'Voltou para a etapa dos assistentes'
    : sobrescreveu(h) ? 'Alterou o de ' + nomeDe(h.autor_anterior) : h.autor_anterior ? 'Corrigiu o próprio' : 'Preencheu';
  return [quando(h.feito_em), nomeDe(h.feito_por), acao, empresa(h.empresa_id)?.nome || '',
    atividade(h.atividade_id)?.nome || '', h.valor_anterior || '', nomeDe(h.autor_anterior), h.valor_novo || ''];
}

function desenharHistorico() {
  if ($('telaHist').hidden) return;
  const cab = el('tr', {}, ...COLUNAS_HIST.map(t => el('th', { textContent: t })));
  const linhas = historicoFiltrado().map(h => el('tr', { className: sobrescreveu(h) ? 'sobre' : '' },
    ...colunas(h).map(t => el('td', { textContent: t }))));
  if (!linhas.length) linhas.push(el('tr', {}, el('td', { colSpan: COLUNAS_HIST.length, textContent: 'Nada encontrado.' })));
  $('hist').replaceChildren(el('thead', {}, cab), el('tbody', {}, ...linhas));
}

/* ---------- Ações ---------- */
async function atualizar() {
  if (await carregar()) desenhar();
}

async function salvar(mudancas) {
  ocupado++;
  try {
    for (const [e, a, valor, visto = ''] of mudancas) {
      await rpc('atv_salvar', { p_empresa: e, p_atividade: a, p_valor: valor, p_esperado: visto });
    }
  } catch (erro) {
    alert(erro.message);
    if (dados) desenharGrade();   // volta a mostrar o que está gravado, mesmo sem rede
  }
  if (ocupado === 1) await atualizar().catch(erro => alert(erro.message));
  ocupado--;
}

async function confirmar() {
  const vazios = dados.empresas.reduce((n, e) =>
    n + dados.atividades.filter(a => !a.livre && !valorDe(e.id, a.id)).length, 0);
  const texto = (vazios ? `Há ${vazios} campos vazios. Eles podem ficar assim. ` : '') +
    'Depois de confirmar, só um master consegue reabrir. Confirmar?';
  if (!confirm(texto)) return;
  try { await rpc('atv_confirmar'); } catch (erro) { alert(erro.message); }
  await atualizar();
}

async function reabrir(u) {
  if (!confirm(`Reabrir o preenchimento de ${u.nome}?`)) return;
  try { await rpc('atv_reabrir', { p_email: u.email }); } catch (erro) { alert(erro.message); }
  await atualizar();
}

async function liberar(sim) {
  const pendentes = dados.usuarios.filter(u => u.papel === 'assistente' && !u.confirmado_em).map(u => u.nome).join(' e ');
  const texto = sim
    ? `${pendentes} ainda não confirmou. Liberar as analistas mesmo assim? Os assistentes deixam de editar.`
    : 'Voltar para a etapa dos assistentes? As analistas deixam de editar.';
  if (!confirm(texto)) return;
  try { await rpc('atv_liberar', { p_liberar: sim }); } catch (erro) { alert(erro.message); }
  await atualizar();
}

async function aplicarEmMassa() {
  const a = $('mAtividade').value;
  let pessoa = $('mPessoa').value;
  const alvos = visiveis().filter(e => !valorDe(e.id, a)).map(e => [e.id, a, pessoa]);
  if (!alvos.length) return alert('Não há campos vazios nessa atividade entre as empresas visíveis.');
  if (pessoa === DIVIDIR) {
    pessoa = await pedirDivisao(`${alvos.length} empresas · ${atividade(a).nome}`, '');
    if (pessoa === null) return;
    alvos.forEach(alvo => { alvo[2] = pessoa; });
  }
  if (confirm(`Preencher ${alvos.length} empresas com ${pessoa} em "${atividade(a).nome}"?`)) salvar(alvos);
}

function salvarCsv(nome, linhas) {
  // o apóstrofo evita que o Excel execute textos começados por = + - @
  const c = v => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
  const blob = new Blob(['\ufeff' + linhas.map(l => l.map(c).join(';')).join('\r\n')], { type: 'text/csv' });
  const link = el('a', { href: URL.createObjectURL(blob), download: nome });
  link.click();
  URL.revokeObjectURL(link.href);
}

function baixarCsv() {
  const { tipo, versao } = visao();
  const linhas = tipo === 'd'
    ? [['Grupo', 'Empresa', 'Atividade', 'Antes', 'Depois', 'Quem mudou'],
      ...dados.empresas.flatMap(e => dados.atividades.filter(a => mudou(e.id, a.id)).map(a => {
        const chave = e.id + '|' + a.id;
        return [e.grupo, e.nome, a.nome, versao.dados[chave] || '', valorDe(e.id, a.id),
          nomeDe(dados.respostas.get(chave)?.atualizado_por)];
      }))]
    : [['Grupos', 'Empresa', ...dados.atividades.map(a => a.nome)],
      ...dados.empresas.map(e => [e.grupo, e.nome, ...dados.atividades.map(a =>
        tipo === 'v' ? versao.dados[e.id + '|' + a.id] || '' : valorDe(e.id, a.id))])];
  salvarCsv('atividades.csv', linhas);
}

function mostrar(logado) {
  $('login').hidden = logado;
  $('app').hidden = !logado;
}

const ABAS = { grade: ['abaGrade', 'telaGrade'], hist: ['abaHist', 'telaHist'], painel: ['abaPainel', 'telaPainel'], vol: ['abaVol', 'telaVolumetria'] };
function mostrarAba(qual) {
  for (const [nome, [botao, tela]] of Object.entries(ABAS)) {
    $(tela).hidden = nome !== qual;
    $(botao).classList.toggle('ativa', nome === qual);
  }
}

function limparSessao() {
  sessionStorage.removeItem('atv_token');
  sessao = dados = eu = null;
  volumetria = null;
  $('volumetria').replaceChildren();
  $('painel').replaceChildren();
  $('campoSenha').hidden = true;
  $('senha').value = '';
  mostrarAba('grade');
  mostrar(false);
}

function sair() {
  rpc('atv_sair').catch(() => {});
  $('fVisao').value = 'atual';
  limparSessao();
}

async function entrar() {
  await atualizar();
  mostrar(true);
}

$('login').onsubmit = async ev => {
  ev.preventDefault();
  $('erroLogin').textContent = '';
  try {
    const r = await chamar('atv_entrar', { p_email: $('email').value.trim(), p_senha: $('senha').value || null });
    if (r.precisa_senha) {
      $('campoSenha').hidden = false;
      $('senha').focus();
      return;
    }
    if (r.erro) throw new Error(r.erro);
    sessao = r.token;
    sessionStorage.setItem('atv_token', sessao);
    $('senha').value = '';
    await entrar();
  } catch (erro) {
    $('erroLogin').textContent = erro.message;
  }
};
$('email').oninput = () => { $('campoSenha').hidden = true; $('senha').value = ''; };
$('sair').onclick = sair;
$('confirmar').onclick = confirmar;
$('mAplicar').onclick = aplicarEmMassa;
$('csv').onclick = baixarCsv;
$('hCsv').onclick = () => salvarCsv('historico.csv', [COLUNAS_HIST, ...historicoFiltrado().map(colunas)]);
$('abaGrade').onclick = () => mostrarAba('grade');
$('abaPainel').onclick = () => { mostrarAba('painel'); desenharPainel(); };
$('abaHist').onclick = () => { mostrarAba('hist'); desenharHistorico(); };
for (const id of ['fGrupo', 'fVisao']) $(id).onchange = desenharGrade;
$('fBusca').oninput = desenharGrade;
for (const id of ['hPessoa', 'hEmpresa', 'hAtividade', 'hSobre']) $(id).onchange = desenharHistorico;

// Tempo quase real: a cada 5 s pergunta se algo mudou e só então busca os dados.
let marca = null, verificando = false;
async function verificar() {
  if (!dados || ocupado || verificando || document.hidden) return;
  verificando = true;
  try {
    const nova = await rpc('atv_marca');
    if (nova !== marca && await carregar()) {
      desenhar();
      marca = nova;
    }
  } catch { /* sem rede: tenta de novo no próximo ciclo */ }
  verificando = false;
}
setInterval(verificar, 5000);
document.addEventListener('visibilitychange', verificar);

if (sessao) addEventListener('DOMContentLoaded', () => entrar().catch(limparSessao));
