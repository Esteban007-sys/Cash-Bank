const { readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');

(async () => {
  const { hashPassword } = await import('../src/security/password-hash.js');
  const { normalizeSecurityAnswer } = await import('../src/security/security-questions.js');
  const filename = path.join(__dirname, '..', 'db.json');
  const db = JSON.parse(readFileSync(filename, 'utf8'));
  const examples = {
    '1000000001': { question: 'first-pet', answer: 'Luna' },
    '1000000002': { question: 'first-pet', answer: 'Toby' },
    '1000000003': { question: 'first-school', answer: 'Colegio Central' },
    '1000000004': { question: 'childhood-friend', answer: 'Lucía' },
  };
  let updated = 0;
  for (const user of db.users) {
    const example = examples[String(user.document)];
    if (!example || user.securityAnswerHash) continue;
    user.securityQuestion = example.question;
    user.securityAnswerHash = hashPassword(normalizeSecurityAnswer(example.answer));
    updated++;
  }
  if (updated) writeFileSync(filename, JSON.stringify(db, null, 2) + '\n', 'utf8');
  console.log(`Usuarios de demostración actualizados: ${updated}.`);
})().catch((error) => { console.error(error); process.exitCode = 1; });
