// Runs only inside the isolated demo's loopback origin.
const saved = JSON.parse(localStorage.getItem('poster') || '{}')
nameField.textContent = saved.title || nameField.textContent
const publish = document.createElement('button')
publish.id = 'publish'
publish.textContent = 'Publish'
edit.after(publish)
edit.disabled = false
edit.onclick = () => {
  if (edit.textContent === 'Edit item') {
    const input = document.createElement('input')
    input.setAttribute('aria-label', 'Title')
    input.value = nameField.textContent
    nameField.replaceChildren(input)
    input.focus()
    edit.textContent = 'Save'
    publish.disabled = true
    return
  }
  const title = nameField.querySelector('input').value.trim()
  if (!title) {
    message.value = 'Enter a title.'
    return
  }
  nameField.textContent = title
  localStorage.setItem('poster', JSON.stringify({ title }))
  edit.textContent = 'Edit item'
  publish.disabled = false
  message.value = 'Draft saved.'
}
function showLive() {
  find('#state').className = ''
  find('#state').textContent = 'Live'
  edit.parentElement.replaceChildren('$18')
}
publish.onclick = () => {
  localStorage.setItem('poster', JSON.stringify({ title: nameField.textContent, live: true }))
  showLive()
  message.value = 'Published to your catalogue.'
}
if (saved.live) showLive()
