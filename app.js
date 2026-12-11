// ============================================================
// CONFIGURAÇÃO — substitua com suas credenciais do Supabase
// ============================================================
const SUPABASE_URL = 'https://ghioifouqhrcrskkhywz.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdoaW9pZm91cWhyY3Jza2toeXd6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM0MzA5OTQsImV4cCI6MjA4OTAwNjk5NH0.npZ-CBnrzl88NSCUy1th1Akij5WjTRoURPMGqexAW2s';
// ============================================================

// ⚠️ ADMINISTRADOR — troque pelo e-mail da conta que poderá gerenciar usuários.
// (O mesmo e-mail deve estar na Edge Function `admin-usuarios`.)
const ADMIN_EMAIL = 'williancarlos97@gmail.com';

const { createClient } = supabase;
const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

let funcionarios = [];
let todosRecibos = [];
let todosCadastros = [];
let currentUser = null;
let setoresLista = [];
const SETORES_PADRAO = ['VENDAS','RECEPÇÃO','REFILIAÇÃO','RETENÇÃO','ADIMPLENCIA','HOMOLOGAÇÃO','PARCERIAS','COORDENADORES','LIDERES','GERENTE'];

async function login() {
  const email = document.getElementById('auth-email').value.trim();
  const pass = document.getElementById('auth-password').value;
  document.getElementById('auth-error').textContent = '';
  const { data, error } = await sb.auth.signInWithPassword({ email, password: pass });
  if (error) { document.getElementById('auth-error').textContent = 'E-mail ou senha incorretos.'; return; }
  currentUser = data.user; iniciarApp();
}
async function logout() {
  await sb.auth.signOut();
  // Sai da tela de usuários e limpa os dados antes de trocar de conta
  if (document.getElementById('page-usuarios').classList.contains('active')) showPage('dashboard', document.querySelector('.nav-item'));
  _usuariosLista = [];
  const uc = document.getElementById('usuarios-content'); if (uc) uc.innerHTML = '';
  const nu = document.getElementById('nav-usuarios'); if (nu) nu.style.display = 'none';
  document.getElementById('app-screen').style.display='none';
  document.getElementById('auth-screen').style.display='flex';
}
async function checkSession() { const { data } = await sb.auth.getSession(); if (data.session) { currentUser = data.session.user; iniciarApp(); } }
function iniciarApp() {
  const email = currentUser.email;
  document.getElementById('user-initials').textContent = email.substring(0,2).toUpperCase();
  document.getElementById('user-name-display').textContent = email.split('@')[0];
  const roleEl = document.getElementById('user-role-display'); if (roleEl) roleEl.textContent = isAdmin() ? 'Administrador' : 'Colaborador';
  document.getElementById('auth-screen').style.display = 'none';
  document.getElementById('app-screen').style.display = 'block';
  // Menu "⚙ Usuários" visível apenas para o administrador
  const navUsuarios = document.getElementById('nav-usuarios');
  if (navUsuarios) navUsuarios.style.display = isAdmin() ? '' : 'none';
  carregarSetores(); carregarDashboard(); carregarHistorico(); carregarCadastros();
}

function showPage(id, el) {
  if (id === 'usuarios' && !isAdmin()) return; // proteção extra no front (a segurança real está na Edge Function)
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById('page-' + id).classList.add('active');
  if (el) el.classList.add('active');
  if (id === 'historico') carregarHistorico();
  if (id === 'dashboard') carregarDashboard();
  if (id === 'funcionarios') carregarCadastros();
  if (id === 'usuarios') carregarUsuarios();
  if (id === 'novo') {
    funcionarios = [];
    renderFuncs();
    carregarFuncDoSetor();
  }
}

// ============================================================
// SETORES (dinâmicos — tabela `setores` no Supabase)
// ============================================================
function _escHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

async function carregarSetores() {
  const { data, error } = await sb.from('setores').select('*').order('nome');
  if (error) {
    console.error('Erro ao carregar setores:', error);
    toast('Não foi possível carregar os setores. Verifique se a tabela "setores" foi criada.', true);
    // Fallback: mantém a lista anterior ou usa os setores padrão (somente leitura)
    if (!setoresLista.length) setoresLista = SETORES_PADRAO.map(nome => ({ id: null, nome }));
  } else {
    setoresLista = data || [];
  }
  atualizarSelectsSetores();
  renderListaSetores();
}

function atualizarSelectsSetores() {
  const opts = setoresLista.map(s => '<option value="' + _escHtml(s.nome) + '">' + _escHtml(s.nome) + '</option>').join('');
  const cfg = [
    { id: 'm-setor', todos: false },
    { id: 'f-setor', todos: false },
    { id: 'fc-setor', todos: true },
    { id: 'hist-setor', todos: true }
  ];
  let fSetorMudou = false;
  cfg.forEach(c => {
    const el = document.getElementById(c.id);
    if (!el) return;
    const anterior = el.value;
    el.innerHTML = (c.todos ? '<option value="">Todos os setores</option>' : '') + opts;
    const existe = Array.from(el.options).some(o => o.value === anterior);
    if (existe) el.value = anterior;
    else if (!c.todos && el.options.length) el.selectedIndex = 0;
    if (c.id === 'f-setor' && el.value !== anterior) fSetorMudou = true;
  });
  // Mantém as listas dependentes coerentes com o novo valor dos selects
  if (fSetorMudou) carregarFuncDoSetor();
  if (document.getElementById('fc-busca')) filtrarCadastros();
  if (document.getElementById('hist-busca') && todosRecibos.length) filtrarHistorico();
}

function renderListaSetores() {
  const el = document.getElementById('setores-lista');
  const qtd = document.getElementById('s-qtd');
  if (qtd) qtd.textContent = setoresLista.length;
  if (!el) return;
  if (!setoresLista.length) { el.innerHTML = '<div class="setores-vazio">Nenhum setor cadastrado.</div>'; return; }
  el.innerHTML = setoresLista.map(s =>
    '<div class="setor-item"><span class="setor-nome">' + _escHtml(s.nome) + '</span>' +
    (s.id != null
      ? '<button class="btn btn-danger btn-sm" onclick="excluirSetor(' + Number(s.id) + ')">Excluir</button>'
      : '') +
    '</div>'
  ).join('');
}

function abrirModalSetores() {
  document.getElementById('s-nome').value = '';
  document.getElementById('s-erro').textContent = '';
  renderListaSetores();
  document.getElementById('modal-setores').classList.add('open');
  setTimeout(() => document.getElementById('s-nome').focus(), 50);
}
function fecharModalSetores() { document.getElementById('modal-setores').classList.remove('open'); }

async function salvarSetor() {
  const input = document.getElementById('s-nome');
  const erro = document.getElementById('s-erro');
  const nome = input.value.trim().replace(/\s+/g, ' ').toUpperCase();
  erro.textContent = '';
  if (!nome) { erro.textContent = 'Digite o nome do setor.'; return; }
  if (setoresLista.some(s => s.nome === nome)) { erro.textContent = 'Este setor já existe.'; return; }
  const btn = document.getElementById('s-btn-add');
  btn.disabled = true;
  const { error } = await sb.from('setores').insert({ nome });
  btn.disabled = false;
  if (error) {
    erro.textContent = error.code === '23505' ? 'Este setor já existe.' : 'Erro: ' + error.message;
    return;
  }
  input.value = '';
  toast('Setor "' + nome + '" criado!');
  await carregarSetores();
  input.focus();
}

async function excluirSetor(id) {
  const setor = setoresLista.find(s => s.id === id);
  if (!setor) return;
  // Bloqueia exclusão se houver funcionários cadastrados no setor
  const { count, error: errCount } = await sb.from('funcionarios_cadastro')
    .select('id', { count: 'exact', head: true }).eq('setor', setor.nome);
  if (errCount) { toast('Erro ao verificar o setor: ' + errCount.message, true); return; }
  if (count > 0) {
    toast('O setor "' + setor.nome + '" possui ' + count + ' funcionário(s) cadastrado(s). Mova ou exclua-os antes.', true);
    return;
  }
  confirmar('Excluir setor', 'Deseja excluir o setor "' + setor.nome + '"? Recibos já gerados nesse setor continuam no histórico.', async () => {
    const { data, error } = await sb.from('setores').delete().eq('id', id).select();
    if (error || !data || !data.length) {
      console.error('Erro ao excluir setor:', error);
      toast('Não foi possível excluir o setor' + (error ? ': ' + error.message : ' (verifique as políticas RLS de DELETE).'), true);
      return;
    }
    toast('Setor removido.');
    await carregarSetores();
  });
}

