const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const $ = id => document.getElementById(id);

const ROLES = { aluno: 'Aluno', instrutor: 'Instrutor', berolas: 'Berola' };
const STATUSES = ['Pendente', 'Confirmado', 'Cancelado'];
const PAGE_SIZE = 1000;
let schedules = [];
let blocks = []; // dias sem aula, de hoje em diante

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children); // textos entram como texto, nunca como código
  return node;
}

function showView(id) {
  ['loading', 'loginView', 'panelView'].forEach(view => { $(view).hidden = view !== id; });
}

function showMessage(id, message) {
  $(id).hidden = !message;
  $(id).textContent = message;
}

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const shortDate = day => day.split('-').reverse().join('/');
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const longDate = day => new Date(`${day}T12:00:00Z`).toLocaleDateString('pt-BR', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'
});

// Acesso. Esconder a tela é só conforto: quem protege os dados são as regras do banco.
async function isAdmin(userId) {
  const { data, error } = await db.from('admins').select('user_id').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

function openLogin(message = '') {
  schedules = [];
  blocks = [];
  $('agenda').replaceChildren();
  $('blockList').replaceChildren();
  $('blockStatus').textContent = '';
  showMessage('blockError', '');
  showView('loginView');
  showMessage('loginError', message);
}

async function openPanel(user) {
  if (!(await isAdmin(user.id))) {
    await db.auth.signOut({ scope: 'local' });
    openLogin('Esta conta não tem acesso administrativo.');
    return;
  }
  showView('panelView');
  $('panelTitle').focus();
  await loadSchedules();
}

async function login(event) {
  event.preventDefault();
  const email = $('loginEmail').value.trim();
  const password = $('password').value;
  if (!email || !password) {
    showMessage('loginError', 'Preencha o e-mail e a senha.');
    $(email ? 'password' : 'loginEmail').focus();
    return;
  }

  showMessage('loginError', '');
  $('loginButton').disabled = true;
  try {
    const { data, error } = await db.auth.signInWithPassword({ email, password });
    if (error) {
      showMessage('loginError', {
        invalid_credentials: 'E-mail ou senha incorretos.',
        over_request_rate_limit: 'Muitas tentativas. Espere alguns minutos e tente de novo.'
      }[error.code] || 'Não foi possível entrar agora. Verifique sua internet e tente de novo.');
      return;
    }
    $('loginForm').reset();
    $('password').type = 'password';
    await openPanel(data.user);
  } catch (error) {
    console.error(error);
    openLogin('Não foi possível entrar agora. Verifique sua internet e tente de novo.');
  } finally {
    $('loginButton').disabled = false;
  }
}

// Dados
async function fetchSchedules() {
  const all = [];
  for (;;) {
    const { data, error } = await db.from('agendamentos').select('*')
      .order('data').order('horario').order('id')
      .range(all.length, all.length + PAGE_SIZE - 1);
    if (error) throw error;
    all.push(...data.map(row => ({ ...row, horario: row.horario.slice(0, 5) })));
    if (data.length < PAGE_SIZE) return all;
  }
}

async function fetchBlocks() {
  const { data, error } = await db.from('bloqueios').select('data, motivo').gte('data', today()).order('data');
  if (error) throw error;
  return data;
}

async function loadSchedules() {
  $('refreshButton').disabled = true;
  try {
    [schedules, blocks] = await Promise.all([fetchSchedules(), fetchBlocks()]);
    renderBlocks();
    showMessage('panelError', '');
    render();
  } catch (error) {
    console.error(error);
    showMessage('panelError', 'Não foi possível carregar os agendamentos. Toque em Atualizar para tentar de novo.');
  } finally {
    $('refreshButton').disabled = false;
  }
}

const simplify = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function visibleSchedules() {
  const now = today();
  const day = $('filterDate').value;
  const period = $('filterPeriod').value;
  const role = $('filterRole').value;
  const status = $('filterStatus').value;
  const text = simplify($('filterText').value.trim());
  const digits = /^[\d\s()+.-]+$/.test(text) ? text.replace(/\D/g, '') : '';

  const inPeriod = {
    proximos: s => s.data >= now,
    hoje: s => s.data === now,
    passados: s => s.data < now,
    todos: () => true
  }[period];

  return schedules.filter(s =>
    (day ? s.data === day : inPeriod(s))
    && (!role || s.modalidade === role)
    && (!status || s.status === status)
    && (!text || simplify(`${s.nome} ${s.responsavel || ''} ${s.email}`).includes(text)
      || (digits && s.telefone.replace(/\D/g, '').includes(digits))));
}

function groupBy(list, key) {
  const groups = new Map();
  list.forEach(item => groups.set(item[key], [...(groups.get(item[key]) || []), item]));
  return groups;
}

// Dias sem aula
function classDaysBetween(start, end) {
  const days = [];
  const date = new Date(`${start}T12:00:00Z`);
  for (let day = start; day <= end; day = date.toISOString().slice(0, 10)) {
    if (CLASS_DAYS.includes(date.getUTCDay())) days.push(day);
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return days;
}

function renderBlocks() {
  $('blockCount').textContent = blocks.length ? `(${blocks.length})` : '';
  if (blocks.length === 0) {
    $('blockList').replaceChildren(el('li', { textContent: 'Nenhum dia bloqueado.' }));
    return;
  }
  $('blockList').replaceChildren(...blocks.map(block => {
    const button = el('button', { type: 'button', className: 'plain', textContent: 'Liberar' });
    button.setAttribute('aria-label', `Liberar ${longDate(block.data)}`);
    button.addEventListener('click', () => removeBlock(block, button));
    return el('li', {},
      el('span', {}, el('strong', { textContent: longDate(block.data) }), block.motivo ? ` ${block.motivo}` : ''),
      button);
  }));
}

async function addBlocks(event) {
  event.preventDefault();
  const start = $('blockStart').value;
  const end = $('blockEnd').value || start;
  const lastAllowed = new Date(Date.now() + 366 * 86400000).toISOString().slice(0, 10);
  const days = start && end <= lastAllowed ? classDaysBetween(start, end) : [];

  let problem = '';
  if (!start || $('blockEnd').validity.badInput) problem = 'Escolha uma data válida.';
  else if (start < today()) problem = 'O primeiro dia já passou. Escolha de hoje em diante.';
  else if (end < start) problem = 'O último dia deve ser depois do primeiro.';
  else if (end > lastAllowed) problem = 'Escolha datas dentro dos próximos 12 meses.';
  else if (days.length === 0) problem = 'Não há quinta nem sábado nesse período, então não há o que bloquear.';
  $('blockStatus').textContent = '';
  showMessage('blockError', problem);
  if (problem) return;

  $('blockButton').disabled = true;
  try {
    const motivo = $('blockReason').value.trim() || null;
    const { error } = await db.from('bloqueios')
      .upsert(days.map(data => ({ data, motivo })), { onConflict: 'data', ignoreDuplicates: true });
    if (error) throw error;
    await loadSchedules();
    $('blockForm').reset();

    const affected = schedules.filter(s => days.includes(s.data) && s.status !== 'Cancelado').length;
    $('blockStatus').textContent = `${plural(days.length, 'dia de aula bloqueado', 'dias de aula bloqueados')}.`
      + (affected ? ` Atenção: já ${affected === 1 ? 'existe' : 'existem'} ${plural(affected, 'agendamento ativo', 'agendamentos ativos')} nesse período. Avise as pessoas e cancele na lista abaixo.` : '');
  } catch (error) {
    console.error(error);
    showMessage('blockError', 'Não foi possível bloquear. Verifique sua internet e tente de novo.');
  } finally {
    $('blockButton').disabled = false;
  }
}

async function removeBlock(block, button) {
  button.disabled = true;
  $('blockStatus').textContent = '';
  const { data, error } = await db.from('bloqueios').delete().eq('data', block.data).select('data');
  if (error || data.length === 0) {
    button.disabled = false;
    showMessage('blockError', 'Não foi possível liberar. Toque em Atualizar e tente de novo.');
    return;
  }
  showMessage('blockError', '');
  blocks = blocks.filter(b => b !== block);
  renderBlocks();
  render();
  $('blockStatus').textContent = `Liberado: ${longDate(block.data)}. O site voltou a aceitar pedidos para esse dia.`;
  $('blockStart').focus();
}

// Tela
function render() {
  const now = today();
  const upcoming = schedules.filter(s => s.data >= now);
  const count = status => upcoming.filter(s => s.status === status).length;
  $('counts').replaceChildren(
    'De hoje em diante: ',
    el('strong', { textContent: plural(count('Pendente'), 'pendente', 'pendentes') }), ' e ',
    el('strong', { textContent: plural(count('Confirmado'), 'confirmado', 'confirmados') }), '.');

  const visible = visibleSchedules();
  $('filterPeriod').disabled = Boolean($('filterDate').value);
  $('exportButton').disabled = visible.length === 0;
  $('resultCount').textContent = `Mostrando ${plural(visible.length, 'agendamento', 'agendamentos')}.`;

  if (visible.length === 0) {
    $('agenda').replaceChildren(el('p', {
      className: 'empty',
      textContent: schedules.length === 0
        ? 'Ainda não há agendamentos. Eles aparecem aqui assim que alguém enviar o formulário.'
        : 'Nenhum agendamento com esses filtros.'
    }));
    return;
  }

  const days = groupBy(visible, 'data');
  $('agenda').replaceChildren(...[...days].map(([day, list]) => {
    const slots = groupBy(list, 'horario');
    return el('section', { className: 'day' },
      el('h2', { textContent: longDate(day) }),
      ...(blocks.some(b => b.data === day) ? [el('p', { className: 'noclass', textContent: 'Sem aula neste dia. Avise quem já agendou.' })] : []),
      ...[...slots].map(([time, people]) => el('div', { className: 'slot' },
        el('h3', {}, time, el('span', {
          textContent: plural(people.filter(p => p.status !== 'Cancelado').length, 'pessoa', 'pessoas')
        })),
        el('ul', {}, ...people.map(createPerson)))));
  }));
}

function whatsappLink(phone) {
  const digits = phone.replace(/\D/g, '');
  return `https://wa.me/${phone.startsWith('+') || digits.length > 11 ? digits : `55${digits}`}`;
}

function createPerson(schedule) {
  const { nome, email, telefone, modalidade, tipo_deficiencia: deficiencia, menor, responsavel, status } = schedule;

  const select = el('select', {}, ...STATUSES.map(option => el('option', { textContent: option })));
  select.value = status;
  select.dataset.status = status;
  select.dataset.id = schedule.id;
  select.setAttribute('aria-label', `Situação de ${nome}`);
  select.addEventListener('change', () => updateStatus(schedule, select));

  const remove = el('button', { type: 'button', className: 'plain', textContent: 'Excluir' });
  remove.setAttribute('aria-label', `Excluir agendamento de ${nome}`);
  remove.addEventListener('click', () => deleteSchedule(schedule, remove));

  return el('li', { className: status === 'Cancelado' ? 'person off' : 'person' },
    el('div', { className: 'who' },
      el('strong', { textContent: nome }),
      ROLES[modalidade] + (deficiencia ? `, deficiência: ${deficiencia.toLowerCase()}` : ''),
      ...(menor ? [el('span', { className: 'minor', textContent: `Menor de idade. Responsável: ${responsavel}` })] : [])),
    el('div', { className: 'contact' },
      el('a', { href: whatsappLink(telefone), target: '_blank', rel: 'noopener noreferrer', textContent: `WhatsApp ${telefone}` }),
      el('a', { href: `mailto:${encodeURIComponent(email)}`, textContent: email })),
    select, remove);
}

async function updateStatus(schedule, select) {
  select.disabled = true;
  // O select('id') confirma que o banco realmente alterou a linha.
  const { data, error } = await db.from('agendamentos')
    .update({ status: select.value }).eq('id', schedule.id).select('id');
  select.disabled = false;

  if (error || data.length === 0) {
    select.value = schedule.status;
    showMessage('panelError', error?.code === '23505'
      ? `${schedule.nome} já tem outro agendamento ativo nesse mesmo horário.`
      : 'Não foi possível mudar a situação. Toque em Atualizar e tente de novo.');
    return;
  }
  showMessage('panelError', '');
  schedule.status = select.value;
  render();
  document.querySelector(`select[data-id="${schedule.id}"]`)?.focus();
}

function confirmDelete(schedule) {
  const dialog = $('deleteDialog');
  $('deleteText').textContent = `${schedule.nome}, ${shortDate(schedule.data)} às ${schedule.horario}. `
    + 'Os dados serão apagados e não poderão ser recuperados.';
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise(resolve => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'delete'), { once: true });
  });
}

