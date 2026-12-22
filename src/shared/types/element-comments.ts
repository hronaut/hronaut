/** The element a person picked to comment on, as the shell and the agent name it. */
export interface BrowserCommentedElement {
  selector: string
  tag: string
  role: string
  /** The element's accessible name, or the start of its text; empty when it has neither. */
  name: string
}

export interface BrowserElementCommentMessage {
  from: 'person' | 'agent'
  text: string
  /** Epoch milliseconds. */
  at: number
}

/** One thread a person started on an element of a tab's page. The first message is the person's. */
export interface BrowserElementComment {
  id: string
  /** Its number among the tab's comments, which marks its element on the page and names it to the person and the agent. */
  number: number
  /** The page the element was picked on. */
  url: string
  element: BrowserCommentedElement
  messages: BrowserElementCommentMessage[]
  resolved: boolean
}

/** A tab's comments, oldest first, and the element picked on the page now for the next one. */
export interface BrowserElementComments {
  target?: BrowserCommentedElement
  comments: BrowserElementComment[]
}
