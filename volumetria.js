'use strict';
// Volumetria e demanda (só masters). Os totais vêm do banco; o responsável é o que está na grade agora.

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const METRICAS = { fer: ['Férias', 'a04'], adm: ['Admissões', 'a01'], resc: ['Rescisões', 'a10'] };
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

// uma ficha por cliente: resumo em frase, quem faz cada atividade e os números mês a mês
function ficha(c) {
  const atividades = dados.atividades.filter(a => !a.livre);
  const linhas = [['Admissões', c.adm], ['Rescisões', c.resc], ['Férias', c.fer], ['Colaboradores', c.col], ['Afastados', c.afa]];
  const celula = v => el('td', { className: v ? 'num' : 'num zero', textContent: v === null ? '—' : num(v) });
  return el('article', { className: 'ficha' },
    el('h4', {}, c.rotulo, el('small', { textContent: c.grupo })),
    el('p', { textContent: c.semDado ? 'Sem dados nos relatórios.' :
      `Por mês, em média: ${num(media(c.adm))} admissões, ${num(media(c.resc))} rescisões e ${num(media(c.fer))} férias. Benefícios, folha e ponto: 1 vez.` }),
    el('dl', {}, ...atividades.map(a => el('div', {}, el('dt', { textContent: a.nome }), el('dd', { textContent: textoQuem(c, a.id) })))),
    ...(c.semDado ? [] : [tabelaPainel(['2026', ...MESES, 'Média'],
      linhas.filter(([, v]) => v).map(([nome, v]) => [nome, ...v.map(celula), el('td', { className: 'num media', textContent: num(media(v)) })]), ''),
      ...(c.col ? [] : [el('small', { textContent: 'Os relatórios deste cliente não trazem colaboradores nem afastados.' })])]));
}

function desenharVolumetria() {
  if ($('telaVolumetria').hidden || !volumetria) return;
  const pessoaFiltro = $('vPessoa').value;
  const [nomeMetrica, ativMetrica] = METRICAS[$('vMetrica').value];
  const campo = $('vMetrica').value;
  const atividades = DEMANDA.flatMap(d => d[1]);
  const clientes = clientesVolumetria()
    .filter(c => !pessoaFiltro || atividades.some(a => fracao(c, a, pessoaFiltro) > 0));
  const comDado = clientes.filter(c => !c.semDado);
  const pessoas = dados.pessoas.map(p => p.nome).filter(p => p !== NAO && (!pessoaFiltro || p === pessoaFiltro));
  const somaDe = f => comDado.reduce((t, c) => t + f(c), 0);
  const td = (texto, classe = 'num') => el('td', { className: classe, textContent: texto });
  const numero = (rotulo, valor, nota) => el('div', { className: 'numero' },
    el('small', { textContent: rotulo }), el('strong', { textContent: valor }), el('small', { textContent: nota }));

  // atividades nas linhas e pessoas nas colunas: cabe na tela sem rolar para o lado
  const porAtividade = DEMANDA.map(([nome, ativ, peso]) => [nome, ...pessoas.map(p => {
    const v = somaDe(c => [ativ].flat().reduce((s, a) => s + fracao(c, a, p) * peso(c), 0));
    return td(v ? num(v) : '·');
  })]);
  const volume = c => media(c.fer) + media(c.adm) + media(c.resc);
  const ordenados = [...comDado].sort((a, b) => volume(b) - volume(a)).concat(clientes.filter(c => c.semDado));

  const mensal = (titulo, linhas) => {
    const maximo = Math.max(0, ...linhas.flatMap(l => l.valores));
    return tabelaPainel([titulo, ...MESES, 'Média'], linhas.map(l => [l.nome,
      ...l.valores.map((v, i) => v === null ? td('—') : calor(v, maximo, `${l.nome}, ${MESES[i]}: ${num(v)}`)),
      td(num(media(l.valores)))]), 'Nada com esses filtros.');
  };
  const somaMes = (lista, peso) => MESES.map((_, i) => {
    const v = lista.filter(c => c[campo][i] !== null);
    return v.length ? v.reduce((t, c) => t + c[campo][i] * peso(c), 0) : null;
  });

  $('volumetria').replaceChildren(
    el('div', { className: 'numeros' },
      numero('Clientes com dados', comDado.length, `${clientes.length - comDado.length} sem dados`),
      numero('Admissões por mês', num(somaDe(c => media(c.adm))), 'média de 2026'),
      numero('Rescisões por mês', num(somaDe(c => media(c.resc))), 'média de 2026'),
      numero('Férias por mês', num(somaDe(c => media(c.fer))), 'média de 2026'),
      numero('Colaboradores', num(somaDe(c => media(c.col))), 'onde o relatório informa'),
      numero('Afastados', num(somaDe(c => media(c.afa))), 'onde o relatório informa')),

    quadro('Demanda média por mês, por quem faz', 'Quantas vezes por mês cada pessoa faz cada coisa. Atividade dividida conta pela porcentagem. Benefícios, folha e ponto contam 1 vez por cliente.',
      tabelaPainel(['Por mês', ...pessoas], porAtividade, 'Nada com esses filtros.')),

    quadro(`${nomeMetrica} mês a mês, por pessoa`, `2026. Responsável pela atividade “${atividade(ativMetrica).nome}”.`,
      mensal('Pessoa', pessoas.map(p => {
        const lista = comDado.filter(c => fracao(c, ativMetrica, p) > 0);
        return { nome: p, valores: somaMes(lista, c => fracao(c, ativMetrica, p)), qtd: lista.length };
      }).filter(l => l.qtd))),

    el('section', {}, el('h3', { textContent: 'Cliente por cliente' }),
      el('p', { textContent: 'Do maior volume para o menor. “—” = sem informação no mês. Férias com casas decimais são estimativa. Use os filtros acima para ver um cliente, grupo ou pessoa.' }),
      ...ordenados.map(ficha)));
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
for (const id of ['vGrupo', 'vEmpresa', 'vPessoa', 'vMetrica']) $(id).onchange = desenharVolumetria;
$('vImprimir').onclick = () => print();
$('vCsv').onclick = () => volumetria && salvarCsv('volumetria.csv', [
  ['Cliente', 'Grupo', 'Informação', ...MESES, 'Média', 'Quem faz'],
  ...clientesVolumetria().filter(c => !c.semDado).flatMap(c => [
    ['Admissões', c.adm, 'a01'], ['Rescisões', c.resc, 'a10'], ['Férias', c.fer, 'a04'], ['Colaboradores', c.col, 'a12'], ['Afastados', c.afa, 'a05'],
  ].filter(([, v]) => v).map(([nome, v, a]) => [c.rotulo, c.grupo, nome, ...v.map(n => n ?? ''), num(media(v)), textoQuem(c, a)]))]);
