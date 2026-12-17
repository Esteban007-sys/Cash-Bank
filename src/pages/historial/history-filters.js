export function getHistoryFilters(form) {
  return Object.fromEntries(new FormData(form));
}

export function bindHistoryFilters(form, onChange) {
  if (!form || typeof onChange !== 'function') {
    throw new Error('Faltan el formulario o la función de actualización de filtros.');
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    onChange();
  });

  form.addEventListener('reset', () => {
    setTimeout(onChange, 0);
  });

  form.querySelectorAll('select, input').forEach(control => {
    control.addEventListener('change', onChange);
  });
}