function abrirModal(func) {
  document.getElementById('m-nome').value = func ? func.nome : '';
  document.getElementById('m-cpf').value = func ? func.cpf : '';
  const _selSetor = document.getElementById('m-setor');
  _selSetor.value = func ? func.setor : (setoresLista[0] ? setoresLista[0].nome : '');
  document.getElementById('m-erro').textContent = '';
  document.getElementById('modal-func').dataset.editId = func ? func.id : '';
  document.getElementById('modal-func').classList.add('open');
}
function abrirModalEnc(enc) { abrirModal(JSON.parse(decodeURIComponent(enc))); }
function fecharModal() { document.getElementById('modal-func').classList.remove('open'); }

async function salvarFuncionarioCadastro() {
  const nome = document.getElementById('m-nome').value.trim().toUpperCase();
  const cpf = document.getElementById('m-cpf').value.trim();
  const setor = document.getElementById('m-setor').value;
  if (!nome || !cpf) { document.getElementById('m-erro').textContent = 'Preencha todos os campos.'; return; }
  const editId = document.getElementById('modal-func').dataset.editId;
  let error;
  if (editId) {
    ({ error } = await sb.from('funcionarios_cadastro').update({ nome, cpf, setor }).eq('id', editId));
  } else {
    ({ error } = await sb.from('funcionarios_cadastro').insert({ nome, cpf, setor, criado_por: currentUser.email }));
  }
  if (error) { document.getElementById('m-erro').textContent = 'Erro: ' + error.message; return; }
  fecharModal(); toast(editId ? 'Funcionario atualizado!' : 'Funcionario cadastrado!');
  await carregarCadastros();
  // Recarrega funcionários do setor para o select do Novo Recibo refletir imediatamente
  const selEl = document.getElementById('f-setor');
  if (selEl) {
    const setor = selEl.value;
    if (setor) {
      const { data } = await sb.from('funcionarios_cadastro').select('*').eq('setor', setor).order('nome');
      cadastrosDoSetor = data || [];
      atualizarSelectFunc();
    }
  }
}

async function excluirFuncionario(id) {
  if (!confirm('Excluir este funcionario do cadastro?')) return;
  try {
    const { error } = await sb.from('funcionarios_cadastro').delete().eq('id', id);
    if (error) {
      console.error('Erro excluir funcionario (SDK):', error);
      const session = await sb.auth.getSession();
      const token = session?.data?.session?.access_token;
      if (!token) { toast('Sessão expirada.', true); return; }
      const resp = await fetch(
        `${SUPABASE_URL}/rest/v1/funcionarios_cadastro?id=eq.${id}`,
        {
          method: 'DELETE',
          headers: {
            'apikey': SUPABASE_KEY,
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=minimal'
          }
        }
      );
      if (!resp.ok) {
        toast('Erro ao excluir funcionário: ' + resp.status, true);
        return;
      }
    }
    toast('Funcionario removido.');
    await carregarCadastros();
    const selEl = document.getElementById('f-setor');
    if (selEl) {
      const setor = selEl.value;
      if (setor) {
        const { data } = await sb.from('funcionarios_cadastro').select('*').eq('setor', setor).order('nome');
        cadastrosDoSetor = data || [];
        atualizarSelectFunc();
      }
    }
  } catch(e) {
    console.error('Erro excluir funcionario:', e);
    toast('Erro inesperado ao excluir.', true);
  }
}

async function carregarCadastros() {
  document.getElementById('cadastros-content').innerHTML = '<div class="loading"><div class="spinner"></div> Carregando...</div>';
  const { data } = await sb.from('funcionarios_cadastro').select('*').order('nome');
  todosCadastros = data || []; filtrarCadastros();
}
function filtrarCadastros() {
  const busca = document.getElementById('fc-busca').value.toLowerCase();
  const setor = document.getElementById('fc-setor').value;
  renderCadastros(todosCadastros.filter(f => (!busca || f.nome.toLowerCase().includes(busca) || f.cpf.includes(busca)) && (!setor || f.setor === setor)));
}
function renderCadastros(lista) {
  const el = document.getElementById('cadastros-content');
  if (lista.length === 0) { el.innerHTML = '<div class="empty-state"><div class="icon">&#9673;</div><p>Nenhum funcionario cadastrado ainda.<br>Clique em "+ Novo funcionario" para comecar.</p></div>'; return; }
  el.innerHTML = '<table class="hist-table"><thead><tr><th>Nome</th><th>CPF</th><th>Setor</th><th>Acoes</th></tr></thead><tbody>' +
    lista.map(f => {
    const enc = encodeURIComponent(JSON.stringify(f));
    return '<tr><td>' + f.nome + '</td><td style="color:var(--text3)">' + f.cpf + '</td><td><span class="badge-setor">' + f.setor + '</span></td><td><div class="action-btns"><button class="btn btn-outline btn-sm" onclick="abrirModalEnc(\'' + enc + '\')">Editar</button><button class="btn btn-danger btn-sm" onclick="excluirFuncionario(' + f.id + ')">Excluir</button></div></td></tr>';
  }).join('') +
    '</tbody></table>';
}

let cadastrosDoSetor = [];

async function carregarFuncDoSetor() {
  const selEl = document.getElementById('f-setor');
  if (!selEl) return;
  const setor = selEl.value;
  if (!setor) return;
  // NÃO limpa funcionários já adicionados de outros setores
  renderFuncs();
  const loading = document.getElementById('func-loading');
  if (loading) loading.style.display = 'flex';
  const { data } = await sb.from('funcionarios_cadastro').select('*').eq('setor', setor).order('nome');
  if (loading) loading.style.display = 'none';
  cadastrosDoSetor = data || [];
  console.log('Setor:', setor, '| Encontrados:', cadastrosDoSetor.length);
  filtrarListaFunc();
}

function filtrarSelectFunc() { filtrarListaFunc(); } // compat

function atualizarSelectFunc() { filtrarListaFunc(); } // compat

function abrirListaFunc() {
  filtrarListaFunc();
  const lista = document.getElementById('func-busca-lista');
  if (lista) lista.classList.add('open');
}

function fecharListaFunc() {
  const lista = document.getElementById('func-busca-lista');
  if (lista) lista.classList.remove('open');
}

function filtrarListaFunc() {
  const busca = ((document.getElementById('f-func-busca') || {}).value || '').toLowerCase();
  const lista = document.getElementById('func-busca-lista');
  if (!lista) return;
  const jaAdicionados = new Set(funcionarios.map(f => f.cpf));
  const filtrados = cadastrosDoSetor.filter(f =>
    !busca || f.nome.toLowerCase().includes(busca) || (f.cpf||'').includes(busca)
  );
  if (filtrados.length === 0) {
    lista.innerHTML = '<div class="func-busca-vazio">Nenhum funcionário encontrado</div>';
  } else {
    lista.innerHTML = filtrados.map(f => {
      const adicionado = jaAdicionados.has(f.cpf);
      return `<div class="func-busca-item${adicionado ? ' ja-adicionado' : ''}" data-cpf="${f.cpf}">
        <span>${f.nome}${adicionado ? ' <em style=\'font-size:11px;color:var(--accent)\'>já adicionado</em>' : ''}</span>
        <span class="cpf-hint">${f.cpf}</span>
      </div>`;
    }).join('');
    lista.querySelectorAll('.func-busca-item:not(.ja-adicionado)').forEach(item => {
      item.addEventListener('mousedown', function() {
        const cpf = this.getAttribute('data-cpf');
        const cadastro = cadastrosDoSetor.find(f => f.cpf === cpf);
        if (cadastro) {
          funcionarios.push({ nome: cadastro.nome, cpf: cadastro.cpf, setor: cadastro.setor, valor: '' });
          document.getElementById('f-func-busca').value = '';
          fecharListaFunc();
          renderFuncs();
          setTimeout(() => {
            const inputs = document.querySelectorAll('#func-body .valor-input');
            if (inputs.length) inputs[inputs.length - 1].focus();
          }, 80);
        }
      });
    });
  }
}

