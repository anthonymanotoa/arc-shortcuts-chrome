export function bindingSnippet(extensionId) {
  if (!/^[a-p]{32}$/.test(extensionId)) throw new Error('ID de extensión inválido');
  return `chrome.developerPrivate.updateExtensionCommand({\n  extensionId: "${extensionId}",\n  commandName: "toggle-last-tab",\n  keybinding: "Ctrl+Tab"\n});`;
}
