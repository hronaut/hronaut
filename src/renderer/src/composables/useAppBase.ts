import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { resolveDetachedPanelId } from '../detached-panel-window.js'
import { useBrowserStore } from '../stores/browser.js'
import { useSettingsStore } from '../stores/settings.js'
import { useAppFeedbackFeatureController } from './useAppFeedbackFeatureController.js'
import { useAppShellPresentationFeatureController } from './useAppShellPresentationFeatureController.js'
import { useAppTabRuntimeFeatureController } from './useAppTabRuntimeFeatureController.js'
import { useLocaleFormatters } from './useLocaleFormatters.js'
import { useUserAttention } from './useUserAttention.js'

/**
 * What every feature of the shell builds on: the browser and settings stores, the interface language and its formats,
 * toasts, the tabs as they run, the window's look, and the attention an agent asks for.
 */
export function useAppBase() {
  const { t } = useI18n({ useScope: 'global' })
  // The translation most features take: named values, and a count when the text has plural forms.
  const translate = (key: string, parameters?: Record<string, unknown>, plural?: number): string => plural === undefined
    ? t(key, parameters ?? {})
    : t(key, parameters ?? {}, plural)
  const browser = window.hronaut
  const browserStore = useBrowserStore()
  const settingsStore = useSettingsStore()
  const { state, initialized } = storeToRefs(browserStore)
  const { settings, systemTheme, windowMaterial, resolvedLocale, effectiveTheme } = storeToRefs(settingsStore)
  const formatters = useLocaleFormatters(resolvedLocale)
  const attention = useUserAttention(browser)
  const feedback = useAppFeedbackFeatureController({
    browser,
    toastOverlay: resolveDetachedPanelId(window.location.search) ? undefined : window.hronautToastOverlay,
    theme: () => effectiveTheme.value,
    translate
  })
  const tabRuntime = useAppTabRuntimeFeatureController({
    state,
    hydrated: initialized,
    browser,
    syncState: browserStore.syncOperation,
    onDiagnosticError: feedback.reportSettingError
  })
  const presentation = useAppShellPresentationFeatureController({
    settings,
    systemTheme,
    windowMaterial,
    search: window.location.search,
    translate,
    targetDocument: document,
    windowChrome: window.hronautShell.windowChrome
  })
  return { browser, browserStore, settingsStore, translate, formatters, attention, feedback, tabRuntime, presentation }
}
