document.querySelector('#forget').onclick = async () => {
  const res = await fetch('/api/me', { method: 'DELETE' });
  document.querySelector('#forgotten').textContent = res.ok ? 'C’est effacé.' : (await res.json()).error;
};
