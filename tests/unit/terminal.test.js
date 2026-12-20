import { expect, test, vi } from 'vitest';
import { commandDispatcher } from '../../src/core/commandDispatcher.js';
import { commandRegistry } from '../../src/core/commandRegistry.js';
import { vfs } from '../../src/core/vfs.js';
import cd from '../../src/commands/cd.js';

test('commande, chemin avec guillemets, retour et erreur sans changement de dossier', async () => {
  commandRegistry.register(cd);
  const outputRenderer = { printLine: vi.fn() };
  const run = text => commandDispatcher.dispatch(text, { vfs, outputRenderer });
  await run('CD "home"');
  expect(vfs.cwd()).toBe('/home');
  await run('cd absent');
  expect(outputRenderer.printLine).toHaveBeenLastCalledWith(expect.any(String), 'error');
  expect(vfs.cwd()).toBe('/home');
  await run('cd ..');
  expect(vfs.cwd()).toBe('/');
});

test('les commandes tiennent compte de l’accès au dossier parent', () => {
  expect(vfs.ls('archives').error).toMatch(/REFUSÉ/);
  expect(vfs.cd('archives')).toMatch(/REFUSÉ/);
  expect(vfs.cwd()).toBe('/');
});
