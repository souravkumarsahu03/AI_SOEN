import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

/**
 * Starts the backend and frontend together.
 *
 * This script used to force PORT=3001 on the backend, which silently overrode
 * backend/.env — the API came up on 3001 while the frontend kept calling 3000,
 * so every request failed. The port now comes from backend/.env alone.
 */

const missing = [
    [ 'backend/.env', 'backend/.env.example' ],
    [ 'frontend/.env', 'frontend/.env.example' ],
].filter(([ envFile ]) => !fs.existsSync(path.join(rootDir, envFile)));

if (missing.length) {
    console.error('\nMissing environment file(s):\n');
    for (const [ envFile, example ] of missing) {
        console.error(`  ${envFile}  -> copy it from ${example}`);
    }
    console.error('');
    process.exit(1);
}

const children = [];

function run(name, cwd) {
    const child = spawn('npm', [ 'run', 'dev' ], {
        cwd: path.join(rootDir, cwd),
        stdio: 'inherit',
        shell: true
    });

    child.on('exit', (code) => {
        if (code !== 0 && code !== null) {
            console.error(`\n${name} exited with code ${code}`);
            shutdown(code);
        }
    });

    children.push(child);
    return child;
}

function shutdown(code = 0) {
    for (const child of children) {
        if (!child.killed) child.kill();
    }
    process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

run('backend', 'backend');
run('frontend', 'frontend');
