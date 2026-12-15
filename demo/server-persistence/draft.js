'use strict';
const title = document.querySelector('#title');
const draft = document.querySelector('#draft');
const status = document.querySelector('#status');
const save = document.querySelector('#save');
async function load() {
  const response = await fetch('/draft');
  if (!response.ok) throw new Error('Draft unavailable');
  title.textContent = (await response.json()).title;
  save.disabled = false;
}
save.onclick = () => {
  const value = draft.value.trim();
  if (!value) { status.textContent = 'Enter a title'; return; }
  title.textContent = value;
  status.textContent = 'Saved';
};
load().catch(() => { status.textContent = 'Draft unavailable'; });
