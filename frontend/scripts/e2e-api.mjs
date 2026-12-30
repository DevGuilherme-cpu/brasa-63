// API de teste na porta 8001, com banco próprio: os testes não sujam os pedidos do seu banco.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../../backend', import.meta.url));
const python = [`${cwd}/.venv/Scripts/python.exe`, `${cwd}/.venv/bin/python`].find(existsSync) ?? 'python';
const run = (args, env) => {
  const { status } = spawnSync(python, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });
  if (status !== 0) process.exit(status ?? 1);
};
const env = { POSTGRES_DB: 'brasa63_e2e' };
// Conecta no banco normal só para criar o de teste, se faltar.
run([
  'manage.py',
  'shell',
  '-v',
  '0',
  '-c',
  `
from django.db import connection
with connection.cursor() as c:
    c.execute("SELECT 1 FROM pg_database WHERE datname = 'brasa63_e2e'")
    if not c.fetchone():
        c.execute("CREATE DATABASE brasa63_e2e")
`,
]);
run(['manage.py', 'migrate', '-v', '0'], env);
run(['manage.py', 'seed_demo', '-v', '0'], env);
spawn(python, ['manage.py', 'runserver', '--noreload', '127.0.0.1:8001'], {
  cwd,
  stdio: 'inherit',
  env: { ...process.env, ...env },
});
