const canvas = document.getElementById('stage');
if (!(canvas instanceof HTMLCanvasElement)) throw new Error('missing #stage canvas');

const ctx = canvas.getContext('2d');
if (!ctx) throw new Error('2D canvas is not available');

const fit = (): void => {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(canvas.clientWidth * dpr);
  canvas.height = Math.round(canvas.clientHeight * dpr);
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
};

window.addEventListener('resize', fit);
fit();