function adicionarFuncSelecionado() {
  // mantido por compatibilidade — a adição agora é feita pelo dropdown
}

function removeFunc(i) {
  funcionarios.splice(i, 1);
  filtrarListaFunc();
  renderFuncs();
}

function renderFuncs() {
  const tbody = document.getElementById('func-body');
  const empty = document.getElementById('func-empty');
  const table = document.getElementById('func-table-el');
  if (!tbody) return;
  tbody.innerHTML = '';
  if (funcionarios.length === 0) {
    if (table) table.style.display = 'none';
    if (empty) empty.style.display = 'block';
    atualizarPreview();
    return;
  }
  if (table) table.style.display = 'table';
  if (empty) empty.style.display = 'none';
  funcionarios.forEach((f, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML =
      '<td style="font-weight:500">' + f.nome + '</td>' +
      '<td style="color:var(--text3);font-size:12px">' + f.cpf + '</td>' +
      '<td><input class="valor-input" type="text" inputmode="numeric" autocomplete="off" placeholder="0,00"/></td>' +
      '<td><button class="btn btn-danger btn-sm" onclick="removeFunc(' + i + ')">✕</button></td>';
    const inp = tr.querySelector('.valor-input');
    inp.value = f.valor ? mascararMoeda(f.valor) : '';
    f.valor = inp.value;
    aplicarMascaraValor(inp, i);
    tbody.appendChild(tr);
  });
  atualizarPreview();
}

// ============================================================
// TOAST
// ============================================================
function toast(msg, isError) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'toast' + (isError ? ' error' : '');
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2800);
}

// ============================================================
// MOEDA (BRL) — parse, formatação e máscara de input
// ============================================================
const VALOR_MAX_CENTAVOS = 99999999; // R$ 999.999,99 (limite suportado pelo "valor por extenso")
const _fmtMoedaBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const _fmtDecimalBR = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Converte qualquer representação de valor em número JS (ex.: "1.500,50" -> 1500.5).
 * Aceita: number, "1.500,50", "1500,50", "1500.50", "R$ 1.500,50", "1.500", "" etc.
 * Nunca retorna NaN (valor inválido => 0). Resultado arredondado a 2 casas.
 */
