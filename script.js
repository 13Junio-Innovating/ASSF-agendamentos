const form = document.getElementById('scheduleForm');
const fields = form.elements;
const WEEKS_AHEAD = 12;
let blockedDays = new Map(); // dia sem aula -> motivo

// Dia (AAAA-MM-DD) e hora (HH:MM) atuais no Brasil, onde quer que a pessoa esteja.
function nowInBrazil() {
  const [day, time] = new Date().toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).split(' ');
  return { day, time: time.slice(0, 5) };
}

function addDays(day, amount) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function formatDay(day, options) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('pt-BR', { ...options, timeZone: 'UTC' });
}

function formatPhone(value) {
  const digits = value.replace(/\D/g, '');
  const match = /^(\d{2})(\d{4,5})(\d{4})$/.exec(digits);
  return match && !value.trim().startsWith('+') ? `(${match[1]}) ${match[2]}-${match[3]}` : value.trim();
}

// Validação: cada função devolve a mensagem de erro, ou vazio quando está tudo certo.
const rules = {
  modalidade: () => fields.modalidade.value ? '' : 'Escolha como você vai participar.',
  data: () => fields.data.value ? '' : 'Escolha o dia.',
  horario: () => fields.horario.value ? '' : 'Escolha um horário.',
  nome: () => fields.nome.value.trim().length >= 2 ? '' : 'Escreva o nome completo.',
  responsavel: () => !fields.menor.checked || fields.responsavel.value.trim().length >= 2
    ? '' : 'Escreva o nome completo do responsável legal.',
  telefone: () => {
    const value = fields.telefone.value.trim();
    if (!value) return 'Escreva seu telefone com DDD.';
    const digits = value.replace(/\D/g, '').length;
    return digits >= 10 && digits <= 15 && /^[0-9+() .-]{8,25}$/.test(value)
      ? '' : 'Confira o telefone. Escreva o DDD e o número, como (48) 99999-9999.';
  },
  email: () => {
    const value = fields.email.value.trim();
    if (!value) return 'Escreva seu e-mail.';
    return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) && !fields.email.validity.typeMismatch
      ? '' : 'Confira o e-mail. Ele deve ser como nome@email.com.';
  },
  consentimento: () => fields.consentimento.checked ? '' : 'Marque a autorização para poder agendar.'
};

function check(name) {
  const message = rules[name]();
  document.getElementById(`${name}Error`).textContent = message;
  const target = document.getElementById(name);
  if (target) target.setAttribute('aria-invalid', Boolean(message));
  else document.getElementById(`${name}Group`).classList.toggle('invalid', Boolean(message));
  return !message;
}

function validateForm() {
  const invalid = Object.keys(rules).filter(name => !check(name));
  if (invalid.length === 0) return true;
  const first = document.getElementById(invalid[0])
    || document.querySelector(`[name="${invalid[0]}"]:not(:disabled)`)
    || fields.data;
  first.focus();
  return false;
}

function showFormError(message) {
  const box = document.getElementById('formError');
  box.hidden = !message;
  box.textContent = message;
}

// Se a consulta falhar, o formulário continua funcionando: o banco recusa os dias sem aula.
async function loadBlockedDays() {
  try {
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/bloqueios?select=data,motivo&data=gte.${nowInBrazil().day}`,
      { headers: { apikey: SUPABASE_PUBLISHABLE_KEY }, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    blockedDays = new Map((await response.json()).map(({ data, motivo }) => [data, motivo]));
    fillDays();
    updateTimes();
  } catch (error) {
    console.error(error);
  }
}

// Lista os próximos dias de aula, separados por mês. Hoje só entra se ainda houver horário.
function fillDays() {
  const now = nowInBrazil();
  const lastTime = [...fields.horario].at(-1).value;
  const chosen = fields.data.value;
  const months = new Map();

  for (let offset = 0; offset < WEEKS_AHEAD * 7; offset += 1) {
    const day = addDays(now.day, offset);
    const isClassDay = CLASS_DAYS.includes(new Date(`${day}T12:00:00Z`).getUTCDay());
    if (!isClassDay || (offset === 0 && now.time >= lastTime)) continue;

    const month = formatDay(day, { month: 'long', year: 'numeric' });
    if (!months.has(month)) {
      const group = document.createElement('optgroup');
      group.label = month[0].toUpperCase() + month.slice(1);
      months.set(month, group);
    }
    const option = new Option(formatDay(day, { weekday: 'long', day: 'numeric', month: 'long' }), day);
    if (blockedDays.has(day)) {
      const reason = blockedDays.get(day);
      option.disabled = true;
      option.text += reason ? ` (sem aula: ${reason})` : ' (sem aula)';
    }
    months.get(month).append(option);
  }
  fields.data.replaceChildren(fields.data.options[0], ...months.values());
  fields.data.value = blockedDays.has(chosen) ? '' : chosen;
  if (fields.data.selectedIndex < 0) fields.data.value = '';
}

// Desliga os horários de hoje que já passaram.
function updateTimes() {
  const now = nowInBrazil();
  let past = 0;
  fields.horario.forEach(option => {
    option.disabled = fields.data.value === now.day && option.value <= now.time;
    if (!option.disabled) return;
    option.checked = false;
    past += 1;
  });
  document.getElementById('horarioHint').textContent = past
    ? 'Alguns horários de hoje já passaram.' : '';
}

function updateMinor() {
  const minor = fields.menor.checked;
  document.getElementById('responsavelField').hidden = !minor;
  document.getElementById('consentLead').textContent = minor
    ? 'Sou responsável legal por quem vai participar, autorizo a participação na aula e autorizo a Associação Surf sem Fronteiras a usar os dados deste formulário'
    : 'Autorizo a Associação Surf sem Fronteiras a usar os meus dados';
  // O texto mudou: a autorização precisa ser dada de novo.
  fields.consentimento.checked = false;
}

function updateRole() {
  document.getElementById('disabilityField').hidden = fields.modalidade.value !== 'aluno';
}

function errorMessage(error) {
  if (error.code === '23505') return 'Você já tem um agendamento nesse dia e horário.';
  if (error.message?.includes('DATA_PASSADA')) return 'Esse dia e horário já passaram. Escolha outro.';
  if (error.message?.includes('DIA_SEM_AULA')) return 'Não vai haver aula nesse dia. Escolha outro.';
  if (error.message?.includes('DIA_OU_HORARIO_INVALIDO')) return 'Não há aula nesse dia ou horário. Recarregue a página e escolha outro.';
  if (error.code === '23514') return 'Algum dado não foi aceito. Confira o telefone, o e-mail e os outros campos.';
  return 'O sistema está indisponível no momento. Tente de novo daqui a pouco.';
}

async function send(booking) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/agendamentos`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal'
    },
    body: JSON.stringify(booking),
    signal: AbortSignal.timeout(20000)
  });
  return response.ok ? null : response.json().catch(() => ({}));
}

