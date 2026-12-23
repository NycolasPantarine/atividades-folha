'use strict';
// Painel (BI) dos masters. Usa os mesmos dados da grade, por isso se atualiza junto com ela.

const NAO = 'Não fazemos';
const num = v => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const pct = (parte, todo) => todo ? Math.round(100 * parte / todo) + '%' : '0%';

// "Ederson 60% / Talita 40%" -> [['Ederson', .6], ['Talita', .4]]
function partes(valor) {
  const d = /^Ederson (\d+)% \/ Talita (\d+)%$/.exec(valor);
  if (d) return [['Ederson', d[1] / 100], ['Talita', d[2] / 100]];
  return valor && valor !== NAO ? [[valor, 1]] : [];
}

// um item por empresa x atividade, já com os filtros do painel
function itensPainel() {
  const grupo = $('pGrupo').value, emp = $('pEmpresa').value, ativ = $('pAtividade').value, pessoa = $('pPessoa').value;
  return dados.empresas
    .filter(e => (!grupo || e.grupo === grupo) && (!emp || String(e.id) === emp))
    .flatMap(e => dados.atividades
      .filter(a => !a.livre && (!ativ || a.id === ativ))
      .map(a => ({ e, a, valor: valorDe(e.id, a.id), partes: partes(valorDe(e.id, a.id)) })))
    .filter(i => !pessoa || (pessoa === NAO ? i.valor === NAO : i.partes.some(([p]) => p === pessoa)));
}

function tabelaPainel(titulos, linhas, vazio) {
  const corpo = linhas.length
    ? linhas.map(l => el('tr', {}, ...l.map(c => c instanceof Node ? c : el('td', { textContent: c }))))
    : [el('tr', {}, el('td', { colSpan: titulos.length, textContent: vazio }))];
  return el('div', { className: 'quadro-rolagem' }, el('table', {},
    el('thead', {}, el('tr', {}, ...titulos.map(t => el('th', { textContent: t })))), el('tbody', {}, ...corpo)));
}

// célula de mapa de calor: um só tom, mais forte = mais atividades
function calor(valor, maximo, dica) {
  const forca = maximo ? valor / maximo : 0;
  const td = el('td', { className: 'num', textContent: valor ? num(valor) : '·', title: dica });
  if (valor) td.style.background = `rgba(230, 57, 70, ${(0.08 + 0.82 * forca).toFixed(2)})`;
  if (forca > 0.6) td.style.color = '#fff';
  return td;
}

const quadro = (titulo, ajuda, ...conteudo) => el('section', { className: 'quadro' },
  el('h3', { textContent: titulo }), el('p', { textContent: ajuda }), ...conteudo);