function parseMoedaBR(valorStr) {
  if (valorStr === null || valorStr === undefined) return 0;
  if (typeof valorStr === 'number') {
    return isFinite(valorStr) ? Math.round(valorStr * 100) / 100 : 0;
  }
  let s = String(valorStr).replace(/[^\d.,-]/g, '');
  const negativo = s.charAt(0) === '-';
  s = s.replace(/-/g, '');
  if (!s) return 0;

  const temVirgula = s.indexOf(',') !== -1;
  const temPonto = s.indexOf('.') !== -1;

  if (temVirgula && temPonto) {
    // O último separador é o decimal; o outro é separador de milhar
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (temVirgula) {
    // vírgula é decimal (vírgulas extras anteriores são ignoradas)
    s = s.replace(/,(?=.*,)/g, '').replace(',', '.');
  } else if (temPonto) {
    if (/^\d{1,3}(\.\d{3})+$/.test(s) && !/^0\./.test(s)) {
      s = s.replace(/\./g, '');                       // "1.500" / "1.500.000" => milhar (padrão BR)
    } else {
      s = s.replace(/\.(?=.*\.)/g, '');               // "1500.50" => decimal
    }
  }

  const n = parseFloat(s);
  if (isNaN(n)) return 0;
  return Math.round((negativo ? -n : n) * 100) / 100;
}

/** Formata como moeda BR: 1500.5 -> "R$ 1.500,50" (usa espaço comum, seguro para o jsPDF). */
function formatarMoedaBR(valor) {
  return _fmtMoedaBRL.format(parseMoedaBR(valor)).replace(/[  ]/g, ' ');
}

/** Formata só o número no padrão BR, sem "R$": 1500.5 -> "1.500,50" ('' se <= 0). */
function formatarNumeroInputBR(valor) {
  const n = parseMoedaBR(valor);
  return n > 0 ? _fmtDecimalBR.format(n) : '';
}

/** Máscara "por centavos" para digitação: "150050" -> "1.500,50". */
function mascararMoeda(texto) {
  let digitos = String(texto).replace(/\D/g, '').replace(/^0+/, '');
  if (!digitos) return '';
  let centavos = parseInt(digitos, 10);
  if (centavos > VALOR_MAX_CENTAVOS) centavos = parseInt(digitos.slice(0, 8), 10); // ignora dígito excedente
  return _fmtDecimalBR.format(centavos / 100);
}

/** Liga a máscara de moeda (digitar, colar, soltar) a um <input> da tabela de funcionários. */
function aplicarMascaraValor(input, i) {
  const atualizar = (novoTexto) => {
    input.value = novoTexto;
    try { input.setSelectionRange(novoTexto.length, novoTexto.length); } catch (e) {}
    if (funcionarios[i]) funcionarios[i].valor = novoTexto;
    input.classList.remove('invalid');
    atualizarPreview();
  };
  input.addEventListener('input', () => atualizar(mascararMoeda(input.value)));
  input.addEventListener('paste', (e) => {
    e.preventDefault();
    const txt = (e.clipboardData || window.clipboardData).getData('text');
    const n = parseMoedaBR(txt); // aceita "1.500,50", "1500,50", "1500.50", "R$ 1.500,50"
    if (n * 100 > VALOR_MAX_CENTAVOS) { toast('Valor máximo: R$ 999.999,99', true); return; }
    atualizar(formatarNumeroInputBR(n));
  });
}

// ============================================================
// EXTENSO DE VALORES
// ============================================================
function valorPorExtenso(valorStr) { // ex.: valorPorExtenso(1500.5)
  const num = parseMoedaBR(valorStr); // recebe número limpo (1500.5); strings BR também são aceitas
  if (num <= 0) return '';

  // Arrays para números por extenso
  const unidades = ['', 'UM', 'DOIS', 'TRÊS', 'QUATRO', 'CINCO', 'SEIS', 'SETE', 'OITO', 'NOVE',
    'DEZ', 'ONZE', 'DOZE', 'TREZE', 'QUATORZE', 'QUINZE', 'DEZESSEIS', 'DEZESSETE', 'DEZOITO', 'DEZENOVE'];
  const dezenas = ['', '', 'VINTE', 'TRINTA', 'QUARENTA', 'CINQUENTA', 'SESSENTA', 'SETENTA', 'OITENTA', 'NOVENTA'];
  const centenas = ['', 'CENTO', 'DUZENTOS', 'TREZENTOS', 'QUATROCENTOS', 'QUINHENTOS', 'SEISCENTOS', 'SETECENTOS', 'OITOCENTOS', 'NOVECENTOS'];

  function grupos(n) {
    if (n === 0) return '';
    if (n === 100) return 'CEM';
    let r = '';
    const c = Math.floor(n / 100);
    const d = n % 100;
    if (c > 0) r += centenas[c];
    if (c > 0 && d > 0) r += ' E ';
    if (d > 0 && d < 20) r += unidades[d];
    else if (d >= 20) {
      r += dezenas[Math.floor(d / 10)];
      if (d % 10 > 0) r += ' E ' + unidades[d % 10];
    }
    return r;
  }

  // Separa parte inteira e centavos
  const valorStrNum = num.toFixed(2);
  const partes = valorStrNum.split('.');
  const inteiro = parseInt(partes[0]);
  const centavos = parseInt(partes[1]);

  let resultado = '';

  // --- Parte inteira ---
  if (inteiro > 0) {
    const milhares = Math.floor(inteiro / 1000);
    const resto = inteiro % 1000;
    if (milhares > 0) {
      resultado += grupos(milhares) + ' MIL';
      if (resto > 0) resultado += ' E ';
    }
    if (resto > 0) resultado += grupos(resto);
    resultado += inteiro === 1 ? ' REAL' : ' REAIS';
  } else {
    resultado = 'ZERO REAIS';
  }

  // --- Centavos ---
  if (centavos > 0) {
    resultado += ' E ';
    if (centavos === 1) {
      resultado += 'UM CENTAVO';
    } else if (centavos < 20) {
      resultado += unidades[centavos] + ' CENTAVOS';
    } else {
      const d = Math.floor(centavos / 10);
      const u = centavos % 10;
      if (u === 0) {
        resultado += dezenas[d] + ' CENTAVOS';
      } else {
        resultado += dezenas[d] + ' E ' + unidades[u] + ' CENTAVOS';
      }
    }
  }

  return resultado;
}
// ============================================================
// PREVIEW
// ============================================================
function atualizarPreview() {
  const box = document.getElementById('preview-box');
  if (!box) return;
  if (funcionarios.length === 0) { box.innerHTML = 'Preencha os dados acima...'; return; }
  const f = funcionarios[0];
  const mesRef = (document.getElementById('f-mes-ref') || {}).value || '';
  const dia = (document.getElementById('f-dia') || {}).value || '';
  const mesRec = (document.getElementById('f-mes-recibo') || {}).value || '';
  const anoRec = (document.getElementById('f-ano-recibo') || {}).value || '';

  // CPF sem formatação para exibir no modelo
  const cpfLimpo = f.cpf.replace(/[\.\-]/g, '');
  const valorNumP = parseMoedaBR(f.valor);
  const valorFormatado = valorNumP > 0 ? formatarMoedaBR(valorNumP) : 'R$ —';
  const extenso = valorNumP > 0 ? valorPorExtenso(valorNumP) : '—';

  const texto =
    'RECIBO\n\n' +
    'Eu ' + f.nome + ', Portador(a) do CPF de nº' + cpfLimpo + ' ,declaro que recebi a quantia de ' +
    valorFormatado + ' (' + extenso + ') ' +
    'da empresa Administradora Cartão de Todos Ceilândia LTDA, inscrita no CNPJ 29.334.427/0001-08, ' +
    'referente a premiação por atingimento de meta do mês de ' + mesRef + '.\n\n' +
    'BRASÍLIA-DF ' + dia + ' DE ' + mesRec + ' ' + anoRec + '.\n\n' +
    '____________________________________\nASSINATURA';

  box.innerHTML = '<strong>Pré-visualização do Recibo</strong>\n\n' + texto;
}

// ============================================================
// DASHBOARD
// ============================================================
const MESES_ORD = ['JANEIRO','FEVEREIRO','MARÇO','ABRIL','MAIO','JUNHO','JULHO','AGOSTO','SETEMBRO','OUTUBRO','NOVEMBRO','DEZEMBRO'];
let _dashSel = null; // 'all' | 'MES|ANO' (null = ainda não escolhido -> abre no mais recente)

function irPara(id) {
  const el = document.querySelector('.nav-item[onclick*="\'' + id + '\'"]');
  showPage(id, el);
}

function _capMes(m) { m = String(m || ''); return m.charAt(0) + m.slice(1).toLowerCase(); }
function _compIdx(r) {
  const m = MESES_ORD.indexOf(String(r.mes_referencia || '').toUpperCase());
  const a = Number(r.ano_referencia);
  return (m < 0 || !a) ? null : a * 12 + m;
}
function _compLabel(idx) { return _capMes(MESES_ORD[idx % 12]) + ' / ' + Math.floor(idx / 12); }
function _compValue(idx) { return MESES_ORD[idx % 12] + '|' + Math.floor(idx / 12); }
function _compParse(v) {
  const p = String(v).split('|');
  const m = MESES_ORD.indexOf(p[0]);
  return (m < 0 || !Number(p[1])) ? null : Number(p[1]) * 12 + m;
}

async function carregarDashboard() {
  try {
    const { data, error } = await sb.from('recibos').select('*');
    if (error) { console.error('Erro dashboard:', error); return; }
    todosRecibos = data || [];
    _dashMontarFiltro();
    renderDashboard();
  } catch (e) { console.error('Erro dashboard:', e); }
}

// Monta o filtro de competência e seleciona o mês/ano mais recente que possui recibos
function _dashMontarFiltro() {
  const sel = document.getElementById('dash-comp');
  if (!sel) return;
  const idxs = Array.from(new Set(todosRecibos.map(_compIdx).filter(v => v !== null))).sort((x, y) => y - x);
  sel.innerHTML = '<option value="all">Todos os períodos</option>' +
    idxs.map(i => '<option value="' + _compValue(i) + '">' + _compLabel(i) + '</option>').join('');
  const valido = _dashSel === 'all' || (_dashSel && idxs.indexOf(_compParse(_dashSel)) !== -1);
  if (!valido) _dashSel = idxs.length ? _compValue(idxs[0]) : 'all';
  sel.value = _dashSel;
}

function dashMudarCompetencia() {
  const sel = document.getElementById('dash-comp');
  _dashSel = sel ? sel.value : 'all';
  renderDashboard();
}

function renderDashboard() {
  const $ = id => document.getElementById(id);
  const todos = todosRecibos || [];
  const sel = _dashSel || 'all';
  const idxSel = sel === 'all' ? null : _compParse(sel);
  const periodo = idxSel === null ? todos : todos.filter(r => _compIdx(r) === idxSel);
  const somar = lista => lista.reduce((acc, r) => acc + parseMoedaBR(r.valor), 0);

  const totalPago = somar(periodo);
  const qtd = periodo.length;
  const media = qtd ? totalPago / qtd : 0;
  const acumulado = somar(todos);
  const periodoTxt = idxSel === null ? 'Todos os períodos' : _compLabel(idxSel);

  // Subtítulo dinâmico
  if ($('dash-sub')) {
    $('dash-sub').textContent = todos.length === 0
      ? 'Nenhum recibo gerado ainda — comece criando o primeiro.'
      : (idxSel === null ? 'Visão geral de todos os períodos' : 'Fechamento de ' + periodoTxt) + ' · ' + qtd + (qtd === 1 ? ' recibo' : ' recibos');
  }

  // KPIs
  if ($('dash-k-total')) $('dash-k-total').textContent = formatarMoedaBR(totalPago);
  if ($('dash-k-qtd')) $('dash-k-qtd').textContent = qtd;
  if ($('dash-k-qtd-sub')) $('dash-k-qtd-sub').textContent = idxSel === null ? 'Em todos os períodos' : 'Competência ' + periodoTxt;
  if ($('dash-k-media')) $('dash-k-media').textContent = formatarMoedaBR(media);
  if ($('dash-k-acum')) $('dash-k-acum').textContent = formatarMoedaBR(acumulado);
  if ($('dash-k-acum-sub')) $('dash-k-acum-sub').textContent = todos.length + (todos.length === 1 ? ' recibo emitido' : ' recibos emitidos') + ' no sistema';

  // Selo comparativo com o mês anterior
  const delta = $('dash-k-delta'), deltaLbl = $('dash-k-delta-label');
  if (delta) {
    let cls = 'delta-flat', txt = '—', lbl = idxSel === null ? 'Soma de todas as premiações' : 'Sem mês anterior para comparar';
    if (idxSel !== null) {
      const totalAnt = somar(todos.filter(r => _compIdx(r) === idxSel - 1));
      if (totalAnt > 0) {
        const pct = Math.round(((totalPago - totalAnt) / totalAnt) * 100);
        cls = pct > 0 ? 'delta-up' : (pct < 0 ? 'delta-down' : 'delta-flat');
        txt = (pct > 0 ? '+' : (pct < 0 ? '−' : '')) + Math.abs(pct) + '%';
        lbl = 'vs mês anterior';
      }
    }
    delta.className = 'kpi-delta ' + cls;
    delta.textContent = txt;
    if (deltaLbl) deltaLbl.textContent = lbl;
  }

  // Premiações por setor (maior -> menor)
  const elSet = $('dash-setores');
  if (elSet) {
    if ($('dash-setor-chip')) $('dash-setor-chip').textContent = periodoTxt;
    const porSetor = {};
    periodo.forEach(r => {
      const k = r.setor || '—';
      if (!porSetor[k]) porSetor[k] = { nome: k, qtd: 0, total: 0 };
      porSetor[k].qtd++;
      porSetor[k].total += parseMoedaBR(r.valor);
    });
    const lista = Object.values(porSetor).sort((x, y) => y.total - x.total);
    if (!lista.length) {
      elSet.innerHTML = '<div class="empty-state"><div class="icon">◎</div><p>Sem premiações neste período.</p></div>';
    } else {
      const maior = lista[0].total || 1;
      elSet.innerHTML = lista.map(s => {
        const largura = Math.max(3, Math.round((s.total / maior) * 100));
        const share = totalPago > 0 ? Math.round((s.total / totalPago) * 100) : 0;
        return '<div class="setor-row">' +
          '<div class="setor-row-top"><span class="setor-row-name">' + _escHtml(s.nome) + '</span><span class="setor-row-val">' + formatarMoedaBR(s.total) + '</span></div>' +
          '<div class="setor-bar" role="img" aria-label="' + share + '% do total"><span style="width:' + largura + '%"></span></div>' +
          '<div class="setor-row-meta"><span>' + s.qtd + (s.qtd === 1 ? ' recibo' : ' recibos') + '</span><span>' + share + '% do total</span></div>' +
          '</div>';
      }).join('');
    }
  }

  // Últimos 8 recibos gerados (independente do filtro)
  const dashRecentes = $('dash-recentes');
  if (dashRecentes) {
    const recentes = [...todos].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 8);
    if (!recentes.length) {
      dashRecentes.innerHTML = '<div class="empty-state"><div class="icon">◎</div><p>Nenhum recibo gerado ainda.</p></div>';
    } else {
      dashRecentes.innerHTML = '<table class="hist-table"><thead><tr><th>Funcionário</th><th>Setor</th><th>Referência</th><th style="text-align:right">Valor</th><th>Gerado em</th></tr></thead><tbody>' +
        recentes.map(r => {
          const data = r.created_at ? new Date(r.created_at).toLocaleDateString('pt-BR') : '—';
          return '<tr><td>' + _escHtml(r.nome) + '</td><td><span class="badge-setor">' + _escHtml(r.setor || '—') + '</span></td><td>' +
            _escHtml(_capMes(r.mes_referencia)) + '/' + _escHtml(r.ano_referencia) + '</td><td class="num-right">' + formatarMoedaBR(r.valor) +
            '</td><td style="color:var(--text3);font-size:12px">' + data + '</td></tr>';
        }).join('') + '</tbody></table>';
    }
  }
}

