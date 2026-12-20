export function mergeAdjacentTextBlocks(blocks) {
  for (let i = blocks.length - 1; i > 0; i--) {
    if (blocks[i].type === 'text' && blocks[i - 1].type === 'text') {
      blocks[i - 1].value += (blocks[i - 1].value && blocks[i].value ? '\n' : '') + blocks[i].value;
      blocks.splice(i, 1);
    }
  }
}

export function readImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Lecture de l’image impossible"));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error("Image illisible"));
      img.onload = () => resolve({ dataUrl: e.target.result, width: img.naturalWidth, height: img.naturalHeight });
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}
