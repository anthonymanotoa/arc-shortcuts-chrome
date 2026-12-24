import test from 'node:test';
import assert from 'node:assert/strict';
import { bindingSnippet } from '../extension/setup.js';

test('advanced setup is text scoped to exactly this extension and command', () => {
  const id = 'abcdefghijklmnopabcdefghijklmnop';
  assert.equal(bindingSnippet(id), `chrome.developerPrivate.updateExtensionCommand({\n  extensionId: "${id}",\n  commandName: "toggle-last-tab",\n  keybinding: "Ctrl+Tab"\n});`);
  assert.throws(() => bindingSnippet('"; dangerous()'), /inválido/);
});
