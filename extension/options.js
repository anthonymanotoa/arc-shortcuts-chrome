import { bindingSnippet } from './setup.js';

document.getElementById('version').textContent = chrome.runtime.getManifest().version;
document.getElementById('binding').value = bindingSnippet(chrome.runtime.id);
try {
  const commands = await chrome.commands.getAll();
  const command = commands.find(item => item.name === 'toggle-last-tab');
  document.getElementById('shortcut').textContent = command?.shortcut || 'Sin asignar';
} catch {
  document.getElementById('shortcut').textContent = 'No se pudo leer el atajo';
}
document.getElementById('shortcuts').addEventListener('click', async () => {
  try { await chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }); }
  catch { document.getElementById('shortcut').textContent = 'Abre Extensiones → Atajos de teclado desde Chrome'; }
});