// ============================================================
// HISTÓRICO
// ============================================================
// Estado de paginação e ordenação
let _paginaAtual = 1;
const _itensPorPagina = 15;
let _sortCol = null;
let _sortAsc = true;

function filtrarHistorico() {
  _paginaAtual = 1;
  _renderHistoricoFiltrado();
}

function _renderHistoricoFiltrado() {
  const busca = (document.getElementById('hist-busca') || {}).value || '';
  const setor = (document.getElementById('hist-setor') || {}).value || '';
  const mes = (document.getElementById('hist-mes') || {}).value || '';
  let lista = todosRecibos.filter(r =>
    (!busca || r.nome.toLowerCase().includes(busca.toLowerCase()) || (r.cpf || '').includes(busca)) &&
    (!setor || r.setor === setor) &&
    (!mes || r.mes_referencia === mes)
  );
  // Ordenação
  if (_sortCol) {
    lista = [...lista].sort((a, b) => {
      let va = a[_sortCol] || ''; let vb = b[_sortCol] || '';
      if (_sortCol === 'valor') { va = parseMoedaBR(va); vb = parseMoedaBR(vb); }
      if (va < vb) return _sortAsc ? -1 : 1;
      if (va > vb) return _sortAsc ? 1 : -1;
      return 0;
    });
  }
  renderHistorico(lista);
}

function sortHistorico(col) {
  if (_sortCol === col) _sortAsc = !_sortAsc;
  else { _sortCol = col; _sortAsc = true; }
  _paginaAtual = 1;
  _renderHistoricoFiltrado();
}

function atualizarBotaoSel() {
  const checks = document.querySelectorAll('.hist-check:checked');
  const btn = document.getElementById('btn-reimprimir-sel');
  const qtd = document.getElementById('qtd-sel');
  if (!btn || !qtd) return;
  if (checks.length > 0) { btn.style.display = 'inline-flex'; qtd.textContent = checks.length; }
  else { btn.style.display = 'none'; }
}

function renderHistorico(lista) {
  const el = document.getElementById('hist-content');
  if (!el) return;
  const btnSel = document.getElementById('btn-reimprimir-sel');
  if (lista.length === 0) {
    el.innerHTML = '<div class="empty-state"><div class="icon">◎</div><p>Nenhum recibo encontrado.</p></div>';
    if (btnSel) btnSel.style.display = 'none';
    return;
  }
  window._historicoLista = lista;

  // Paginação
  const total = lista.length;
  const totalPags = Math.ceil(total / _itensPorPagina);
  if (_paginaAtual > totalPags) _paginaAtual = totalPags;
  const inicio = (_paginaAtual - 1) * _itensPorPagina;
  const paginaItems = lista.slice(inicio, inicio + _itensPorPagina);

  const thSort = (label, col) => {
    const cls = _sortCol === col ? (_sortAsc ? 'sortable sort-asc' : 'sortable sort-desc') : 'sortable';
    return `<th class="${cls}" onclick="sortHistorico('${col}')">${label}<span class="sort-icon"></span></th>`;
  };

  el.innerHTML =
    '<table class="hist-table"><thead><tr>' +
    '<th><input type="checkbox" id="check-all" title="Selecionar todos"/></th>' +
    thSort('Funcionário','nome') +
    '<th>CPF</th>' +
    thSort('Setor','setor') +
    thSort('Referência','mes_referencia') +
    thSort('Valor','valor') +
    thSort('Gerado em','created_at') +
    '<th></th></tr></thead><tbody>' +
    paginaItems.map((r, idx) => {
      const realIdx = inicio + idx;
      const valorFmt = formatarMoedaBR(r.valor);
      const data = r.created_at ? new Date(r.created_at).toLocaleDateString('pt-BR') : '—';
      const impresso = r.impresso ? '<span class="badge-impresso">✓ Impresso</span>' : '';
      return '<tr>' +
        `<td><input type="checkbox" class="hist-check" data-idx="${realIdx}" onchange="atualizarBotaoSel()"/></td>` +
        `<td>${r.nome}${impresso}</td>` +
        `<td style="color:var(--text3);font-size:12px">${r.cpf}</td>` +
        `<td><span class="badge-setor">${r.setor}</span></td>` +
        `<td>${r.mes_referencia}/${r.ano_referencia}</td>` +
        `<td>${valorFmt}</td>` +
        `<td style="color:var(--text3);font-size:12px">${data}</td>` +
        `<td style="display:flex;gap:4px">` +
        `<button class="btn btn-gold btn-sm" data-idx="${realIdx}" title="Gerar PDF">⎙</button>` +
        `<button class="btn btn-danger btn-sm" onclick="excluirRecibo('${r.id}')" title="Excluir registro">🗑 Excluir</button>` +
        `</td></tr>`;
    }).join('') +
    '</tbody></table>';

  // Paginação HTML
  if (totalPags > 1) {
    let pgHtml = '<div class="pagination">';
    pgHtml += `<button onclick="irPagina(${_paginaAtual-1})" ${_paginaAtual===1?'disabled':''}>‹ Ant.</button>`;
    const start = Math.max(1, _paginaAtual-2);
    const end = Math.min(totalPags, _paginaAtual+2);
    if (start > 1) pgHtml += `<button onclick="irPagina(1)">1</button>${start>2?'<span class="pg-info">…</span>':''}`;
    for (let p = start; p <= end; p++) {
      pgHtml += `<button class="${p===_paginaAtual?'active':''}" onclick="irPagina(${p})">${p}</button>`;
    }
    if (end < totalPags) pgHtml += `${end<totalPags-1?'<span class="pg-info">…</span>':''}<button onclick="irPagina(${totalPags})">${totalPags}</button>`;
    pgHtml += `<button onclick="irPagina(${_paginaAtual+1})" ${_paginaAtual===totalPags?'disabled':''}>Próx. ›</button>`;
    pgHtml += `<span class="pg-info">${inicio+1}–${Math.min(inicio+_itensPorPagina,total)} de ${total}</span>`;
    pgHtml += '</div>';
    el.innerHTML += pgHtml;
  }

  // Selecionar todos
  document.getElementById('check-all').addEventListener('change', function() {
    document.querySelectorAll('.hist-check').forEach(c => { c.checked = this.checked; });
    atualizarBotaoSel();
  });
  // PDF individual
  el.querySelectorAll('button[data-idx]').forEach(btn => {
    btn.addEventListener('click', function() {
      const r = window._historicoLista[parseInt(this.getAttribute('data-idx'))];
      reimprimirRecibo(r);
    });
  });
}

