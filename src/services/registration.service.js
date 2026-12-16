import { createUser, getUsers } from '../api/users.api.js';
import { hashPassword } from '../security/password-hash.js';
import { validateAge18, validateEmail, validatePhone, validatePassword } from '../utils/validators.js';
import { validateSecurityFields } from '../security/security-questions.js';

export function validateRegistration(values = {}, today = new Date()) {
  const errors = validateSecurityFields(values.securityQuestion, values.securityAnswer);
  const text = (key) => typeof values[key] === 'string' ? values[key].trim() : '';
  const name = text('name');
  const document = text('document');
  const birthDate = text('birthDate');
  const city = text('city');
  const address = text('address');
  if (name.length < 3 || name.length > 100 || !/^[\p{L}\p{M} '\u2019.-]+$/u.test(name)) errors.name = 'Ingresa tu nombre completo (3 a 100 caracteres).';
  if (!/^\d{6,20}$/.test(document)) errors.document = 'Ingresa un documento de 6 a 20 dígitos.';
  const age = validateAge18(birthDate, today);
  if (!age.valid) errors.birthDate = age.message;
  const email = validateEmail(values.email);
  if (!email.valid) errors.email = email.message;
  const phone = validatePhone(values.phone);
  if (!phone.valid) errors.phone = phone.message;
  if (city.length < 2 || city.length > 80) errors.city = 'Ingresa tu ciudad (2 a 80 caracteres).';
  if (address.length < 4 || address.length > 150) errors.address = 'Ingresa tu dirección (4 a 150 caracteres).';
  const password = validatePassword(values.password);
  if (!password.valid) errors.password = password.message;
  if (!values.confirmPassword || values.password !== values.confirmPassword) errors.confirmPassword = 'Las contraseñas deben coincidir.';
  return { errors, data: { name, fullName: name, document, birthDate, email: email.value, phone: phone.value, city, address } };
}

export async function registerUser(values) {
  const { errors, data } = validateRegistration(values);
  if (Object.keys(errors).length) throw Object.assign(new Error('Revisa los campos indicados.'), { fields: errors });
  const users = await getUsers();
  if (users.some((user) => String(user.document).trim() === data.document)) errors.document = 'Este documento ya está registrado.';
  if (users.some((user) => String(user.email).trim().toLowerCase() === data.email)) errors.email = 'Este correo ya está registrado.';
  if (Object.keys(errors).length) throw Object.assign(new Error('Ya existe un usuario con estos datos.'), { fields: errors });
  // Campos del sistema controlados por la aplicación; nunca tomar id o status del formulario.
  return createUser({ ...data, password: hashPassword(values.password), status: 'active', securityQuestion: values.securityQuestion, securityAnswer: values.securityAnswer });
}
