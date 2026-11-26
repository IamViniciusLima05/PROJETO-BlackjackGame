/* BlackjackGame — sapato de 6 baralhos, banca para no 17, dobrar, dividir e blackjack 3:2 */

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const banco = {
  ler(k, padrao) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? padrao; } catch { return padrao; } },
  salvar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem storage */ } }
};
const num = (n) => n.toLocaleString('pt-BR');
const pl = (n, a, b) => `${num(n)} ${n === 1 ? a : b}`;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

const NAIPES = [['♠', false], ['♥', true], ['♦', true], ['♣', false]];
const VALORES = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const FICHAS = [[5, '#6b7280'], [10, '#2563eb'], [25, '#16a34a'], [50, '#c2410c'], [100, '#111827'], [500, '#7c3aed']];
const sortear = (n) => { const b = new Uint32Array(1); crypto.getRandomValues(b); return b[0] % n; };
function novoSapato() {
  const s = [];
  for (let d = 0; d < 6; d++) for (const [n, verm] of NAIPES) for (const v of VALORES) s.push({ v, n, verm });
  for (let i = s.length - 1; i > 0; i--) { const j = sortear(i + 1); [s[i], s[j]] = [s[j], s[i]]; }
  return s;
}
const valorCarta = (c) => (c.v === 'A' ? 11 : ['J', 'Q', 'K'].includes(c.v) ? 10 : +c.v);
function pontos(cartas) {
  let t = 0, ases = 0;
  for (const c of cartas) { t += valorCarta(c); if (c.v === 'A') ases++; }
  while (t > 21 && ases) { t -= 10; ases--; }
  return { t, mole: ases > 0 && t <= 21 }; // "mole" = tem Ás contando 11
}
const ehBJ = (cartas) => cartas.length === 2 && pontos(cartas).t === 21;

let saldo = banco.ler('bj_saldo', 1000), stats = banco.ler('bj_stats', { maos: 0, v: 0, d: 0, e: 0, bj: 0, max: 1000 });
let sapato = novoSapato(), fase = 'apostando', aposta = 0, ultimaAposta = banco.ler('bj_ultima', 0);
let banca = [], maos = [], ativa = 0, revelada = false;
const tirar = () => { if (sapato.length < 52) { sapato = novoSapato(); msg('Embaralhando…'); } return sapato.pop(); };
const salvar = () => { banco.salvar('bj_saldo', saldo); stats.max = Math.max(stats.max, saldo); banco.salvar('bj_stats', stats); };

/* ---------- Tela ---------- */
function htmlCarta(c, virada, i, nova) {
  if (virada) return `<div class="carta virada" style="animation-delay:${i * 90}ms" aria-label="Carta virada"></div>`;
  return `<div class="carta${c.verm ? ' verm' : ''}${nova ? '' : ''}" style="animation-delay:${nova ? i * 90 : 0}ms;${nova ? '' : 'animation:none'}" aria-label="${c.v} de ${c.n}"><span class="canto">${c.v}<small>${c.n}</small></span><span class="meio">${c.n}</span><span class="canto b">${c.v}<small>${c.n}</small></span></div>`;
}
let desenhadas = { banca: 0, maos: [] };
function render() {
  $('#saldo').textContent = num(saldo);
  $('#mao-banca').innerHTML = banca.map((c, i) => htmlCarta(c, i === 1 && !revelada, i, i >= desenhadas.banca)).join('');
  if (revelada && desenhadas.revelou !== true && banca.length > 1) { $('#mao-banca').children[1]?.classList.add('revelar'); desenhadas.revelou = true; }
  desenhadas.banca = banca.length;
  $('#pts-banca').textContent = !banca.length ? '' : revelada ? textoPontos(banca) : String(valorCarta(banca[0]));
  $('#maos').innerHTML = maos.map((m, k) => `
    <div class="mao-j${k === ativa && fase === 'jogando' && maos.length > 1 ? ' ativa' : ''}">
      <div class="rotulo">${maos.length > 1 ? `Mão ${k + 1}` : 'Você'} <span class="pontos">${textoPontos(m.cartas)}</span>${m.res ? `<span class="res ${m.res}">${{ ganhou: 'Ganhou', perdeu: 'Perdeu', empate: 'Empate', bj: 'Blackjack!' }[m.res]}</span>` : ''}</div>
      <div class="mao">${m.cartas.map((c, i) => htmlCarta(c, false, i, i >= (desenhadas.maos[k] || 0))).join('')}</div>
      <div class="aposta-mao">Aposta ${num(m.aposta)}${m.dobrou ? ' (dobrada)' : ''}</div>
    </div>`).join('');
  desenhadas.maos = maos.map((m) => m.cartas.length);
  $('#aposta').textContent = num(aposta);
  $('#apostar').hidden = fase !== 'apostando'; $('#jogadas').hidden = fase !== 'jogando'; $('#fim').hidden = fase !== 'fim';
  $('#dar').disabled = aposta <= 0;
  $('#repetir').disabled = !ultimaAposta || ultimaAposta > saldo + aposta;
  $$('.ficha').forEach((f) => { f.disabled = +f.dataset.v > saldo; });
  const m = maos[ativa];
  if (fase === 'jogando' && m) {
    $('#dobrar').disabled = m.cartas.length !== 2 || saldo < m.aposta;
    $('#dividir').disabled = !(m.cartas.length === 2 && valorCarta(m.cartas[0]) === valorCarta(m.cartas[1]) && saldo >= m.aposta && maos.length < 4);
  }
  const pct = stats.maos ? Math.round((stats.v / stats.maos) * 100) : 0;
  $('#stats').textContent = stats.maos ? `${pl(stats.maos, 'mão', 'mãos')} · ${pl(stats.v, 'vitória', 'vitórias')} (${pct}%) · ${pl(stats.d, 'derrota', 'derrotas')} · ${pl(stats.e, 'empate', 'empates')} · ${pl(stats.bj, 'blackjack', 'blackjacks')} · maior saldo ${num(stats.max)}` : 'Fichas de mentira — só por diversão.';
}
function textoPontos(cartas) { const p = pontos(cartas); if (ehBJ(cartas)) return '21 ★'; return p.mole && p.t < 21 ? `${p.t - 10}/${p.t}` : String(p.t); }
function msg(t, tipo = '') { const m = $('#msg'); m.textContent = t; m.className = 'msg ' + tipo; }