// ============================================================
// EXCLUIR RECIBO — função global chamada via onclick
// ============================================================
async function excluirRecibo(id) {
  id = String(id);
  if (!id || id === 'null' || id === 'undefined') {
    toast('ID inválido.', true);
    return;
  }
  confirmar('Excluir recibo', 'Tem certeza que deseja excluir este registro? Esta ação não pode ser desfeita.', async () => {
    try {
      const sessionData = await sb.auth.getSession();
      const token = sessionData?.data?.session?.access_token;
      if (!token) { toast('Sessão expirada. Faça login novamente.', true); return; }

      const resp = await fetch(
        `${SUPABASE_URL}/rest/v1/recibos?id=eq.${encodeURIComponent(id)}`,
        {
          method: 'DELETE',
          headers: {
            'apikey': SUPABASE_KEY,
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
          }
        }
      );

      const bodyTxt = await resp.text();
      console.log('DELETE recibo | status:', resp.status, '| id:', id, '| body:', bodyTxt);

      if (!resp.ok) {
        document.getElementById('rls-error-detail').textContent =
          `Status HTTP: ${resp.status}\nID do recibo: ${id}\nResposta: ${bodyTxt}`;
        document.getElementById('modal-rls').classList.add('open');
        return;
      }

      // RLS silencioso: retornou 200 mas não deletou nada
      if (bodyTxt === '[]' || bodyTxt === 'null' || bodyTxt === '') {
        document.getElementById('rls-error-detail').textContent =
          `Status HTTP: ${resp.status} (sucesso, mas 0 registros deletados)\nID: ${id}\nCausa: política DELETE não configurada no Supabase RLS.`;
        document.getElementById('modal-rls').classList.add('open');
        return;
      }

      // Sucesso
      todosRecibos = todosRecibos.filter(r => String(r.id) !== id);
      toast('Registro excluído com sucesso!');
      await carregarDashboard();
      _renderHistoricoFiltrado();
    } catch(e) {
      console.error('Erro excluir recibo:', e);
      toast('Erro: ' + e.message, true);
    }
  });
}

function irPagina(p) {
  _paginaAtual = p;
  _renderHistoricoFiltrado();
}

async function carregarHistorico() {
  const el = document.getElementById('hist-content');
  if (!el) return;
  el.innerHTML = '<div class="loading"><div class="spinner"></div> Carregando...</div>';
  try {
    const { data, error } = await sb.from('recibos').select('*').order('created_at', { ascending: false });
    if (error) { el.innerHTML = '<p>Erro ao carregar histórico.</p>'; return; }
    todosRecibos = data || [];
    _paginaAtual = 1;
    filtrarHistorico();
  } catch(e) { el.innerHTML = '<p>Erro ao carregar histórico.</p>'; }
}

// ============================================================
// SALVAR RECIBOS — EXCEL
// ============================================================
async function salvarESalvar() {
  if (funcionarios.length === 0) { toast('Adicione pelo menos um funcionário.', true); return; }
  const setor = document.getElementById('f-setor').value;
  const mesRef = document.getElementById('f-mes-ref').value;
  const anoRef = document.getElementById('f-ano-ref').value;
  const dia = document.getElementById('f-dia').value;
  const mesRec = document.getElementById('f-mes-recibo').value;
  const anoRec = document.getElementById('f-ano-recibo').value;

  // Salva no Supabase
  const rows = funcionarios.map(f => ({ nome: f.nome, cpf: f.cpf, setor: f.setor || setor, mes_referencia: mesRef, ano_referencia: Number(anoRef), valor: parseMoedaBR(f.valor), dia_recibo: dia, mes_recibo: mesRec, ano_recibo: anoRec, criado_por: currentUser.email }));
  const { error } = await sb.from('recibos').insert(rows);
  if (error) { toast('Erro ao salvar: ' + error.message, true); return; }

  // Gera Excel
  try {
    const WB = XLSX.utils.book_new();
    const wsData = [['Funcionário', 'CPF', 'Setor', 'Mês Ref.', 'Ano Ref.', 'Valor (R$)', 'Data Recibo']];
    funcionarios.forEach(f => wsData.push([f.nome, f.cpf, setor, mesRef, anoRef, { t: 'n', v: parseMoedaBR(f.valor), z: '"R$" #,##0.00' }, dia + '/' + mesRec + '/' + anoRec]));
    const WS = XLSX.utils.aoa_to_sheet(wsData);
    XLSX.utils.book_append_sheet(WB, WS, 'Recibos');
    XLSX.writeFile(WB, 'recibos_' + setor + '_' + mesRef + '_' + anoRef + '.xlsx');
    toast('Recibos salvos e Excel gerado!');
    await carregarDashboard();
    await carregarHistorico();
  } catch(e) { toast('Erro ao gerar Excel.', true); }
}

// ============================================================
// SALVAR RECIBOS — PDF
// ============================================================
// ============================================================
// FUNÇÕES GLOBAIS DO PDF
// ============================================================

// Logo oficial Cartão de Todos embutida em base64 (fundo transparente)
const LOGO_DATA = 'data:image/png;base64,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';

function getLogoBase64() {
  return LOGO_DATA;
}

// Renderiza texto inline com trechos em bold/normal e quebra automática
function textoBoldInline(doc, partes, x, y, maxW) {
  const fontSize = 9;
  const lineH = 5.5;
  doc.setFontSize(fontSize);
  let curX = x;
  let curY = y;
  const spaceW = doc.getStringUnitWidth(' ') * fontSize / doc.internal.scaleFactor;
  partes.forEach(parte => {
    doc.setFont('helvetica', parte.bold ? 'bold' : 'normal');
    const palavras = parte.text.split(' ');
    palavras.forEach(palavra => {
      if (!palavra) return;
      const wPalavra = doc.getStringUnitWidth(palavra) * fontSize / doc.internal.scaleFactor;
      if (curX + wPalavra > x + maxW && curX > x) { curX = x; curY += lineH; }
      doc.text(palavra, curX, curY);
      curX += wPalavra + spaceW;
    });
  });
  return curY + lineH;
}

