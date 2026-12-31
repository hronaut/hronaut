/** The element a person picked to comment on, as the shell and the agent name it. */
export interface BrowserCommentedElement {
  selector: string
  tag: string
  role: string
  /** The element's accessible name, or the start of its text; empty when it has neither. */
  name: string
}

/** The network request a person comments on, as it was then. */
export interface BrowserCommentedRequest {
  /** Its id for browser_network_request, while the tab still has the request. */
  id: string
  method: string
  /** Its address without credentials, sensitive query values or fragment. */
  url: string
  resourceType: string
  status?: number
  error?: string
}

/** One declaration of a CSS rule the person changed in Developer Tools. */
export interface BrowserStyleChange {
  selector: string
  /** The at-rules and outer rules around it, outermost first. */
  within?: string[]
  /** The stylesheet's address, or the page's for a style element; none for a rule added in Developer Tools. */
  source?: string
  /** The rule's line in that source before the change. */
  line?: number
  property: string
  /** Not there when the person added the declaration. */
  before?: string
  /** Not there when the person removed the declaration or turned it off. */
  after?: string
}

/** What a comment is about: an element of the page, a network request, or changes to the page's styles. */
export type BrowserCommentSubject =
  | { element: BrowserCommentedElement; request?: undefined; styles?: undefined }
  | { request: BrowserCommentedRequest; element?: undefined; styles?: undefined }
  | { styles: BrowserStyleChange[]; element?: undefined; request?: undefined }

export interface BrowserElementCommentMessage {
  from: 'person' | 'agent'
  text: string
  /** Epoch milliseconds. */
  at: number
}

/** One thread a person started on something in a tab. The first message is the person's. */
export type BrowserElementComment = BrowserCommentSubject & {
  id: string
  /** Its number among the tab's comments, which marks its element on the page and names it to the person and the agent. */
  number: number
  /** The page shown when it was written. */
  url: string
  messages: BrowserElementCommentMessage[]
  resolved: boolean
}

/** A tab's comments, oldest first, and what the next one is about. */
export interface BrowserElementComments {
  target?: BrowserCommentSubject
  comments: BrowserElementComment[]
}
