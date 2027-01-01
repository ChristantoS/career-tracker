export function askConfirm(message, yes = 'Hapus') {
  const box = document.createElement('dialog');
  box.className = 'hud-dialog';
  box.innerHTML = `<p class="mb-4 break-words"></p>
    <form method="dialog" class="flex justify-end gap-3">
      <button class="hud-btn" value="">Batal</button><button class="hud-btn hud-danger" value="yes"></button>
    </form>`;
  box.querySelector('p').textContent = message;
  box.querySelector('[value="yes"]').textContent = yes;
  document.body.append(box);
  box.showModal();
  return new Promise((resolve) => box.addEventListener('close', () => {
    box.remove();
    resolve(box.returnValue === 'yes');
  }));
}