import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { createTikaGateway } from './tika-gateway.mjs';

// Validate the token before starting either public HTTP or the Java process.
const gateway = createTikaGateway({ token: process.env.TIKA_API_TOKEN });
const port = Number(process.env.PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535 || port === 9998)
  throw new Error('PORT must be a valid public port distinct from 9998');
const jar = readdirSync('/').find(name => /^tika-server-standard-[\d.]+\.jar$/.test(name));
const classpath = jar ? `/${jar}:/tika-extras/*` : '/opt/tika-server/tika-server.jar:/opt/tika-server/lib/*:/tika-extras/*';
if (!jar && !existsSync('/opt/tika-server/tika-server.jar')) throw new Error('Tika distribution not found');
const java = spawn('java', ['-Xms128m', '-Xmx512m', '-cp', classpath,
  'org.apache.tika.server.core.TikaServerCli', '-h', '127.0.0.1', '-p', '9998'], {
  stdio: 'inherit', cwd: jar ? '/' : '/opt/tika-server',
});
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  gateway.close(); gateway.closeAllConnections(); java.kill('SIGTERM');
  const force = setTimeout(() => { java.kill('SIGKILL'); process.exit(code); }, 8000);
  java.once('exit', () => { clearTimeout(force); process.exit(code); });
  if (java.exitCode !== null || java.signalCode !== null) process.exit(code);
}
java.once('error', () => stop(1));
java.once('exit', () => stop(1));
gateway.once('error', () => stop(1));
process.on('SIGTERM', () => stop(0));
process.on('SIGINT', () => stop(0));
gateway.listen(port, '0.0.0.0');
