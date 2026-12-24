export type ReplaceEditableText = (element: HTMLElement, value: string) => void

/**
 * Runs in the page: replaces an editable region's text as a person would, by selecting all of it and typing over it, so
 * its editor keeps its own structure: writing textContent removed the paragraphs rich text editors keep their state in.
 * Editors that hold their text apart from the page take the edit over at beforeinput, which an edit the browser runs for
 * a script does not send, so the region gets it first: one that takes it gets the other lines as typed too, and for any
 * other the browser edits the region. Where the browser runs no edit, the text is written directly, with the input event
 * a page listens for. The focus must be in the region.
 */
export function replaceEditableTextInPage(element: HTMLElement, value: string): void {
  const root = element.getRootNode() as Document | ShadowRoot
  const selection = root instanceof ShadowRoot && 'getSelection' in root
    ? (root as ShadowRoot & { getSelection(): Selection | null }).getSelection() : document.getSelection()
  selection?.selectAllChildren(element)
  if (value === '' && !element.textContent) return
  // The browser tells about the new selection only once this script ends, and an editor edits the selection it was told of.
  document.dispatchEvent(new Event('selectionchange'))
  const takenOver = (inputType: string, data: string | null): boolean =>
    !element.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, composed: true, inputType, data }))
  const [firstLine = '', ...otherLines] = value.split(/\r\n|\r|\n/)
  if (value === '' ? takenOver('deleteContentBackward', null) : takenOver('insertText', firstLine)) {
    for (const line of otherLines) {
      takenOver('insertParagraph', null)
      if (line) takenOver('insertText', line)
    }
    return
  }
  if (typeof document.execCommand === 'function'
    && document.execCommand(value === '' ? 'delete' : 'insertText', false, value)) return
  element.textContent = value
  element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }))
}
