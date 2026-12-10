const acceptedPhotos = ['image/jpeg', 'image/png', 'image/webp'];
function reportPhoto(report) {
  if (report.img) return 'assets/' + report.img + '.jpg';
  return report.photo?.startsWith('data:image/jpeg;base64,') ? report.photo : '';
}
async function compressPhoto(file) {
  if (!acceptedPhotos.includes(file.type)) throw Error('Choose a JPEG, PNG, or WebP image.');
  if (file.size > 10 * 1024 * 1024) throw Error('Choose an image smaller than 10 MB.');
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f4efe4';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.76);
  } catch {
    throw Error('This image could not be opened. Try another file.');
  } finally { bitmap?.close(); }
}
function bindPhoto(form, draft) {
  const input = form.querySelector('#photo');
  const thumb = form.querySelector('#thumb');
  const remove = form.querySelector('#remove-photo');
  const status = form.querySelector('#photo-status');
  const next = form.querySelector('button.primary');
  function preview() {
    thumb.hidden = remove.hidden = !draft.photo;
    if (draft.photo) thumb.src = draft.photo;
    else thumb.removeAttribute('src');
  }
  preview();
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    input.disabled = next.disabled = remove.disabled = true;
    status.textContent = 'Preparing photo…';
    try {
      draft.photo = await compressPhoto(file);
      status.textContent = 'Photo attached.';
      preview();
    } catch (error) {
      status.textContent = error.message + (draft.photo ? ' Your previous photo is still attached.' : '');
    } finally {
      input.value = '';
      input.disabled = next.disabled = remove.disabled = false;
    }
  };
  remove.onclick = () => {
    draft.photo = '';
    status.textContent = 'Photo removed.';
    preview();
  };
}