async function deleteSchedule(schedule, button) {
  if (!(await confirmDelete(schedule))) return;

  button.disabled = true;
  const { data, error } = await db.from('agendamentos').delete().eq('id', schedule.id).select('id');
  if (error || data.length === 0) {
    button.disabled = false;
    showMessage('panelError', 'Não foi possível excluir. Toque em Atualizar e tente de novo.');
    return;
  }
  showMessage('panelError', '');
  schedules = schedules.filter(s => s !== schedule);
  render();
  $('panelTitle').focus();
}

// Planilha do Excel com o que está na tela, respeitando os filtros.
const SHEET_COLUMNS = [
  { title: 'Dia', width: 17, type: 'date', center: true },
  { title: 'Horário', width: 10, type: 'time', center: true },
  { title: 'Nome', width: 34 },
  { title: 'Participação', width: 14, center: true },
  { title: 'Situação', width: 14, type: 'status' },
  { title: 'Telefone', width: 21, center: true },
  { title: 'E-mail', width: 40 },
  { title: 'Tipo de deficiência', width: 18, center: true },
  { title: 'Menor de idade', width: 11, center: true },
  { title: 'Responsável', width: 30 },
  { title: 'Enviado em', width: 18, type: 'datetime', center: true }
];

function exportSheet() {
  // "sv-SE" devolve AAAA-MM-DD HH:MM, o formato que createXlsx espera.
  const localTime = date => date.toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 16);
  const visible = visibleSchedules();
  const [day, time] = localTime(new Date()).split(' ');

  const file = createXlsx({
    sheet: 'Agendamentos',
    title: 'Agendamentos | Associação Surf sem Fronteiras',
    subtitle: `${plural(visible.length, 'agendamento', 'agendamentos')}. Planilha gerada em ${shortDate(day)} às ${time}.`,
    columns: SHEET_COLUMNS,
    groupBy: 0,
    rows: visible.map(s => [
      s.data, s.horario, s.nome, ROLES[s.modalidade], s.status, s.telefone, s.email,
      s.tipo_deficiencia || '', s.menor ? 'Sim' : 'Não', s.responsavel || '', localTime(new Date(s.criado_em))
    ])
  });
  const link = el('a', { href: URL.createObjectURL(file), download: `agendamentos-${day}.xlsx` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

$('loginForm').addEventListener('submit', login);
$('showPassword').addEventListener('change', event => {
  $('password').type = event.target.checked ? 'text' : 'password';
});
$('blockForm').addEventListener('submit', addBlocks);
$('refreshButton').addEventListener('click', loadSchedules);
$('exportButton').addEventListener('click', exportSheet);
$('logoutButton').addEventListener('click', () => db.auth.signOut({ scope: 'local' }));
['filterPeriod', 'filterDate', 'filterRole', 'filterStatus', 'filterText'].forEach(id =>
  $(id).addEventListener('input', render));

// Sair, ou a sessão expirar, volta para o login.
db.auth.onAuthStateChange(event => {
  if (event === 'SIGNED_OUT' && !$('panelView').hidden) openLogin();
});

(async () => {
  try {
    const { data: { session } } = await db.auth.getSession();
    if (session) await openPanel(session.user);
    else openLogin();
  } catch (error) {
    console.error(error);
    openLogin('Não foi possível verificar seu acesso. Verifique sua internet e entre de novo.');
  }
})();
