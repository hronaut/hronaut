import { join } from 'node:path'

/** A folder that holds a Chromium browser's profiles, and whose key store entry its cookies are encrypted with. */
export interface ChromiumFolder { browser: string; folder: string; keyApplication: 'chrome' | 'chromium' | 'brave' }
export interface FirefoxFolder { browser: string; folder: string }

/**
 * Where Chromium browsers keep their profiles on Linux. Edge and Opera keep Chromium's key name and Vivaldi keeps
 * Chrome's, while Brave has its own.
 */
export function chromiumFolders(home: string, configHome: string, chromeConfigHome: string): ChromiumFolder[] {
  // Chrome keeps its profiles where CHROME_CONFIG_HOME points, else where XDG_CONFIG_HOME does, else in ~/.config.
  // All three are read, since Chrome may have started without a variable Hronaut sees, and a folder reached twice is
  // read once. A folder other than the one Chrome would use now names itself, so its profiles can be told apart.
  const configFolders = [...new Set([chromeConfigHome, configHome, join(home, '.config')])]
  const flatpak = (id: string, path: string): string => join(home, '.var/app', id, 'config', path)
  return [
    ...configFolders.flatMap((folder): ChromiumFolder[] => {
      const suffix = folder === chromeConfigHome ? '' : ` (${folder.startsWith(`${home}/`) ? `~${folder.slice(home.length)}` : folder})`
      return [
        { browser: `Google Chrome${suffix}`, folder: join(folder, 'google-chrome'), keyApplication: 'chrome' },
        { browser: `Google Chrome Beta${suffix}`, folder: join(folder, 'google-chrome-beta'), keyApplication: 'chrome' },
        { browser: `Chromium${suffix}`, folder: join(folder, 'chromium'), keyApplication: 'chromium' },
        { browser: `Brave${suffix}`, folder: join(folder, 'BraveSoftware/Brave-Browser'), keyApplication: 'brave' },
        { browser: `Microsoft Edge${suffix}`, folder: join(folder, 'microsoft-edge'), keyApplication: 'chromium' },
        { browser: `Vivaldi${suffix}`, folder: join(folder, 'vivaldi'), keyApplication: 'chrome' },
        { browser: `Opera${suffix}`, folder: join(folder, 'opera'), keyApplication: 'chromium' }
      ]
    }),
    { browser: 'Chromium (Snap)', folder: join(home, 'snap/chromium/common/chromium'), keyApplication: 'chromium' },
    { browser: 'Brave (Snap)', folder: join(home, 'snap/brave/current/.config/BraveSoftware/Brave-Browser'), keyApplication: 'brave' },
    { browser: 'Google Chrome (Flatpak)', folder: flatpak('com.google.Chrome', 'google-chrome'), keyApplication: 'chrome' },
    { browser: 'Chromium (Flatpak)', folder: flatpak('org.chromium.Chromium', 'chromium'), keyApplication: 'chromium' },
    { browser: 'Brave (Flatpak)', folder: flatpak('com.brave.Browser', 'BraveSoftware/Brave-Browser'), keyApplication: 'brave' },
    { browser: 'Microsoft Edge (Flatpak)', folder: flatpak('com.microsoft.Edge', 'microsoft-edge'), keyApplication: 'chromium' },
    { browser: 'Vivaldi (Flatpak)', folder: flatpak('com.vivaldi.Vivaldi', 'vivaldi'), keyApplication: 'chrome' },
    { browser: 'Opera (Flatpak)', folder: flatpak('com.opera.Opera', 'opera'), keyApplication: 'chromium' }
  ]
}

/** Where Firefox, Zen and LibreWolf keep `profiles.ini` on Linux. */
export function firefoxFolders(home: string, configHome: string): FirefoxFolder[] {
  const folders: Record<string, string[]> = {
    Firefox: [
      join(home, '.mozilla/firefox'),
      // Since Firefox 147, a new install with no ~/.mozilla keeps its profiles in the XDG configuration folder; Flatpak
      // points that folder at the app's own config directory.
      join(configHome, 'mozilla/firefox'),
      join(home, 'snap/firefox/common/.mozilla/firefox'),
      join(home, '.var/app/org.mozilla.firefox/.mozilla/firefox'),
      join(home, '.var/app/org.mozilla.firefox/config/mozilla/firefox')
    ],
    Zen: [
      join(home, '.zen'),
      // Since Zen 1.18.6, for an install with no ~/.zen.
      join(configHome, 'zen'),
      join(home, '.var/app/app.zen_browser.zen/.zen'),
      join(home, '.var/app/app.zen_browser.zen/config/zen')
    ],
    LibreWolf: [
      join(home, '.librewolf'),
      join(configHome, 'librewolf/librewolf'),
      join(configHome, 'librewolf'),
      join(home, '.var/app/io.gitlab.librewolf-community/.librewolf'),
      join(home, '.var/app/io.gitlab.librewolf-community/config/librewolf/librewolf')
    ]
  }
  return Object.entries(folders).flatMap(([browser, paths]) => paths.map(folder => ({ browser, folder })))
}
