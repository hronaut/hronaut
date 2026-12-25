// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { snapshotScript } from '../src/main/browser/page-scripts.js'

function capture(selector?: string, maxChars = 1000) {
  return window.eval(snapshotScript(maxChars, selector))
}
afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks() })
function fixture() {
  document.body.innerHTML = '<section><h1>Outside</h1><button>Unrelated</button></section><section id="target"><h2>Inside</h2><button>Save</button><div><button>Nested</button></div><input value="private-value"></section>'
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ width: 10, height: 10 } as DOMRect)
  Object.defineProperty(HTMLElement.prototype, 'innerText', { configurable: true, get() { return this.textContent } })
}
it.each([undefined, '#target'])('reports inherited native disabled state in snapshot %s', selector => {
  fixture()
  document.querySelector('#target')!.innerHTML = `
    <fieldset disabled>
      <legend><button>First legend action</button></legend>
      <button>Inherited action</button>
      <input aria-label="Inherited input">
      <legend><button>Second legend action</button></legend>
    </fieldset>
    <button disabled>Own disabled action</button>
    <div role="button" aria-disabled="true">ARIA-only action</div>
  `
  const control = (text: string, label: string) => text.split('\n').find((line: string) => line.includes(JSON.stringify(label)))
  const disabled = capture(selector).text
  for (const label of ['Inherited action', 'Inherited input', 'Second legend action', 'Own disabled action']) {
    expect(control(disabled, label)).toMatch(/ disabled$/)
  }
  for (const label of ['First legend action', 'ARIA-only action']) expect(control(disabled, label)).not.toMatch(/ disabled$/)
  document.querySelector('fieldset')!.disabled = false
  const enabled = capture(selector).text
  for (const label of ['Inherited action', 'Inherited input', 'Second legend action']) {
    expect(control(enabled, label)).not.toMatch(/ disabled$/)
  }
  expect(control(enabled, 'Own disabled action')).toMatch(/ disabled$/)
})
it('does not measure what a closed section holds, which costs a layout for each element', () => {
  fixture()
  document.body.insertAdjacentHTML('beforeend', '<div id="closed"><button>Closed away</button></div>')
  const measured: Element[] = []
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    measured.push(this)
    return { width: 10, height: 10 } as DOMRect
  })
  Object.defineProperty(Element.prototype, 'checkVisibility', { configurable: true, value(this: Element) { return !this.closest('#closed') } })
  try {
    const { text } = capture()
    expect(text).toContain('button "Save"')
    expect(text).not.toContain('button "Closed away"')
    expect(measured.some(element => element.closest('#closed'))).toBe(false)
  } finally {
    Reflect.deleteProperty(Element.prototype, 'checkVisibility')
  }
})
it('returns only root and descendant semantics with explicit outside-scope omission', () => {
  fixture()
  const result = capture('#target')
  expect(result.scope).toEqual({ kind: 'component', rootTag: 'section', outsideScopeOmitted: true })
  expect(result.text).toContain('Inside')
  expect(result.text).toContain('Nested')
  expect(result.text).not.toContain('Unrelated')
  expect(result.text).not.toContain('private-value')
  expect(capture('#target > button').text).toContain('Save')
  expect(capture().text).toContain('Unrelated')
})
it.each([undefined, '#target'])('retains checked state for disabled controls in snapshot %s', selector => {
  fixture()
  document.querySelector('#target')!.innerHTML = `
    <input type="checkbox" aria-label="Selected checkbox" checked disabled value="private-checkbox-value">
    <fieldset disabled><input type="radio" aria-label="Selected radio" checked value="private-radio-value"></fieldset>
    <input type="checkbox" aria-label="Unselected checkbox" disabled>
    <input type="checkbox" aria-label="Enabled checkbox" checked>
  `
  const text = capture(selector).text
  expect(text).toContain('input "Selected checkbox" type=checkbox disabled checked')
  expect(text).toContain('input "Selected radio" type=radio disabled checked')
  expect(text).toContain('input "Unselected checkbox" type=checkbox disabled\n')
  expect(text).toContain('input "Enabled checkbox" type=checkbox checked')
  expect(text).not.toContain('private-')
  document.querySelector<HTMLInputElement>('[aria-label="Selected checkbox"]')!.checked = false
  expect(capture(selector).text).toContain('input "Selected checkbox" type=checkbox disabled\n')
})
it.each([['#missing', 'missing-root'], ['section', 'ambiguous-root'], ['[', 'invalid-selector']])('rejects %s without a document fallback', (selector, error) => {
  fixture()
  expect(capture(selector)).toEqual({ scopeError: error })
})
it('captures a replacement as a fresh root and rejects a removed root', () => {
  fixture()
  document.querySelector('#target')!.outerHTML = '<section id="target">Replacement</section>'
  expect(capture('#target').text).toContain('Replacement')
  document.querySelector('#target')!.remove()
  expect(capture('#target')).toEqual({ scopeError: 'missing-root' })
})
it('retains character completeness limits inside the component', () => {
  fixture()
  document.querySelector('#target')!.textContent = 'x'.repeat(2000)
  expect(capture('#target')).toMatchObject({ truncated: true, returnedChars: 1000, omitted: { bodyText: true } })
})

