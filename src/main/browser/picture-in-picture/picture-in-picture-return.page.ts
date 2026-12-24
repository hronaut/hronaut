/**
 * Runs in a frame's page: waits until its video leaves Picture in picture, resolving whether it went on playing then, as
 * **Back to tab** leaves it; the window's close button pauses it just after. False at once when no video of the frame
 * shows there. A video in an open shadow root shows as its root's host.
 */
export function leftPictureInPictureInPage(): Promise<boolean> {
  let shown = document.pictureInPictureElement
  while (shown?.shadowRoot?.pictureInPictureElement) shown = shown.shadowRoot.pictureInPictureElement
  if (!(shown instanceof HTMLVideoElement)) return Promise.resolve(false)
  const video = shown
  return new Promise((resolve) => {
    video.addEventListener('leavepictureinpicture', () => resolve(!video.paused && !video.ended && video.isConnected), { once: true })
  })
}