// Desenha um recibo em um slot da página (slotIndex: 0, 1 ou 2)
function desenharReciboNoPDF(doc, f, slotIndex, pageW, pageH, margin, maxW, logoBase64, mesRef) {
  const slotH = pageH / 3;
  const yBase = slotIndex * slotH + 8;
  let y = yBase;

  // Cabeçalho: logo à esquerda + "RECIBO" centralizado à direita
  const logoH = 14; const logoW = 42;

  if (logoBase64) {
    doc.addImage(logoBase64, 'PNG', margin, y, logoW, logoH);
  } else {
    doc.setFontSize(9); doc.setFont('helvetica', 'bold');
    doc.text('Cartão de Todos Ceilândia', margin, y + logoH / 2 + 3);
  }

  // "RECIBO" centralizado no centro exato da página
  doc.setFontSize(14); doc.setFont('helvetica', 'bold');
  const reciboLabel = 'RECIBO';
  const reciboW = doc.getStringUnitWidth(reciboLabel) * 14 / doc.internal.scaleFactor;
  const reciboX = (pageW / 2) - (reciboW / 2);
  doc.text(reciboLabel, reciboX, y + logoH / 2 + 2);

  y += logoH + 3;

  // Linha separadora
  doc.setDrawColor(180); doc.setLineWidth(0.4);
  doc.line(margin, y, pageW - margin, y);
  doc.setDrawColor(0); doc.setLineWidth(0.2);
  y += 5;

  const cpfLimpo = f.cpf.replace(/[\.\-]/g, '');
  const valorNum = parseMoedaBR(f.valor);
  const valorFmt = formatarMoedaBR(valorNum);
  const extenso = valorPorExtenso(valorNum);
  const mesRefRecibo = mesRef || f.mes_referencia || '—';

  const partes = [
    { text: 'Eu ', bold: false },
    { text: f.nome, bold: true },
    { text: ', Portador(a) do CPF de nº', bold: false },
    { text: cpfLimpo, bold: true },
    { text: ' ,declaro que recebi a quantia de ', bold: false },
    { text: valorFmt + ' (' + extenso + ')', bold: true },
    { text: ' da empresa Administradora Cartão de Todos Ceilândia LTDA, inscrita no CNPJ 29.334.427/0001-08, referente a premiação por atingimento de meta do mês de ' + mesRefRecibo + '.', bold: false },
  ];

  y = textoBoldInline(doc, partes, margin, y, maxW);
  y += 4;

  const dia = f.dia_recibo || f.dia || '—';
  const mesRec = f.mes_recibo || '—';
  const anoRec = f.ano_recibo || f.ano_referencia || '—';
  doc.setFontSize(9); doc.setFont('helvetica', 'normal');
  doc.text('BRASÍLIA-DF ' + dia + ' DE ' + mesRec + ' ' + anoRec + '.', margin, y);
  y += 10;

  doc.setDrawColor(0);
  doc.line(margin, y, margin + 75, y);
  y += 5;
  doc.setFontSize(8);
  doc.text('ASSINATURA', margin, y);

  if (slotIndex < 2) {
    const sepY = (slotIndex + 1) * slotH;
    doc.setLineDash([2, 2]); doc.setDrawColor(160);
    doc.line(margin, sepY, pageW - margin, sepY);
    doc.setLineDash([]); doc.setDrawColor(0);
  }
}

async function salvarEPDF() {
  if (funcionarios.length === 0) { toast('Adicione pelo menos um funcionário.', true); return; }
  const setor = document.getElementById('f-setor').value;
  const mesRef = document.getElementById('f-mes-ref').value;
  const anoRef = document.getElementById('f-ano-ref').value;
  const dia = document.getElementById('f-dia').value;
  const mesRec = document.getElementById('f-mes-recibo').value;
  const anoRec = document.getElementById('f-ano-recibo').value;

  // Salva no Supabase
  const rows = funcionarios.map(f => ({ nome: f.nome, cpf: f.cpf, setor: f.setor || setor, mes_referencia: mesRef, ano_referencia: Number(anoRef), valor: parseMoedaBR(f.valor), dia_recibo: dia, mes_recibo: mesRec, ano_recibo: anoRec, criado_por: currentUser.email }));
  const { error } = await sb.from('recibos').insert(rows);
  if (error) { toast('Erro ao salvar: ' + error.message, true); return; }

  // Gera PDF — 3 recibos por folha
  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 15;
    const maxW = pageW - margin * 2;

    const logoBase64 = getLogoBase64();

    funcionarios.forEach((f, i) => {
      const slotIndex = i % 3;
      if (i > 0 && slotIndex === 0) doc.addPage();
      // Enriquecer f com dados de data para usar na função global
      const fComData = Object.assign({}, f, { dia_recibo: dia, mes_recibo: mesRec, ano_recibo: anoRec });
      desenharReciboNoPDF(doc, fComData, slotIndex, pageW, pageH, margin, maxW, logoBase64, mesRef);
    });

    doc.save('recibos_' + setor + '_' + mesRef + '_' + anoRec + '.pdf');
    toast('Recibos salvos e PDF gerado!');
    await carregarDashboard();
    await carregarHistorico();
  } catch(e) { console.error(e); toast('Erro ao gerar PDF: ' + e.message, true); }
}

// ============================================================
// MODAL DE CONFIRMAÇÃO
// ============================================================
let _confirmCallback = null;
function confirmar(titulo, msg, callback) {
  document.getElementById('confirm-title').textContent = titulo;
  document.getElementById('confirm-msg').textContent = msg;
  _confirmCallback = callback;
  document.getElementById('modal-confirm').classList.add('open');
}
function confirmarFechar() {
  document.getElementById('modal-confirm').classList.remove('open');
}
function confirmarOk() {
  document.getElementById('modal-confirm').classList.remove('open');
  if (_confirmCallback) {
    const fn = _confirmCallback;
    _confirmCallback = null;
    fn();
  }
}
document.addEventListener('DOMContentLoaded', () => {
  // Copiar SQL do modal RLS ao clicar
  const rlsSql = document.getElementById('rls-sql');
  if (rlsSql) {
    rlsSql.addEventListener('mouseenter', () => { rlsSql.style.borderColor = 'var(--accent)'; });
    rlsSql.addEventListener('mouseleave', () => { rlsSql.style.borderColor = 'transparent'; });
    rlsSql.addEventListener('click', () => {
      navigator.clipboard.writeText(rlsSql.textContent.trim()).then(() => {
        rlsSql.style.borderColor = '#4caf50';
        toast('✅ SQL copiado! Cole no SQL Editor do Supabase e clique em RUN.');
        setTimeout(() => { rlsSql.style.borderColor = 'transparent'; }, 2000);
      }).catch(() => {
        toast('Selecione e copie o SQL manualmente (Ctrl+A, Ctrl+C).');
      });
    });
  }
});

// ============================================================
// CONFIRMAR SALVAR (evita duplo clique)
// ============================================================
let _salvando = false;
function confirmarSalvar(tipo) {
  if (funcionarios.length === 0) { toast('Adicione pelo menos um funcionário.', true); return; }
  // Validar valores
  const semValor = funcionarios.filter(f => parseMoedaBR(f.valor) <= 0);
  if (semValor.length > 0) {
    toast('Preencha o valor de todos os funcionários antes de salvar.', true);
    // Marcar campos inválidos
    document.querySelectorAll('.valor-input').forEach((inp, i) => {
      const v = funcionarios[i] ? parseMoedaBR(funcionarios[i].valor) : 0;
      inp.classList.toggle('invalid', v <= 0);
    });
    return;
  }
  document.querySelectorAll('.valor-input').forEach(inp => inp.classList.remove('invalid'));

  const nomes = funcionarios.map(f => f.nome.split(' ')[0]).join(', ');
  const msg = `Serão salvos ${funcionarios.length} recibo(s) para: ${nomes}.\nEsta ação não pode ser desfeita.`;
  confirmar('Confirmar geração de recibos', msg, () => {
    if (_salvando) return;
    _salvando = true;
    const fn = tipo === 'pdf' ? salvarEPDF : salvarESalvar;
    fn().finally(() => { _salvando = false; });
  });
}

// ============================================================
// LIMPAR FORMULÁRIO
// ============================================================
function limparFormulario() {
  if (funcionarios.length === 0) return;
  confirmar('Limpar formulário', 'Tem certeza? Todos os funcionários adicionados serão removidos.', () => {
    funcionarios = [];
    renderFuncs();
    atualizarPreview();
    toast('Formulário limpo.');
  });
}

// ============================================================
// REIMPRIMIR COM MARCAÇÃO
// ============================================================
function reimprimirSelecionados() {
  const checks = document.querySelectorAll('.hist-check:checked');
  if (checks.length === 0) { toast('Selecione pelo menos um recibo.', true); return; }
  const selecionados = Array.from(checks).map(c => window._historicoLista[parseInt(c.getAttribute('data-idx'))]);
  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 15;
    const maxW = pageW - margin * 2;
    const logoBase64 = getLogoBase64();
    selecionados.forEach((r, i) => {
      const slotIndex = i % 3;
      if (i > 0 && slotIndex === 0) doc.addPage();
      desenharReciboNoPDF(doc, r, slotIndex, pageW, pageH, margin, maxW, logoBase64, r.mes_referencia);
    });
    doc.save('recibos_selecionados_' + selecionados.length + '.pdf');
    toast(selecionados.length + ' recibo(s) gerado(s) com sucesso!');
  } catch(e) {
    console.error(e);
    toast('Erro ao gerar PDF: ' + e.message, true);
  }
}