it('does not expose hidden root text or inspect frame contents', () => {
  fixture()
  const root = document.querySelector<HTMLElement>('#target')!
  root.style.visibility = 'hidden'
  root.textContent = 'hidden-private-canary'
  expect(capture('#target')).toEqual({ scopeError: 'hidden-root' })
  root.outerHTML = '<iframe id="target"></iframe>'
  expect(capture('#target')).toEqual({ scopeError: 'unsupported-root' })
})

it.each(['<textarea id="target">private-form-canary</textarea>', '<select id="target"><option>private-form-canary</option></select>', '<div id="target" contenteditable>private-form-canary</div>'])('rejects editable roots without returning their text', (html) => {
  fixture()
  document.querySelector('#target')!.outerHTML = html
  expect(capture('#target')).toEqual({ scopeError: 'unsupported-root' })
})


it.each([undefined, '#target'])('omits editable descendant values from snapshot %s without losing public neighbors', selector => {
  fixture()
  document.querySelector('#target')!.innerHTML = '<p>Public before</p><div contenteditable="true" aria-label="Message editor"><h2>private-rich-heading</h2><button>private-rich-control</button></div><p>Public after</p>'
  const original = document.querySelector('#target')!.textContent
  const result = capture(selector)
  expect(result.text).toContain('Public before')
  expect(result.text).toContain('Public after')
  expect(result.text).toContain('Message editor')
  expect(result.text).not.toContain('private-rich-heading')
  expect(result.text).not.toContain('private-rich-control')
  expect(document.querySelector('#target')!.textContent).toBe(original)
})


it.each(['', 'true', 'plaintext-only'])('omits %s editors while preserving inline words, block text and visible overrides', mode => {
  fixture()
  document.querySelector('#target')!.innerHTML = `<span>Hel</span><b>lo</b><div contenteditable="${mode}">private-editor-canary</div><p>Public after</p><div style="display:none">hidden-canary</div><div style="visibility:hidden">hidden-parent-canary<span style="visibility:visible">Visible override</span></div>`
  const result = capture('#target')
  expect(result.text).toContain('Hello')
  expect(result.text).toContain('Public after')
  expect(result.text).toContain('Visible override')
  expect(result.text).not.toContain('private-editor-canary')
  expect(result.text).not.toContain('hidden-canary')
  expect(result.text).not.toContain('hidden-parent-canary')
})

it('preserves non-editable false regions outside editors', () => {
  fixture()
  document.querySelector('#target')!.innerHTML = '<div contenteditable="false">Public readonly content</div><div contenteditable="true">private-editor-canary</div>'
  expect(capture('#target').text).toContain('Public readonly content')
  expect(capture('#target').text).not.toContain('private-editor-canary')
})

