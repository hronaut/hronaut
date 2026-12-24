/**
 * Advertising networks that leave cookies in every browser and that people do not sign in to. The import lists
 * them apart, so this only orders the list: a network missing here shows among the websites.
 */
const TRACKERS = new Set(`
  1rx.io 2mdn.net 33across.com 360yield.com 3lift.com a-mo.net ad.gt adform.net adgrx.com adkernel.com adnxs.com
  adsafeprotected.com adsrvr.org adsymptotic.com adtelligent.com agkn.com amazon-adsystem.com
  analytics.yahoo.com appier.net bidr.io bidswitch.net bing.net bluekai.com bounceexchange.com casalemedia.com
  clarity.ms clickagy.com connatix.com connextra.com contextweb.com creativecdn.com criteo.com
  crwdcntrl.net demdex.net deepintent.com dotomi.com doubleclick.net emxdgt.com everesttech.net
  exelator.com eyeota.net fwmrm.net gumgum.com id5-sync.com imrworldwide.com indexww.com inmobi.com
  intentiq.com ipredictive.com krxd.net liadm.com lijit.com liveintent.com loopme.me mathtag.com media.net
  mediavine.com mfadsrvr.com mookie1.com mxptint.net nr-data.net omnitagjs.com onaudience.com onetag-sys.com
  openx.net postrelease.com pubmatic.com pubmnet.com quantserve.com rfihub.com
  richaudience.com rlcdn.com rubiconproject.com samplicio.us scorecardresearch.com seedtag.com semasio.net
  serving-sys.com sharethrough.com sitescout.com smaato.net smartadserver.com sonobi.com
  spotxchange.com tapad.com teads.tv technoratimedia.com the-ozone-project.com
  tremorhub.com tribalfusion.com triplelift.com turn.com undertone.com unrulymedia.com w55c.net yieldmo.com
  yieldoptimizer.com zemanta.com zeotap.com
`.trim().split(/\s+/))

export function isTrackerSite(domain: string): boolean {
  const labels = domain.split('.')
  return labels.some((_label, start) => TRACKERS.has(labels.slice(start).join('.')))
}
