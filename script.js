const form = document.getElementById('scheduleForm');
const fields = form.elements;
const DATA_LONGA = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };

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

function longDate(day) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('pt-BR', { ...DATA_LONGA, timeZone: 'UTC' });
}

function formatPhone(value) {
  const digits = value.replace(/\D/g, '');
  const match = /^(\d{2})(\d{4,5})(\d{4})$/.exec(digits);
  return match && !value.trim().startsWith('+') ? `(${match[1]}) ${match[2]}-${match[3]}` : value.trim();
}

// Validação: cada função devolve a mensagem de erro, ou vazio quando está tudo certo.
const rules = {
  modalidade: () => fields.modalidade.value ? '' : 'Escolha como você vai participar.',
  data: () => {
    const { validity } = fields.data;
    if (validity.badInput) return 'Essa data não existe. Confira o dia, o mês e o ano.';
    if (validity.valueMissing) return 'Escolha o dia.';
    if (validity.rangeUnderflow) return 'Esse dia já passou. Escolha outro.';
    if (validity.rangeOverflow) return 'Escolha uma data nos próximos 12 meses.';
    return '';
  },
  horario: () => fields.horario.value ? '' : 'Escolha um horário.',
  nome: () => fields.nome.value.trim().length >= 2 ? '' : 'Escreva seu nome completo.',
  telefone: () => {
    const value = fields.telefone.value.trim();
    if (!value) return 'Escreva seu telefone com DDD.';
    const digits = value.replace(/\D/g, '').length;
    return digits >= 10 && digits <= 15 && /^[0-9+() .-]{8,25}$/.test(value)
      ? '' : 'Confira o telefone. Escreva o DDD e o número, como (13) 99999-9999.';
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

// Mostra o dia da semana e desliga os horários de hoje que já passaram.
function updateDay() {
  const now = nowInBrazil();
  fields.data.min = now.day;
  fields.data.max = addDays(now.day, 365);

  const day = fields.data.value;
  const valid = day && !rules.data();
  document.getElementById('dataHint').textContent = valid
    ? longDate(day)
    : 'Escolha uma data nos próximos 12 meses.';

  let available = 0;
  fields.horario.forEach(option => {
    option.disabled = day === now.day && option.value <= now.time;
    if (option.disabled) option.checked = false;
    else available += 1;
  });
  document.getElementById('horarioHint').textContent = available === 0
    ? 'Os horários de hoje já passaram. Escolha outro dia.'
    : available < fields.horario.length ? 'Alguns horários de hoje já passaram.' : '';
}

function errorMessage(error) {
  if (error.code === '23505') return 'Você já tem um agendamento nesse dia e horário.';
  if (error.message?.includes('DATA_PASSADA')) return 'Esse dia e horário já passaram. Escolha outro.';
  if (error.message?.includes('DATA_DISTANTE')) return 'Escolha uma data nos próximos 12 meses.';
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
    ['Dia', longDate(booking.data)],
    ['Horário', booking.horario],
    ['Participação', role],
    ['Nome', booking.nome]
  ].map(([term, value]) => {
    const row = document.createElement('div');
    row.append(document.createElement('dt'), document.createElement('dd'));
    row.children[0].textContent = term;
    row.children[1].textContent = value;
    return row;
  }));
  form.hidden = true;
  const success = document.getElementById('success');
  success.hidden = false;
  success.focus();
  success.scrollIntoView({ block: 'center' });
}

async function submit(event) {
  event.preventDefault();
  const button = document.getElementById('submitButton');
  if (button.getAttribute('aria-disabled') === 'true') return;

  showFormError('');
  updateDay();
  fields.telefone.value = formatPhone(fields.telefone.value);
  if (!validateForm()) return;

  const modalidade = fields.modalidade.value;
  const booking = {
    modalidade,
    nome: fields.nome.value.trim(),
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
    if (error) showFormError(errorMessage(error));
    else showSuccess(booking);
  } catch (error) {
    console.error(error);
    showFormError('Não conseguimos enviar. Verifique sua internet e tente de novo.');
  } finally {
    button.removeAttribute('aria-disabled');
    button.textContent = 'Enviar agendamento';
  }
}

function startAgain() {
  form.reset();
  document.getElementById('disabilityField').hidden = true;
  document.getElementById('success').hidden = true;
  form.hidden = false;
  updateDay();
  document.getElementById('agendar').focus();
}

form.addEventListener('submit', submit);
document.getElementById('againButton').addEventListener('click', startAgain);
fields.telefone.addEventListener('blur', () => {
  fields.telefone.value = formatPhone(fields.telefone.value);
});

form.addEventListener('change', event => {
  const { name } = event.target;
  if (name === 'data') updateDay();
  if (name === 'modalidade') {
    document.getElementById('disabilityField').hidden = fields.modalidade.value !== 'aluno';
  }
  // Só corrige um aviso que já está na tela; não interrompe quem ainda está preenchendo.
  if (rules[name] && document.getElementById(`${name}Error`).textContent) check(name);
});

updateDay();
