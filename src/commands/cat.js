import { loadDocument } from '../ui/loadDocument.js';

export default {
  name: 'cat',
  description: 'Afficher le contenu d\'un fichier',
  usage: 'cat <fichier>',
  secret: false,
  async handler(args, { outputRenderer, vfs, router }) {
    if (!args[0]) {
      outputRenderer.printLine('Usage: cat <fichier>', 'error');
      return;
    }

    const result = vfs.cat(args[0]);
    if (result.error) {
      outputRenderer.printLine(result.error, 'error');
      return;
    }

    const signal = router.signal();
    let content;
    try {
      content = await loadDocument(result, signal);
    } catch (error) {
      if (!signal?.aborted) outputRenderer.printLine(error.message, 'error');
      return;
    }
    if (signal?.aborted) return;
    if (result.isMarkdown) {
      document.dispatchEvent(new CustomEvent('bcc:open-viewer', {
        detail: { content, name: result.name },
      }));
    } else {
      outputRenderer.printLine('─'.repeat(48), 'separator');
      const lines = content.split('\n');
      for (const line of lines) {
        outputRenderer.printLine(line, '');
      }
      outputRenderer.printLine('─'.repeat(48), 'separator');
    }
  },
};