it('reports bounded traversal omission instead of overflowing on deeply nested editor containers', () => {
  fixture()
  document.querySelector('#target')!.innerHTML = '<div>'.repeat(150) + '<div contenteditable="true">private-editor-canary</div>' + '</div>'.repeat(150) + '<p>Public sibling</p>'
  const result = capture('#target')
  expect(result).toMatchObject({ truncated: true, omitted: { characters: true } })
  expect(result.text).toContain('Public sibling')
  expect(result.text).not.toContain('private-editor-canary')
})


it('bounds wide editor-containing traversal and reports the omitted tail', () => {
  fixture()
  const root = document.querySelector('#target')!
  root.innerHTML = '<div contenteditable="true">private-editor-canary</div><p>late-public-sibling</p>'
  // Exercise the visit bound without thousands of unrelated CSS computations.
  const emptyNodes = document.createDocumentFragment()
  for (let index = 0; index < 12000; index++) emptyNodes.append(document.createTextNode(''))
  root.prepend(emptyNodes)
  const result = capture('#target')
  expect(result).toMatchObject({ truncated: true, omitted: { characters: true } })
  expect(result.text).not.toContain('private-editor-canary')
  expect(result.text).not.toContain('late-public-sibling')
})

it('accepts a boxless component when its descendants are rendered', () => {
  fixture()
  const root = document.querySelector<HTMLElement>('#target')!
  root.style.display = 'contents'
  Object.defineProperty(root, 'getBoundingClientRect', { value: () => ({ width: 0, height: 0 }) })
  expect(capture('#target')).toMatchObject({ scope: { kind: 'component' } })
  expect(capture('#target').text).toContain('Inside')
})

it('rejects incomplete visibility walks without a whole-page fallback', () => {
  fixture()
  const root = document.querySelector<HTMLElement>('#target')!
  root.style.display = 'contents'
  root.innerHTML = '<span style="display:contents"></span>'.repeat(1001)
  expect(capture('#target')).toEqual({ scopeError: 'visibility-limit' })
})
it('redacts the signature of a SharePoint or Discord download link in the snapshot', () => {
  // `tempauth` and `hm` sign these download links, which kept working for whoever read the snapshot.
  fixture()
  document.querySelector('#target')!.innerHTML = `
    <a href="https://contoso.sharepoint.com/_layouts/15/download.aspx?UniqueId=1d2c&tempauth=SECRET">Shared file</a>
    <a href="https://cdn.discordapp.com/attachments/1/2/a.pdf?ex=6720f3a1&hm=SECRET">Attachment</a>
    <a href="https://www.dropbox.com/scl/fi/abc/report.pdf?rlkey=SECRET&dl=1">Dropbox file</a>
  `
  const text = capture('#target').text
  expect(text).not.toContain('SECRET')
  expect(text).toContain('UniqueId=1d2c')
  expect(text).toContain('ex=6720f3a1')
})
it('redacts the signature of a signed link in the snapshot', () => {
  // A "Download invoice" link kept its signature, so the snapshot gave an agent a working signed link.
  fixture()
  document.querySelector('#target')!.innerHTML = `
    <a href="https://store.blob.core.windows.net/invoice.pdf?sv=2024-11-04&sp=r&sig=SECRET">Download invoice</a>
    <a href="https://release-assets.example/asset?sp=r&jwt=SECRET&q-signature=SECRET&hdnts=SECRET">Release asset</a>
    <a href="https://example.test/?design=dark&signal=on">Ordinary link</a>
    <a href="https://maps.example/embed?key=AIzaSECRET&q=Paris">Map</a>
    <a href="https://shop.example/cart;jsessionid=SECRET?sid=SECRET&step=2">Cart</a>
    <a href="https://forum.example/login.php?id=ada&pw=SECRET&pass=SECRET">Forum</a>
    <a href="https://cms.example/user?id=ada&user%5Bpass%5D=SECRET&pass1=SECRET&current_pass=SECRET&passwrd=SECRET&pass_rate=high">Account</a>
  `
  const text = capture('#target').text
  expect(text).not.toContain('SECRET')
  expect(text).toContain('sv=2024-11-04')
  expect(text).toContain('design=dark&signal=on')
  expect(text).toContain('q=Paris')
  expect(text).toContain('step=2')
  expect(text).toContain('id=ada')
  expect(text).toContain('pass_rate=high')
})
