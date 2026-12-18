export const SECURITY_QUESTIONS = Object.freeze([
  { id: 'first-pet', label: '¿Cómo se llamaba tu primera mascota?' },
  { id: 'childhood-friend', label: '¿Cómo se llamaba tu mejor amigo de la infancia?' },
  { id: 'first-school', label: '¿Cómo se llamaba tu primera escuela?' },
]);

export function normalizeSecurityAnswer(value) {
  return typeof value === 'string' ? value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es') : '';
}

export function validateSecurityFields(question, answer) {
  const errors = {};
  if (!SECURITY_QUESTIONS.some((item) => item.id === question)) errors.securityQuestion = 'Selecciona una pregunta de seguridad.';
  const normalized = normalizeSecurityAnswer(answer);
  if (normalized.length < 3 || normalized.length > 100) errors.securityAnswer = 'Usa una respuesta de 3 a 100 caracteres.';
  return errors;
}
