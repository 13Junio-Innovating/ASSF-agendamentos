// Contraste e tamanho do texto. Carrega no <head> para a página já abrir do jeito escolhido.
{
  const SIZES = [100, 115, 130, 150, 175];
  const root = document.documentElement;

  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const save = (key, value) => { try { localStorage.setItem(key, value); } catch { /* navegação privada */ } };

  let contrast = read('highContrast') === 'true';
  let size = Math.max(0, SIZES.indexOf(Number(read('textSize'))));

  function apply() {
    root.toggleAttribute('data-contrast', contrast);
    root.style.fontSize = `${SIZES[size]}%`;
    document.querySelectorAll('[data-pref]').forEach(button => {
      const pref = button.dataset.pref;
      if (pref === 'contrast') button.setAttribute('aria-pressed', contrast);
      if (pref === 'smaller') button.setAttribute('aria-disabled', size === 0);
      if (pref === 'larger') button.setAttribute('aria-disabled', size === SIZES.length - 1);
    });
  }

  function change(pref) {
    if (pref === 'contrast') contrast = !contrast;
    if (pref === 'smaller') size = Math.max(0, size - 1);
    if (pref === 'larger') size = Math.min(SIZES.length - 1, size + 1);
    save('highContrast', contrast);
    save('textSize', SIZES[size]);
    apply();
    document.getElementById('prefStatus').textContent = pref === 'contrast'
      ? `Alto contraste ${contrast ? 'ativado' : 'desativado'}`
      : `Tamanho do texto: ${SIZES[size]}%`;
  }

  apply();
  document.addEventListener('DOMContentLoaded', () => {
    apply();
    document.querySelectorAll('[data-pref]').forEach(button =>
      button.addEventListener('click', () => change(button.dataset.pref)));
  });
}
