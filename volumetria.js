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
  ['Folha (colaboradores)', 'a12', c => media(c.col)], ['Ponto (colaboradores)', 'a09', c => media(c.col)],
];

function clientesVolumetria() {
  const grupo = $('vGrupo').value, emp = $('vEmpresa').value;
  const linhas = volumetria.map(v => {
    const e = v.empresa_id ? empresa(v.empresa_id) : null;
    return { ...v, e, rotulo: e ? e.nome : v.nome, grupo: e ? e.grupo : 'Fora do formulário' };
  });
  // empresas do formulário que não aparecem em nenhum relatório
  for (const e of dados.empresas) {
    if (!linhas.some(l => l.e?.id === e.id)) linhas.push({ e, rotulo: e.nome, grupo: e.grupo, semDado: true });
  }
  return linhas.filter(l => (!grupo || l.grupo === grupo) && (!emp || String(l.e?.id) === emp));
}

// quem responde pela atividade naquele cliente: [[pessoa, fração]]
const quemFaz = (c, a) => c.e ? partes(valorDe(c.e.id, a)) : [['Fora do formulário', 1]];
const textoQuem = (c, a) => {
  if (!c.e) return '—';
  const v = valorDe(c.e.id, a);
  return v || '(vazio)';
};
const fracao = (c, a, pessoa) => quemFaz(c, a).reduce((s, [p, f]) => s + (p === pessoa ? f : 0), 0);

function desenharVolumetria() {
  if ($('telaVolumetria').hidden || !volumetria) return;
  const pessoaFiltro = $('vPessoa').value;
  const [nomeMetrica, ativMetrica] = METRICAS[$('vMetrica').value];
  const campo = $('vMetrica').value;
  const atividades = DEMANDA.flatMap(d => d[1]);
  const clientes = clientesVolumetria()
    .filter(c => !pessoaFiltro || atividades.some(a => fracao(c, a, pessoaFiltro) > 0));
  const comDado = clientes.filter(c => !c.semDado);
  const pessoas = [...dados.pessoas.map(p => p.nome).filter(p => p !== NAO), 'Fora do formulário']
    .filter(p => !pessoaFiltro || p === pessoaFiltro);
  const somaDe = f => comDado.reduce((t, c) => t + f(c), 0);
  const td = (texto, classe = 'num') => el('td', { className: classe, textContent: texto });
  const numero = (rotulo, valor, nota) => el('div', { className: 'numero' },
    el('small', { textContent: rotulo }), el('strong', { textContent: valor }), el('small', { textContent: nota }));

  const porPessoa = pessoas.map(p => [p, ...DEMANDA.map(([, ativ, peso]) => {
    const v = somaDe(c => [ativ].flat().reduce((s, a) => s + fracao(c, a, p) * peso(c), 0));
    return td(v ? num(v) : '·');
  })]).filter(l => l.slice(1).some(c => c.textContent !== '·'));

  const porCliente = [...comDado].sort((a, b) => media(b.fer) + media(b.adm) + media(b.resc) - media(a.fer) - media(a.adm) - media(a.resc))
    .concat(clientes.filter(c => c.semDado))
    .map(c => [c.rotulo, c.grupo,
      ...[c.col, c.adm, c.resc, c.fer, c.afa].map(v => td(c.semDado ? 'sem dados' : temDado(v))),
      textoQuem(c, 'a01'), textoQuem(c, 'a10'), textoQuem(c, 'a04'), textoQuem(c, 'a12'),
      textoQuem(c, 'a06'), textoQuem(c, 'a07'), textoQuem(c, 'a08')]);

  const mensal = (titulo, linhas) => {
    const maximo = Math.max(0, ...linhas.flatMap(l => l.valores));
    return tabelaPainel([titulo, ...MESES, 'Média'], linhas.map(l => {
      return [l.nome, ...l.valores.map((v, i) => v === null ? td('—') : calor(v, maximo, `${l.nome}, ${MESES[i]}: ${num(v)}`)), td(num(media(l.valores)))];
    }), 'Nada com esses filtros.');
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
      numero('Colaboradores', num(somaDe(c => media(c.col))), 'só clientes fora do Domínio'),
      numero('Afastados', num(somaDe(c => media(c.afa))), 'só clientes fora do Domínio')),

    quadro('Demanda média por mês, por quem faz', 'Volume dos clientes de cada pessoa. Atividade dividida conta pela porcentagem. Benefício conta 1 entrega por cliente, por mês.',
      tabelaPainel(['Pessoa', ...DEMANDA.map(d => d[0])], porPessoa, 'Nada com esses filtros.')),

    quadro('Média por mês, por cliente', '“—” = o relatório desse sistema não traz a informação.',
      tabelaPainel(['Cliente', 'Grupo', 'Colaboradores', 'Admissões', 'Rescisões', 'Férias', 'Afastados',
        'Admissão: quem faz', 'Rescisão: quem faz', 'Férias: quem faz', 'Folha: quem faz', 'VT: quem faz', 'VR: quem faz', 'Outros benef.: quem faz'],
      porCliente, 'Nada com esses filtros.')),

    quadro(`${nomeMetrica} mês a mês, por quem faz`, `2026. Responsável pela atividade “${atividade(ativMetrica).nome}”.`,
      mensal('Pessoa', pessoas.map(p => {
        const lista = comDado.filter(c => fracao(c, ativMetrica, p) > 0);
        return { nome: p, valores: somaMes(lista, c => fracao(c, ativMetrica, p)), qtd: lista.length };
      }).filter(l => l.qtd))),

    quadro(`${nomeMetrica} mês a mês, por cliente`, '2026.',
      mensal('Cliente', [...comDado].sort((a, b) => media(b[campo]) - media(a[campo]))
        .map(c => ({ nome: `${c.rotulo} · ${textoQuem(c, ativMetrica)}`, valores: c[campo] })))));
}

async function abrirVolumetria() {
  mostrarAba('vol');
  if (!volumetria) $('volumetria').textContent = 'Carregando…';
  volumetria = await rpc('atv_volumetria_ler');
  opcoes($('vGrupo'), [['', 'Todos os grupos'], ...[...new Set(dados.empresas.map(e => e.grupo))].map(g => [g, g]), ['Fora do formulário', 'Fora do formulário']], $('vGrupo').value);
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