/* ---------- Apostas ---------- */
$('#fichas').innerHTML = FICHAS.map(([v, c]) => `<button class="ficha" data-v="${v}" style="--c:${c}" aria-label="Apostar ${v}">${v}</button>`).join('');
$('#fichas').addEventListener('click', (e) => { const f = e.target.closest('.ficha'); if (!f || fase !== 'apostando') return; const v = +f.dataset.v; if (v > saldo) return; saldo -= v; aposta += v; render(); });
$('#zerar-aposta').addEventListener('click', () => { saldo += aposta; aposta = 0; render(); });
$('#repetir').addEventListener('click', () => { saldo += aposta; aposta = 0; if (ultimaAposta <= saldo) { saldo -= ultimaAposta; aposta = ultimaAposta; } render(); });

/* ---------- Rodada ---------- */
async function dar() {
  if (aposta <= 0 || fase !== 'apostando') return;
  ultimaAposta = aposta; banco.salvar('bj_ultima', aposta);
  fase = 'jogando'; revelada = false; desenhadas = { banca: 0, maos: [] };
  maos = [{ cartas: [], aposta, dobrou: false, res: null, feita: false }]; banca = []; ativa = 0; aposta = 0; salvar();
  maos[0].cartas.push(tirar()); banca.push(tirar()); maos[0].cartas.push(tirar()); banca.push(tirar());
  msg(''); travar(true); render(); await espera(500); travar(false);
  const bjJ = ehBJ(maos[0].cartas), bjB = ehBJ(banca);
  if (bjJ || bjB) { revelada = true; return terminar(); }
  if (pontos(maos[0].cartas).t === 21) return parar();
  msg(maos.length > 1 ? '' : 'Pedir ou parar?'); render();
}
function travar(on) { $$('#jogadas button').forEach((b) => { b.dataset.trava = on ? '1' : ''; }); }
const travado = () => $('#pedir').dataset.trava === '1';
function pedir() {
  if (fase !== 'jogando' || travado()) return;
  const m = maos[ativa]; m.cartas.push(tirar()); render();
  const t = pontos(m.cartas).t;
  if (t > 21) { m.res = 'perdeu'; msg(maos.length > 1 ? `Mão ${ativa + 1} estourou!` : 'Estourou!', 'perdeu'); return proxima(); }
  if (t === 21) proxima();
}
function parar() { if (fase !== 'jogando' || travado()) return; proxima(); }
function dobrar() {
  const m = maos[ativa]; if (fase !== 'jogando' || travado() || m.cartas.length !== 2 || saldo < m.aposta) return;
  saldo -= m.aposta; m.aposta *= 2; m.dobrou = true; m.cartas.push(tirar()); salvar(); render();
  if (pontos(m.cartas).t > 21) { m.res = 'perdeu'; msg('Estourou!', 'perdeu'); }
  proxima();
}
function dividir() {
  const m = maos[ativa]; if (fase !== 'jogando' || travado() || $('#dividir').disabled) return;
  saldo -= m.aposta;
  const nova = { cartas: [m.cartas.pop()], aposta: m.aposta, dobrou: false, res: null, ases: m.cartas[0].v === 'A' };
  m.ases = nova.ases; m.cartas.push(tirar()); nova.cartas.push(tirar());
  maos.splice(ativa + 1, 0, nova); desenhadas.maos = [];
  salvar(); render();
  if (m.ases) { msg('Ases divididos recebem só uma carta'); ativa = maos.length; return jogarBanca(); }
  if (pontos(m.cartas).t === 21) proxima();
}
function proxima() {
  ativa++;
  if (ativa < maos.length) { render(); if (pontos(maos[ativa].cartas).t === 21) proxima(); return; }
  jogarBanca();
}
async function jogarBanca() {
  fase = 'banca'; revelada = true; render();
  const vivas = maos.some((m) => pontos(m.cartas).t <= 21);
  await espera(600);
  if (vivas) {
    // banca pede até 16 e para em qualquer 17 (inclusive 17 "mole")
    while (pontos(banca).t < 17) { banca.push(tirar()); render(); await espera(650); }
  }
  terminar();
}
function terminar() {
  fase = 'fim'; revelada = true;
  const pb = pontos(banca).t, bjB = ehBJ(banca);
  let ganho = 0;
  maos.forEach((m) => {
    const pj = pontos(m.cartas).t, bjJ = ehBJ(m.cartas) && maos.length === 1;
    if (pj > 21) m.res = 'perdeu';
    else if (bjJ && !bjB) { m.res = 'bj'; ganho += Math.floor(m.aposta * 2.5); stats.bj++; }
    else if (bjB && !bjJ) m.res = 'perdeu';
    else if (bjJ && bjB) { m.res = 'empate'; ganho += m.aposta; }
    else if (pb > 21 || pj > pb) { m.res = 'ganhou'; ganho += m.aposta * 2; }
    else if (pj === pb) { m.res = 'empate'; ganho += m.aposta; }
    else m.res = 'perdeu';
    stats.maos++; if (m.res === 'ganhou' || m.res === 'bj') stats.v++; else if (m.res === 'perdeu') stats.d++; else stats.e++;
  });
  const apostado = maos.reduce((s, m) => s + m.aposta, 0), liquido = ganho - apostado;
  saldo += ganho;
  if (bjB) msg('A banca tem blackjack', 'perdeu');
  else if (maos.some((m) => m.res === 'bj')) msg(`Blackjack! +${num(liquido)}`, 'ganhou');
  else if (liquido > 0) msg(`${pb > 21 ? 'A banca estourou! ' : 'Você ganhou! '}+${num(liquido)}`, 'ganhou');
  else if (liquido < 0) msg(`${pb > 21 ? 'A banca estourou, mas ' : 'A banca ganhou. '}${num(liquido)}`.replace('mas -', 'mas você perdeu -'), 'perdeu');
  else msg('Empate — aposta devolvida');
  if (saldo < FICHAS[0][0]) { saldo = 1000; setTimeout(() => msg('Sem fichas! A casa deu mais 1.000 para você 😉'), 1800); }
  salvar(); render(); $('#nova').focus();
}
function novaRodada() { fase = 'apostando'; banca = []; maos = []; ativa = 0; revelada = false; msg('Faça sua aposta'); render(); }