function showSuccess(booking) {
  const role = form.querySelector('[name="modalidade"]:checked').parentElement.querySelector('strong').textContent;
  const summary = document.getElementById('summary');
  summary.replaceChildren(...[
    ['Dia', formatDay(booking.data, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })],
    ['Horário', booking.horario],
    ['Participação', role],
    ['Nome', booking.nome],
    ...(booking.menor ? [['Responsável', booking.responsavel]] : [])
  ].map(([term, value]) => {
    const row = document.createElement('div');
    row.append(document.createElement('dt'), document.createElement('dd'));
    row.children[0].textContent = term;
    row.children[1].textContent = value;
    return row;
  }));
  clearForm();
  const success = document.getElementById('success');
  success.hidden = false;
  history.replaceState(null, '', location.pathname);
  window.scrollTo({ top: 0, behavior: 'instant' });
  success.focus({ preventScroll: true });
}

// Volta o formulário ao estado inicial, sem dados nem avisos de erro.
function clearForm() {
  form.reset();
  Object.keys(rules).forEach(name => {
    document.getElementById(`${name}Error`).textContent = '';
    document.getElementById(name)?.removeAttribute('aria-invalid');
    document.getElementById(`${name}Group`)?.classList.remove('invalid');
  });
  showFormError('');
  updateRole();
  updateMinor();
  fillDays();
  updateTimes();
  loadBlockedDays();
}

async function submit(event) {
  event.preventDefault();
  const button = document.getElementById('submitButton');
  if (button.getAttribute('aria-disabled') === 'true') return;

  showFormError('');
  fillDays();
  updateTimes();
  fields.telefone.value = formatPhone(fields.telefone.value);
  if (!validateForm()) return;

  const modalidade = fields.modalidade.value;
  const booking = {
    modalidade,
    nome: fields.nome.value.trim(),
    menor: fields.menor.checked,
    responsavel: fields.menor.checked ? fields.responsavel.value.trim() : null,
    email: fields.email.value.trim(),
    telefone: fields.telefone.value,
    tipo_deficiencia: (modalidade === 'aluno' && fields.tipoDeficiencia.value) || null,
    data: fields.data.value,
    horario: fields.horario.value,
    consentimento: true
  };

  button.setAttribute('aria-disabled', 'true');
  button.textContent = 'Enviando…';
  try {
    const error = await send(booking);
    if (error) {
      if (error.message?.includes('DIA_SEM_AULA')) await loadBlockedDays();
      showFormError(errorMessage(error));
    } else {
      showSuccess(booking);
    }
  } catch (error) {
    console.error(error);
    showFormError('Não conseguimos enviar. Verifique sua internet e tente de novo.');
  } finally {
    button.removeAttribute('aria-disabled');
    button.textContent = 'Enviar agendamento';
  }
}

form.addEventListener('submit', submit);
document.getElementById('closeSuccess').addEventListener('click', () => {
  document.getElementById('success').hidden = true;
  document.getElementById('summary').replaceChildren();
  document.getElementById('startLink').focus();
});
fields.telefone.addEventListener('blur', () => {
  fields.telefone.value = formatPhone(fields.telefone.value);
});

form.addEventListener('change', event => {
  const { name } = event.target;
  if (name === 'data') updateTimes();
  if (name === 'modalidade') updateRole();
  if (name === 'menor') updateMinor();
  // Só corrige um aviso que já está na tela; não interrompe quem ainda está preenchendo.
  if (rules[name] && document.getElementById(`${name}Error`).textContent) check(name);
});

fillDays();
updateTimes();
updateRole();
updateMinor();
loadBlockedDays();