async function reimprimirRecibo(r) {
  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 15;
    const maxW = pageW - margin * 2;
    const logoBase64 = getLogoBase64();
    desenharReciboNoPDF(doc, r, 0, pageW, pageH, margin, maxW, logoBase64, r.mes_referencia);
    doc.save('recibo_' + r.nome.split(' ')[0] + '_' + r.mes_referencia + '.pdf');
    toast('PDF gerado com sucesso!');
    // Marcar como impresso no banco
    if (r.id) {
      await sb.from('recibos').update({ impresso: true }).eq('id', r.id);
      // Atualizar localmente sem recarregar tudo
      const rec = todosRecibos.find(x => x.id === r.id);
      if (rec) rec.impresso = true;
      _renderHistoricoFiltrado();
    }
  } catch(e) {
    console.error(e);
    toast('Erro ao gerar PDF: ' + e.message, true);
  }
}

// ============================================================
// USUÁRIOS (somente administrador) — Edge Function `admin-usuarios`
// ============================================================
let _usuariosLista = [];
let _criandoUsuario = false;

function isAdmin() {
  return !!(currentUser && currentUser.email &&
    currentUser.email.toLowerCase() === String(ADMIN_EMAIL).toLowerCase());
}

// Chama a Edge Function com o access_token da sessão atual
async function chamarAdminUsuarios(payload) {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) throw new Error('Sessão expirada. Faça login novamente.');
  let resp;
  try {
    resp = await fetch(SUPABASE_URL + '/functions/v1/admin-usuarios', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + session.access_token,
        'apikey': SUPABASE_KEY
      },
      body: JSON.stringify(payload)
    });
  } catch (e) {
    throw new Error('Não foi possível contatar a função admin-usuarios. Verifique se ela foi publicada.');
  }
  let json = {};
  try { json = await resp.json(); } catch (_) {}
  if (!resp.ok) throw new Error(json.error || json.message || ('Erro ' + resp.status));
  return json;
}

function _fmtDataHora(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

async function carregarUsuarios() {
  if (!isAdmin()) return;
  const el = document.getElementById('usuarios-content');
  if (!el) return;
  el.innerHTML = '<div class="loading"><div class="spinner"></div> Carregando...</div>';
  try {
    const res = await chamarAdminUsuarios({ action: 'list' });
    _usuariosLista = res.users || [];
    renderUsuarios();
  } catch (e) {
    console.error('Erro ao carregar usuários:', e);
    el.innerHTML = '<div class="empty-state"><div class="icon">⚙</div><p>Não foi possível carregar os usuários.<br>' + _escHtml(e.message) + '</p></div>';
    toast(e.message, true);
  }
}

function renderUsuarios() {
  const el = document.getElementById('usuarios-content');
  const qtd = document.getElementById('u-qtd');
  if (qtd) qtd.textContent = _usuariosLista.length;
  if (!el) return;
  if (!_usuariosLista.length) {
    el.innerHTML = '<div class="empty-state"><div class="icon">⚙</div><p>Nenhum usuário cadastrado.</p></div>';
    return;
  }
  const meuId = currentUser ? currentUser.id : null;
  el.innerHTML =
    '<table class="hist-table"><thead><tr>' +
    '<th>E-mail</th><th>Criado em</th><th>Último acesso</th><th style="width:120px"></th>' +
    '</tr></thead><tbody>' +
    _usuariosLista.map(u => {
      const souEu = u.id === meuId;
      const criado = _fmtDataHora(u.created_at) || '–';
      const acesso = _fmtDataHora(u.last_sign_in_at) || '<span style="color:var(--text3)">Nunca acessou</span>';
      const acao = souEu
        ? '<span style="font-size:12px;color:var(--text3)">Conta atual</span>'
        : '<button class="btn btn-danger btn-sm" onclick="excluirUsuario(\'' + _escHtml(u.id) + '\')">Excluir</button>';
      return '<tr><td>' + _escHtml(u.email) + (souEu ? '<span class="badge-voce">Você</span>' : '') + '</td>' +
        '<td>' + criado + '</td><td>' + acesso + '</td><td>' + acao + '</td></tr>';
    }).join('') +
    '</tbody></table>';
}

async function criarUsuario() {
  if (!isAdmin() || _criandoUsuario) return;
  const emailEl = document.getElementById('u-email');
  const senhaEl = document.getElementById('u-senha');
  const erro = document.getElementById('u-erro');
  const btn = document.getElementById('u-btn-criar');
  const email = emailEl.value.trim().toLowerCase();
  const senha = senhaEl.value;
  erro.textContent = '';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { erro.textContent = 'Informe um e-mail válido.'; emailEl.focus(); return; }
  if (senha.length < 6) { erro.textContent = 'A senha deve ter no mínimo 6 caracteres.'; senhaEl.focus(); return; }

  _criandoUsuario = true;
  btn.disabled = true;
  btn.textContent = 'Criando...';
  try {
    await chamarAdminUsuarios({ action: 'create', email, password: senha });
    toast('Usuário "' + email + '" criado com sucesso!');
    emailEl.value = '';
    senhaEl.value = '';
    // volta a senha para o modo oculto
    senhaEl.type = 'password';
    const eye = document.getElementById('u-eye');
    if (eye) { eye.classList.remove('is-on'); eye.setAttribute('aria-label', 'Mostrar senha'); }
    await carregarUsuarios();
  } catch (e) {
    erro.textContent = e.message;
    toast(e.message, true);
  } finally {
    _criandoUsuario = false;
    btn.disabled = false;
    btn.textContent = '+ Criar usuário';
  }
}

function excluirUsuario(userId) {
  if (!isAdmin()) return;
  if (currentUser && userId === currentUser.id) { toast('Você não pode excluir a própria conta.', true); return; }
  const u = _usuariosLista.find(x => x.id === userId);
  const nome = u ? u.email : 'este usuário';
  confirmar('Excluir usuário', 'Deseja excluir o usuário "' + nome + '"? Ele perderá o acesso ao sistema imediatamente. Esta ação não pode ser desfeita.', async () => {
    try {
      await chamarAdminUsuarios({ action: 'delete', userId });
      toast('Usuário removido.');
      await carregarUsuarios();
    } catch (e) {
      toast(e.message, true);
    }
  });
}

// Mostrar/ocultar senha e Enter para enviar no formulário de usuários
(function () {
  var eye = document.getElementById('u-eye'), pw = document.getElementById('u-senha');
  if (!eye || !pw) return;
  eye.addEventListener('click', function () {
    var show = pw.type === 'password';
    pw.type = show ? 'text' : 'password';
    eye.classList.toggle('is-on', show);
    eye.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
    pw.focus();
  });
  ['u-email', 'u-senha'].forEach(function (id) {
    document.getElementById(id).addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); criarUsuario(); }
    });
  });
})();

// ============================================================
// FIM
// ============================================================

/* Login UI: mostrar/ocultar senha, Enter para enviar e estado de carregamento (não altera login()) */
(function () {
  var eye = document.getElementById('auth-eye'), pw = document.getElementById('auth-password');
  eye.addEventListener('click', function () {
    var show = pw.type === 'password';
    pw.type = show ? 'text' : 'password';
    eye.classList.toggle('is-on', show);
    eye.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
    pw.focus();
  });
  ['auth-email', 'auth-password'].forEach(function (id) {
    document.getElementById(id).addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); document.getElementById('auth-submit').click(); }
    });
  });
  window.addEventListener('load', function () {
    var orig = window.login, btn = document.getElementById('auth-submit');
    if (typeof orig !== 'function') return;
    window.login = async function () {
      if (btn.classList.contains('is-loading')) return;
      btn.classList.add('is-loading');
      try { return await orig.apply(this, arguments); }
      finally { btn.classList.remove('is-loading'); }
    };
  });
})();

// ============================================================
// INICIALIZAÇÃO
// ============================================================
checkSession();