function desenharPainel() {
  if ($('telaPainel').hidden) return;
  const itens = itensPainel();
  const pessoaFiltro = $('pPessoa').value;
  const pessoas = dados.pessoas.map(p => p.nome).filter(p => p !== NAO && (!pessoaFiltro || p === pessoaFiltro));
  const soma = (lista, pessoa) => lista.reduce((t, i) => t + i.partes.reduce((s, [p, f]) => s + (p === pessoa ? f : 0), 0), 0);
  const empresasVistas = [...new Map(itens.map(i => [i.e.id, i.e])).values()];
  const ids = new Set(empresasVistas.map(e => e.id));
  const ativs = dados.atividades.filter(a => !a.livre && itens.some(i => i.a.id === a.id));

  const carga = pessoas.map(p => ({ p, v: soma(itens, p), n: new Set(itens.filter(i => i.partes.some(([x]) => x === p)).map(i => i.e.id)).size }))
    .sort((a, b) => b.v - a.v);
  const total = carga.reduce((t, c) => t + c.v, 0);
  const divididas = itens.filter(i => i.partes.length === 2);
  const semServico = itens.filter(i => i.valor === NAO);
  const vazios = itens.filter(i => !i.valor);

  const trocas = dados.historico.filter(h => h.tipo === 'alteracao' && sobrescreveu(h) && ids.has(h.empresa_id) &&
    (!$('pAtividade').value || h.atividade_id === $('pAtividade').value) &&
    (!pessoaFiltro || [nomeDe(h.feito_por), nomeDe(h.autor_anterior)].includes(pessoaFiltro) ||
      [h.valor_anterior, h.valor_novo].some(v => partes(v || '').some(([p]) => p === pessoaFiltro))))
    .slice().reverse();
  const observacoes = empresasVistas.map(e => ({ e, r: dados.respostas.get(e.id + '|a13') })).filter(o => o.r?.valor);

  const numero = (rotulo, valor, nota) => el('div', { className: 'numero' },
    el('small', { textContent: rotulo }), el('strong', { textContent: valor }), el('small', { textContent: nota }));
  const maior = Math.max(...carga.map(c => c.v), 0);
  const maxAtiv = Math.max(0, ...ativs.flatMap(a => pessoas.map(p => soma(itens.filter(i => i.a.id === a.id), p))));
  const maxEmp = Math.max(0, ...empresasVistas.flatMap(e => pessoas.map(p => soma(itens.filter(i => i.e.id === e.id), p))));
  const matriz = (titulo, linhas, filtro, rotulo, maximo) => tabelaPainel([titulo, ...pessoas, NAO],
    linhas.map(x => {
      const lista = itens.filter(i => filtro(i, x));
      return [rotulo(x), ...pessoas.map(p => calor(soma(lista, p), maximo, `${p}: ${num(soma(lista, p))} de ${lista.length}`)),
        el('td', { className: 'num', textContent: lista.filter(i => i.valor === NAO).length || '·' })];
    }), 'Nada com esses filtros.');

  $('painel').replaceChildren(
    el('div', { className: 'numeros' },
      numero('Empresas', empresasVistas.length, `${new Set(empresasVistas.map(e => e.grupo)).size} grupos`),
      numero('Atividades definidas', itens.length - vazios.length, `de ${itens.length} campos`),
      numero('Não fazemos', semServico.length, pct(semServico.length, itens.length)),
      numero('Divididas Ederson/Talita', divididas.length, pct(divididas.length, itens.length)),
      numero('Alterações do que outro preencheu', trocas.length, 'no histórico'),
      numero('Observações', observacoes.length, 'empresas')),

    quadro('Carga por pessoa', 'Quantidade de atividades. Uma atividade dividida conta pela porcentagem (60% = 0,6).',
      el('div', { className: 'barras' }, ...carga.flatMap(c => {
        const barra = el('i');
        barra.style.width = (maior ? 100 * c.v / maior : 0) + '%';
        return [el('span', { textContent: c.p }), el('div', { title: `${c.p}: ${num(c.v)} atividades em ${c.n} empresas` }, barra),
          el('span', { textContent: `${num(c.v)} · ${pct(c.v, total)} · ${c.n} empresas` })];
      }))),

    quadro('Quem faz cada atividade', 'Número de empresas por atividade e pessoa.',
      matriz('Atividade', ativs, (i, a) => i.a.id === a.id, a => a.nome, maxAtiv)),

    quadro('Quem atende cada empresa', 'Número de atividades de cada pessoa na empresa.',
      matriz('Empresa', empresasVistas, (i, e) => i.e.id === e.id, e => `${e.nome} (${e.grupo})`, maxEmp)),

    quadro('Detalhe: quem faz o quê', 'Uma linha por empresa e atividade.',
      tabelaPainel(['Grupo', 'Empresa', 'Atividade', 'Responsável'],
        itens.map(i => [i.e.grupo, i.e.nome, i.a.nome, i.valor || '(vazio)']), 'Nada com esses filtros.')),

    quadro('Divisões Ederson/Talita', 'Porcentagem de cada um.',
      tabelaPainel(['Empresa', 'Atividade', 'Ederson', 'Talita'],
        divididas.map(i => [i.e.nome, i.a.nome, ...i.partes.map(([, f]) => Math.round(f * 100) + '%')]), 'Nenhuma divisão.')),

    quadro('Alterações', 'Quando uma pessoa mudou o que outra tinha preenchido.',
      tabelaPainel(['Quando', 'Empresa', 'Atividade', 'Antes', 'Preenchido por', 'Depois', 'Alterado por'],
        trocas.map(h => [quando(h.feito_em), empresa(h.empresa_id).nome, atividade(h.atividade_id).nome,
          h.valor_anterior || '(vazio)', nomeDe(h.autor_anterior), h.valor_novo || '(vazio)', nomeDe(h.feito_por)]),
        'Nenhuma alteração.')),

    quadro('Observações', 'Texto escrito em cada empresa. Mostra todas as das empresas filtradas.',
      tabelaPainel(['Grupo', 'Empresa', 'Observação', 'Escrita por'],
        observacoes.map(o => [o.e.grupo, o.e.nome, el('td', { className: 'longo', textContent: o.r.valor }), nomeDe(o.r.atualizado_por)]),
        'Nenhuma observação.')));
}

function opcoesPainel() {
  opcoes($('pGrupo'), [['', 'Todos os grupos'], ...[...new Set(dados.empresas.map(e => e.grupo))].map(g => [g, g])], $('pGrupo').value);
  opcoes($('pEmpresa'), [['', 'Todas as empresas'], ...dados.empresas.map(e => [String(e.id), e.nome])], $('pEmpresa').value);
  opcoes($('pAtividade'), [['', 'Todas as atividades'], ...dados.atividades.filter(a => !a.livre).map(a => [a.id, a.nome])], $('pAtividade').value);
  opcoes($('pPessoa'), [['', 'Todas as pessoas'], ...dados.pessoas.map(p => [p.nome, p.nome])], $('pPessoa').value);
}

for (const id of ['pGrupo', 'pEmpresa', 'pAtividade', 'pPessoa']) $(id).onchange = desenharPainel;
$('pImprimir').onclick = () => print();
$('pCsv').onclick = () => salvarCsv('painel-quem-faz-o-que.csv', [
  ['Grupo', 'Empresa', 'Atividade', 'Responsável', 'Ederson %', 'Talita %', 'Observação da empresa'],
  ...itensPainel().map(i => {
    const parte = nome => { const f = i.partes.find(([p]) => p === nome)?.[1]; return f ? Math.round(f * 100) : ''; };
    return [i.e.grupo, i.e.nome, i.a.nome, i.valor, parte('Ederson'), parte('Talita'), valorDe(i.e.id, 'a13')];
  })]);
