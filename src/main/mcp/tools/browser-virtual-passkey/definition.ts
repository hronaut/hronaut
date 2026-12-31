import { defineTool } from '../tool-definition.js'

export const browserVirtualPasskey = defineTool({
  name: 'browser_virtual_passkey',
  title: 'Attach a virtual passkey to a localhost tab',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'browser-state',
  actionAccess: { status: 'read' },
  description: 'Attach a software passkey authenticator to one tab for one exact localhost origin, to test an app\'s passkey registration and sign-in '
    + 'without a native dialog. Requires a capability grant whose browser_virtual_passkey.origin constraint lists the origin (http or https, '
    + 'localhost or a subdomain, optional port); full-access credentials are refused. Every action takes origin. start needs the tab and all its '
    + 'frames at that origin and loaded: kind passkey (default) or security-key (U2F over USB, non-discoverable, no user verification), '
    + 'userVerified (default true for a passkey), durationMs 60,000 to 1,800,000 (default 600,000). configure switches userVerified, so that '
    + 'sign-ins requiring verification fail; status reports; stop ends it. Other tabs, popups and workspaces keep the real authenticators. It '
    + 'ends on expiry, when a frame loads another origin, on a change of control, pause or human input, the person\'s stop, Developer Tools or '
    + 'closing the tab; its credentials are then gone, while the app\'s server keeps its accounts. Sign-in must name the credential '
    + '(allowCredentials): a username-less one fails with NotAllowedError, as do a missing credential and failed verification; a wrong relying '
    + 'party gives SecurityError. Results give only counts, never credential IDs, keys or user names.'
})
