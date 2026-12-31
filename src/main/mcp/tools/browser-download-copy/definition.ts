import { defineTool } from '../tool-definition.js'

export const browserDownloadCopy = defineTool({
  name: 'browser_download_copy',
  title: 'Copy a finished download to a folder',
  category: 'Inspection',
  toolSet: 'qa',
  access: 'external-request',
  description: 'Copy one completed download of this workspace into an existing folder on the computer running Hronaut under a new portable filename; the '
    + 'download stays. Requires a capability grant whose browser_download_copy.directory constraint lists the exact folders; full-access '
    + 'credentials are refused. Takes downloadId, directory (one listed folder, exactly as written) and filename. The file must still be the one '
    + 'recorded when the download finished, so downloads from before Hronaut last started, or changed since, are refused. Up to 2 GiB, two '
    + 'copies at once. An existing name is refused, never replaced. COPIED comes with filename, path and byte count; NOT_COPIED means nothing '
    + 'was written. COPY_OUTCOME_UNKNOWN (a file may remain) and COPIED_UNCONFIRMED (written, result lost) must not be retried blindly.'
})
