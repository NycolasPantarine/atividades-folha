'use strict';
// Volumetria e demanda (só masters). Os totais vêm do banco; o responsável é o que está na grade agora.

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
// quadros mensais: número, título e a atividade que define o responsável
const METRICAS = [['adm', 'Admissões', 'a01'], ['resc', 'Rescisões', 'a10'], ['fer', 'Férias', 'a04']];
let volumetria = null;

const media = v => { const x = (v || []).filter(n => n !== null); return x.length ? x.reduce((a, b) => a + b, 0) / x.length : 0; };
const temDado = v => v ? num(media(v)) : '—';

// Colunas da demanda por pessoa: atividade do formulário -> quanto ela pesa por mês em um cliente
const DEMANDA = [
  ['Admissões', 'a01', c => media(c.adm)], ['Compra de benefício (admissão)', 'a02', c => media(c.adm)],
  ['Férias: programação', 'a03', c => media(c.fer)], ['Férias: cálculo', 'a04', c => media(c.fer)],
  ['Rescisões', 'a10', c => media(c.resc)], ['Homologações', 'a11', c => media(c.resc)],
  ['Entregas de benefício (VT, VR, outros)', ['a06', 'a07', 'a08'], () => 1],
  ['Afastados', 'a05', c => media(c.afa)],
  ['Folha e encargos', 'a12', () => 1], ['Fechamento de ponto', 'a09', () => 1],
];

function clientesVolumetria() {
  const grupo = $('vGrupo').value, emp = $('vEmpresa').value;
  const linhas = volumetria.filter(v => v.empresa_id).map(v => {
    const e = v.empresa_id ? empresa(v.empresa_id) : null;
    return { ...v, e, rotulo: e ? e.nome : v.nome, grupo: e ? e.grupo : '' };
  });
  // empresas do formulário que não aparecem em nenhum relatório
  for (const e of dados.empresas) {
    if (!linhas.some(l => l.e?.id === e.id)) linhas.push({ e, rotulo: e.nome, grupo: e.grupo, semDado: true });
  }
  return linhas.filter(l => (!grupo || l.grupo === grupo) && (!emp || String(l.e?.id) === emp));
}

// quem responde pela atividade naquele cliente: [[pessoa, fração]]
const quemFaz = (c, a) => c.e ? partes(valorDe(c.e.id, a)) : [];
const textoQuem = (c, a) => (c.e && valorDe(c.e.id, a)) || '(vazio)';
const fracao = (c, a, pessoa) => quemFaz(c, a).reduce((s, [p, f]) => s + (p === pessoa ? f : 0), 0);

// de quais atividades vem cada número
const ORIGEM = { adm: ['a01', 'a02'], resc: ['a10', 'a11'], fer: ['a03', 'a04'], col: ['a12', 'a09'], afa: ['a05'] };
const NOMES = { adm: 'Admissões', resc: 'Rescisões', fer: 'Férias', col: 'Colaboradores', afa: 'Afastados' };
// com uma pessoa escolhida, só entra o que ela faz (dividida: pela porcentagem)
const peso = (c, campo, pessoa) => pessoa ? Math.max(...ORIGEM[campo].map(a => fracao(c, a, pessoa))) : 1;

// uma ficha por cliente: resumo em frase, quem faz cada atividade e os números mês a mês
function ficha(c, pessoa) {
  const atividades = dados.atividades.filter(a => !a.livre && (!pessoa || fracao(c, a.id, pessoa) > 0));
  const campos = Object.keys(ORIGEM).filter(k => c[k] && peso(c, k, pessoa) > 0);
  const eventos = campos.filter(k => ['adm', 'resc', 'fer'].includes(k)).map(k => `${num(media(c[k]))} ${NOMES[k].toLowerCase()}`);
  const mensais = [['a06', 'a07', 'a08'], ['a12'], ['a09']]
    .map((ids, i) => ids.some(a => quemFaz(c, a).some(([p]) => !pessoa || p === pessoa)) && ['benefícios', 'folha', 'ponto'][i]).filter(Boolean);
  const frase = [eventos.length ? `Por mês, em média: ${eventos.join(', ')}.` : '',
    mensais.length ? `1 vez por mês: ${mensais.join(', ')}.` : ''].filter(Boolean).join(' ');
  const celula = v => el('td', { className: v ? 'num' : 'num zero', textContent: v === null ? '—' : num(v) });
  return el('article', { className: 'ficha' },
    el('h4', {}, c.rotulo, el('small', { textContent: c.grupo })),
    el('p', { textContent: c.semDado ? 'Sem dados nos relatórios.' : frase }),
    el('dl', {}, ...atividades.map(a => el('div', {}, el('dt', { textContent: a.nome }), el('dd', { textContent: textoQuem(c, a.id) })))),
    ...(campos.length ? [tabelaPainel(['2026', ...MESES, 'Média'],
      campos.map(k => [NOMES[k], ...c[k].map(celula), el('td', { className: 'num media', textContent: num(media(c[k])) })]), '')] : []));
}

