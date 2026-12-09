// Reduce una foto a un cuadrado pequeño (recorte centrado) en JPEG base64.
// Sin Firebase Storage (plan Spark) la foto de perfil va dentro de
// users/{uid}: a 160 px ocupa unos 10-20 KB, muy lejos del límite de 1 MB.
export function fileToSquareDataUrl(file, size = 160, quality = 0.8) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type?.startsWith('image/')) {
      reject(new Error('Elige un archivo de imagen.'));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      reject(new Error('La imagen pesa más de 8 MB. Elige una más ligera.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.onload = (event) => {
      const img = new Image();
      img.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      img.onload = () => {
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  });
}
