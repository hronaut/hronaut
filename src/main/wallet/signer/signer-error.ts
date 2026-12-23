import { enUS } from '../../../shared/locales/en-US.js'
import { translateFrom, type MessageKey, type MessageParameters } from '../../../shared/translate.js'

/**
 * A failure in the signer process that a person can see, named by its message key. Main turns it back into a
 * LocalizedError, which knows every language; this process loads only English, for the message itself.
 */
export class WalletSignerError extends Error {
  constructor(readonly key: MessageKey, readonly parameters?: MessageParameters) {
    super(translateFrom(enUS, enUS, 'en-US', key, parameters))
  }
}