function desenharVolumetria() {
  if ($('telaVolumetria').hidden || !volumetria) return;
  const pessoaFiltro = $('vPessoa').value;
  const atividades = DEMANDA.flatMap(d => d[1]);
  const clientes = clientesVolumetria()
    .filter(c => !pessoaFiltro || atividades.some(a => fracao(c, a, pessoaFiltro) > 0));
  const comDado = clientes.filter(c => !c.semDado);
  const pessoas = dados.pessoas.map(p => p.nome).filter(p => p !== NAO && (!pessoaFiltro || p === pessoaFiltro));
  const somaDe = f => comDado.reduce((t, c) => t + f(c), 0);
  const td = (texto, classe = 'num') => el('td', { className: classe, textContent: texto });
  const numero = (rotulo, valor, nota) => el('div', { className: 'numero' },
    el('small', { textContent: rotulo }), el('strong', { textContent: valor }), el('small', { textContent: nota }));

  // uma caixa por pessoa, só com o que ela faz
  const caixas = pessoas.map(p => {
    const itens = DEMANDA.map(([nome, ativ, vezes]) =>
      [nome, somaDe(c => [ativ].flat().reduce((s, a) => s + fracao(c, a, p) * vezes(c), 0))]).filter(([, v]) => v);
    return el('div', { className: 'ficha' }, el('h4', { textContent: p }),
      el('dl', {}, ...itens.map(([nome, v]) => el('div', {}, el('dt', { textContent: nome }), el('dd', { textContent: num(v) })))));
  });
  const volume = c => media(c.fer) + media(c.adm) + media(c.resc);
  const ordenados = [...comDado].sort((a, b) => volume(b) - volume(a)).concat(clientes.filter(c => c.semDado));

  const mensal = (titulo, linhas) => {
    const maximo = Math.max(0, ...linhas.flatMap(l => l.valores));
    return tabelaPainel([titulo, ...MESES, 'Média'], linhas.map(l => [l.nome,
      ...l.valores.map((v, i) => v === null ? td('—') : calor(v, maximo, `${l.nome}, ${MESES[i]}: ${num(v)}`)),
      td(num(media(l.valores)))]), 'Nada com esses filtros.');
  };
  const quadrosMensais = METRICAS.map(([campo, nome, ativ]) => {
    const linhas = pessoas.map(p => {
      const lista = comDado.filter(c => fracao(c, ativ, p) > 0);
      const valores = MESES.map((_, i) => {
        const v = lista.filter(c => c[campo][i] !== null);
        return v.length ? v.reduce((t, c) => t + c[campo][i] * fracao(c, ativ, p), 0) : null;
      });
      return { nome: p, valores, qtd: lista.length };
    }).filter(l => l.qtd);
    return linhas.length && quadro(`${nome} mês a mês, por pessoa`, `2026. Responsável pela atividade “${atividade(ativ).nome}”.`, mensal('Pessoa', linhas));
  }).filter(Boolean);
  const totais = ['adm', 'resc', 'fer', 'col', 'afa']
    .map(k => [k, somaDe(c => media(c[k]) * peso(c, k, pessoaFiltro))])
    .filter(([, v]) => v || !pessoaFiltro);

  $('volumetria').replaceChildren(
    el('div', { className: 'numeros' },
      numero(pessoaFiltro ? `Clientes de ${pessoaFiltro}` : 'Clientes com dados', comDado.length, `${clientes.length - comDado.length} sem dados`),
      ...totais.map(([k, v]) => numero(k === 'col' || k === 'afa' ? NOMES[k] : `${NOMES[k]} por mês`, num(v),
        k === 'col' || k === 'afa' ? 'onde o relatório informa' : 'média de 2026'))),

    quadro('Demanda média por mês, por quem faz', 'Só aparece o que a pessoa faz. Atividade dividida conta pela porcentagem. Benefícios, folha e ponto contam 1 vez por cliente.',
      el('div', { className: 'caixas' }, ...caixas)),

    ...quadrosMensais,

    el('section', {}, el('h3', { textContent: 'Cliente por cliente' }),
      el('p', { textContent: (pessoaFiltro ? `Somente o que ${pessoaFiltro} faz em cada cliente. ` : 'Do maior volume para o menor. ') +
        '“—” = sem informação no mês. Férias com casas decimais são estimativa.' }),
      ...ordenados.map(c => ficha(c, pessoaFiltro))));
}

async function abrirVolumetria() {
  mostrarAba('vol');
  if (!volumetria) $('volumetria').textContent = 'Carregando…';
  volumetria = await rpc('atv_volumetria_ler');
  opcoes($('vGrupo'), [['', 'Todos os grupos'], ...[...new Set(dados.empresas.map(e => e.grupo))].map(g => [g, g])], $('vGrupo').value);
  opcoes($('vEmpresa'), [['', 'Todas as empresas'], ...dados.empresas.map(e => [String(e.id), e.nome])], $('vEmpresa').value);
  opcoes($('vPessoa'), [['', 'Todas as pessoas'], ...dados.pessoas.filter(p => p.nome !== NAO).map(p => [p.nome, p.nome])], $('vPessoa').value);
  desenharVolumetria();
}

$('abaVol').onclick = () => abrirVolumetria().catch(e => { $('volumetria').textContent = e.message; });
for (const id of ['vGrupo', 'vEmpresa', 'vPessoa']) $(id).onchange = desenharVolumetria;
$('vImprimir').onclick = () => print();
$('vCsv').onclick = () => volumetria && salvarCsv('volumetria.csv', [
  ['Cliente', 'Grupo', 'Informação', ...MESES, 'Média', 'Quem faz'],
  ...clientesVolumetria().filter(c => !c.semDado).flatMap(c => [
    ['Admissões', c.adm, 'a01'], ['Rescisões', c.resc, 'a10'], ['Férias', c.fer, 'a04'], ['Colaboradores', c.col, 'a12'], ['Afastados', c.afa, 'a05'],
  ].filter(([, v, a]) => v && (!$('vPessoa').value || peso(c, a === 'a01' ? 'adm' : a === 'a10' ? 'resc' : a === 'a04' ? 'fer' : a === 'a12' ? 'col' : 'afa', $('vPessoa').value) > 0)).map(([nome, v, a]) => [c.rotulo, c.grupo, nome, ...v.map(n => n ?? ''), num(media(v)), textoQuem(c, a)]))]);
