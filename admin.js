let schedules = [];
let filters = { modalidade: '', status: '', data: '' };

const PAGE_SIZE = 1000;

function showMessage(text) {
  const box = document.getElementById('adminMessage');
  box.textContent = text;
  box.classList.toggle('d-none', !text);
}

// Só libera a tela para administradores. Quem protege os dados é o banco.
async function checkAuth() {
  if (!db) {
    showMessage('O sistema ainda não está configurado ou não carregou. Recarregue a página.');
    return false;
  }
  const { data: { session } } = await db.auth.getSession();
  if (!session) {
    window.location.replace('index.html');
    return false;
  }
  if (!(await isAdmin(session.user.id))) {
    await db.auth.signOut({ scope: 'local' });
    window.location.replace('index.html');
    return false;
  }
  document.getElementById('adminUsername').textContent = session.user.email;
  return true;
}

async function logout() {
  if (db) await db.auth.signOut({ scope: 'local' });
  window.location.href = 'index.html';
}

async function fetchSchedules() {
  const all = [];
  for (;;) {
    const { data, error } = await db.from('agendamentos')
      .select('*')
      .order('data', { ascending: false })
      .order('horario')
      .order('id')
      .range(all.length, all.length + PAGE_SIZE - 1);
    if (error) throw error;
    all.push(...data);
    if (data.length < PAGE_SIZE) return all;
  }
}

async function loadSchedules() {
  try {
    schedules = await fetchSchedules();
    showMessage('');
    renderSchedules();
  } catch (error) {
    console.error(error);
    showMessage('Não foi possível carregar os agendamentos. Recarregue a página ou entre novamente.');
  }
}

function applyFilters() {
  filters = {
    modalidade: document.getElementById('filterModalidade').value,
    status: document.getElementById('filterStatus').value,
    data: document.getElementById('filterData').value
  };
  renderSchedules();
}

function renderSchedules() {
  const tableBody = document.getElementById('scheduleTableBody');
  const visible = schedules.filter(s =>
    Object.entries(filters).every(([field, value]) => !value || s[field] === value));

  if (visible.length === 0) {
    tableBody.innerHTML = '<tr><td colspan="9" class="text-center">Nenhum agendamento encontrado</td></tr>';
    return;
  }

  tableBody.replaceChildren(...visible.map(createRow));
}

// Usa textContent para que nada digitado no formulário seja executado como código.
function createRow(schedule) {
  const row = document.createElement('tr');
  [
    schedule.id,
    schedule.modalidade,
    schedule.nome,
    schedule.email,
    schedule.telefone,
    formatDate(schedule.data),
    formatTime(schedule.horario)
  ].forEach(value => {
    row.insertCell().textContent = value;
  });

  const select = document.createElement('select');
  select.className = 'form-select form-select-sm w-auto status-select';
  select.setAttribute('aria-label', `Status do agendamento de ${schedule.nome}`);
  ['Pendente', 'Confirmado', 'Cancelado'].forEach(status => select.add(new Option(status, status)));
  select.value = schedule.status;
  select.addEventListener('change', () => updateStatus(schedule, select));
  row.insertCell().append(select);

  const button = document.createElement('button');
  button.className = 'btn btn-danger btn-sm';
  button.setAttribute('aria-label', `Excluir agendamento de ${schedule.nome}`);
  button.innerHTML = '<i class="fas fa-trash" aria-hidden="true"></i>';
  button.addEventListener('click', () => deleteSchedule(schedule, button));
  row.insertCell().append(button);

  return row;
}

async function updateStatus(schedule, select) {
  select.disabled = true;
  // O select() confirma que o banco realmente alterou a linha.
  const { data, error } = await db.from('agendamentos')
    .update({ status: select.value }).eq('id', schedule.id).select('id');
  select.disabled = false;

  if (error || data.length === 0) {
    select.value = schedule.status;
    showMessage(error?.code === '23505'
      ? 'Essa pessoa já tem outro agendamento ativo nesse mesmo horário.'
      : 'Não foi possível alterar o status. Recarregue a página e tente novamente.');
    return;
  }
  showMessage('');
  schedule.status = select.value;
  renderSchedules();
}

async function deleteSchedule(schedule, button) {
  if (!confirm(`Tem certeza que deseja excluir o agendamento de ${schedule.nome}?`)) return;

  button.disabled = true;
  const { data, error } = await db.from('agendamentos').delete().eq('id', schedule.id).select('id');
  if (error || data.length === 0) {
    button.disabled = false;
    showMessage('Não foi possível excluir. Recarregue a página e tente novamente.');
    return;
  }
  showMessage('');
  schedules = schedules.filter(s => s.id !== schedule.id);
  renderSchedules();
}

// A data vem como AAAA-MM-DD. new Date() a leria em UTC e mostraria o dia anterior no Brasil.
function formatDate(dateString) {
  return dateString.split('-').reverse().join('/');
}

function formatTime(time) {
  return time.slice(0, 5);
}

function excelCell(value) {
  let text = String(value);
  // Impede que o Excel execute como fórmula algo digitado no formulário.
  if (/^[=+\-@\t\r]/.test(text) && !/^\+?[\d\s().-]+$/.test(text)) text = `'${text}`;
  const cell = document.createElement('td');
  cell.textContent = text;
  return `<td style="mso-number-format:'\\@'">${cell.innerHTML}</td>`;
}

// Exporta todos os agendamentos para Excel (.xls)
function exportToExcel() {
  const headers = ['ID', 'Modalidade', 'Nome', 'Email', 'Telefone', 'Tipo de Deficiência',
    'Data', 'Horário', 'Status', 'Data de Criação'];
  const rows = schedules.map(s => [
    s.id, s.modalidade, s.nome, s.email, s.telefone, s.tipo_deficiencia || 'N/A',
    formatDate(s.data), formatTime(s.horario), s.status, new Date(s.criado_em).toLocaleString('pt-BR')
  ]);

  const excelContent = "<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:x='urn:schemas-microsoft-com:office:excel'>"
    + "<head><meta charset='UTF-8'></head><body><table border='1'>"
    + `<tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr>`
    + rows.map(row => `<tr>${row.map(excelCell).join('')}</tr>`).join('')
    + '</table></body></html>';

  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([excelContent], { type: 'application/vnd.ms-excel' }));
  link.download = 'agendamentos.xls';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
}

document.addEventListener('DOMContentLoaded', async () => {
  try {
    if (!(await checkAuth())) return;
    document.getElementById('adminContent').classList.remove('d-none');
    await loadSchedules();
  } catch (error) {
    console.error(error);
    showMessage('Não foi possível verificar seu acesso. Verifique a internet e recarregue a página.');
  }
});
