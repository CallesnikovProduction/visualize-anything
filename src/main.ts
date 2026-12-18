import './main.css'
import { ExplorerApplication } from './application/ExplorerApplication'
import { worldLayout } from './world/layout'
import { isAtmosphereMode } from './core/contracts'

try {
  const app = new ExplorerApplication(worldLayout)
  if (new URLSearchParams(window.location.search).has('qa')) {
    Object.assign(window, { __visualizeQA: {
      snapshot: () => app.getSnapshot(),
      toneMapper: (value: 'aces'|'agx') => app.qaToneMapper(value),
      look: (value: unknown) => {if(isAtmosphereMode(value))app.setAtmosphere(value)},
      mapProfile: (start: boolean) => app.qaMapProfile(start),
      view: (name: string) => app.qaView(name),
      capture: (name: string, seconds?: number, keepPanels?: boolean) => app.qaCapture(name, seconds, keepPanels),
    } })
  }
  if (import.meta.hot) import.meta.hot.dispose(() => app.dispose())
} catch (err) {
  console.error(err)
  const status = document.getElementById('entry-status')
  const enter = document.getElementById('enter') as HTMLButtonElement | null
  if (status) status.textContent = 'Не удалось запустить 3D. Проверь поддержку WebGL 2 и включи аппаратное ускорение браузера.'
  if (enter) enter.disabled = true
}
