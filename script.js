// Função para mostrar o modal de agendamento
function showScheduleModal(type) {
  document.getElementById('modalidade').value = type;
  const disabilityField = document.getElementById('disabilityField');
  
  // Show/hide disability field based on modality
  if (type === 'aluno') {
    disabilityField.style.display = 'block';
  } else {
    disabilityField.style.display = 'none';
  }
  
  document.getElementById('data').min = todayInBrazil();
  showError('scheduleError', '');
  clearInvalidFields(document.getElementById('scheduleForm'));

  bootstrap.Modal.getOrCreateInstance(document.getElementById('scheduleModal')).show();
}

// Função para mostrar o modal de login
function showLoginModal() {
  showError('loginError', '');
  bootstrap.Modal.getOrCreateInstance(document.getElementById('loginModal')).show();
}

// Data de hoje no Brasil, no formato AAAA-MM-DD
function todayInBrazil() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
}

// Mostra o erro na tela; por ter role="alert", o leitor de tela também o anuncia.
function showError(id, message) {
  const box = document.getElementById(id);
  box.textContent = message;
  box.classList.toggle('d-none', !message);
  if (message) box.scrollIntoView({ block: 'nearest' });
}

const UNAVAILABLE = 'O sistema está indisponível no momento. Tente novamente mais tarde.';

async function login() {
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('password').value;
  const button = document.getElementById('loginButton');

  if (!db) return showError('loginError', UNAVAILABLE);
  if (!email || !password) return showError('loginError', 'Preencha o email e a senha.');

  showError('loginError', '');
  button.disabled = true;
  try {
    const { data, error } = await db.auth.signInWithPassword({ email, password });
    if (error) {
      showError('loginError', error.code === 'invalid_credentials' ? 'Email ou senha inválidos.' : UNAVAILABLE);
      return;
    }
    if (!(await isAdmin(data.user.id))) {
      await db.auth.signOut({ scope: 'local' });
      showError('loginError', 'Esta conta não tem acesso administrativo.');
      return;
    }
    window.location.href = 'admin.html';
  } catch (error) {
    console.error(error);
    showError('loginError', UNAVAILABLE);
  } finally {
    button.disabled = false;
  }
}

// Accessibility Functions
function toggleHighContrast() {
  document.body.classList.toggle('high-contrast');
  const stylesheet = document.getElementById('high-contrast-stylesheet');
  stylesheet.disabled = !stylesheet.disabled;
  
  // Save preference
  localStorage.setItem('highContrast', document.body.classList.contains('high-contrast'));
  
  // Announce change to screen readers
  announceToScreenReader('Modo de alto contraste ' + 
    (document.body.classList.contains('high-contrast') ? 'ativado' : 'desativado'));
}

function increaseFontSize() {
  const elements = document.querySelectorAll('body, p, h1, h2, h3, h4, h5, h6, button, input, select, textarea');
  elements.forEach(el => {
    const currentSize = parseFloat(window.getComputedStyle(el).fontSize);
    el.style.fontSize = (currentSize * 1.1) + 'px';
  });
  announceToScreenReader('Tamanho do texto aumentado');
}

function decreaseFontSize() {
  const elements = document.querySelectorAll('body, p, h1, h2, h3, h4, h5, h6, button, input, select, textarea');
  elements.forEach(el => {
    const currentSize = parseFloat(window.getComputedStyle(el).fontSize);
    el.style.fontSize = (currentSize * 0.9) + 'px';
  });
  announceToScreenReader('Tamanho do texto diminuído');
}

function announceToScreenReader(message) {
  const announcement = document.createElement('div');
  announcement.setAttribute('role', 'alert');
  announcement.setAttribute('aria-live', 'polite');
  announcement.classList.add('sr-only');
  announcement.textContent = message;
  document.body.appendChild(announcement);
  setTimeout(() => announcement.remove(), 1000);
}

// Enhanced keyboard navigation
document.addEventListener('keydown', function(e) {
  if (e.key === 'Enter') {
    if (e.target.classList.contains('hover-card')) {
      e.target.click();
    }
  }
  
  if (e.key === 'Escape') {
    const modals = document.querySelectorAll('.modal.show');
    modals.forEach(modal => {
      const modalInstance = bootstrap.Modal.getInstance(modal);
      if (modalInstance) modalInstance.hide();
    });
  }
});

function clearInvalidFields(form) {
  form.querySelectorAll('.is-invalid').forEach(field => {
    field.classList.remove('is-invalid');
    field.removeAttribute('aria-invalid');
  });
}

function validateForm(form) {
  clearInvalidFields(form);
  const invalidFields = [...form.querySelectorAll('input:invalid, select:invalid')];
  if (invalidFields.length === 0) return true;

  invalidFields.forEach(field => {
    field.classList.add('is-invalid');
    field.setAttribute('aria-invalid', 'true');
  });

  const first = invalidFields[0];
  const label = first.labels[0].textContent.trim();
  showError('scheduleError', first.type === 'checkbox'
    ? 'Para agendar, é preciso marcar a autorização de uso dos dados.'
    : first.validity.valueMissing
      ? `Preencha o campo ${label}.`
      : first.validity.rangeUnderflow
        ? 'Escolha uma data a partir de hoje.'
        : `Confira o campo ${label}: o valor informado não é válido.`);
  first.focus();
  return false;
}

function scheduleErrorMessage(error) {
  if (error.code === '23505') return 'Você já tem um agendamento nesse dia e horário.';
  if (error.message?.includes('DATA_PASSADA')) return 'Esse dia e horário já passaram. Escolha outro.';
  if (error.message?.includes('DATA_DISTANTE')) return 'Escolha uma data dentro dos próximos 12 meses.';
  if (error.code === '23514') return 'Algum dado não é válido. Confira o telefone, o email e os outros campos.';
  return 'Não foi possível agendar agora. Verifique sua internet e tente novamente.';
}

async function saveSchedule() {
  const form = document.getElementById('scheduleForm');
  const button = document.getElementById('scheduleButton');
  showError('scheduleError', '');
  if (!validateForm(form)) return;
  if (!db) return showError('scheduleError', UNAVAILABLE);

  const formData = new FormData(form);
  const modalidade = formData.get('modalidade');

  button.disabled = true;
  try {
    const { error } = await db.from('agendamentos').insert({
      modalidade,
      nome: formData.get('nome').trim(),
      email: formData.get('email').trim(),
      telefone: formData.get('telefone').trim(),
      tipo_deficiencia: (modalidade === 'aluno' && formData.get('tipoDeficiencia')) || null,
      data: formData.get('data'),
      horario: formData.get('horario'),
      consentimento: formData.has('consentimento')
    });
    if (error) {
      console.error(error);
      showError('scheduleError', scheduleErrorMessage(error));
      return;
    }
    bootstrap.Modal.getInstance(document.getElementById('scheduleModal')).hide();
    form.reset();
    alert('Agendamento enviado com sucesso! Ele está pendente de confirmação.');
  } finally {
    button.disabled = false;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  if (localStorage.getItem('highContrast') === 'true') {
    toggleHighContrast();
  }
});