/* ---------- Eventos ---------- */
$('#dar').addEventListener('click', dar);
$('#pedir').addEventListener('click', pedir); $('#parar').addEventListener('click', parar);
$('#dobrar').addEventListener('click', dobrar); $('#dividir').addEventListener('click', dividir);
$('#nova').addEventListener('click', novaRodada);
document.addEventListener('keydown', (e) => {
  if ($('#ajuda').open || e.ctrlKey || e.metaKey) return;
  const k = e.key.toLowerCase();
  if (fase === 'jogando') { if (k === 'h') pedir(); else if (k === 's') parar(); else if (k === 'd') dobrar(); else if (k === 'p') dividir(); }
  else if (fase === 'fim' && k === 'enter') { e.preventDefault(); novaRodada(); }
  else if (fase === 'apostando' && k === 'enter' && aposta) { e.preventDefault(); dar(); }
});
$('#ajuda-btn').addEventListener('click', () => $('#ajuda').showModal());
let resetT;
$('#resetar').addEventListener('click', (e) => {
  const b = e.currentTarget;
  if (b.dataset.conf !== '1') { b.dataset.conf = '1'; b.textContent = 'Toque de novo para confirmar'; resetT = setTimeout(() => { b.dataset.conf = ''; b.textContent = 'Recomeçar do zero'; }, 3000); return; }
  clearTimeout(resetT); b.dataset.conf = ''; b.textContent = 'Recomeçar do zero';
  saldo = 1000; aposta = 0; stats = { maos: 0, v: 0, d: 0, e: 0, bj: 0, max: 1000 }; salvar(); $('#ajuda').close(); novaRodada();
});
addEventListener('pagehide', () => { if (fase === 'apostando' && aposta) { saldo += aposta; aposta = 0; salvar(); } });
render();
