import GardenSunrise from "./quartz/components/GardenSunrise"
import { loadQuartzConfig, loadQuartzLayout } from "./quartz/plugins/loader/config-loader"

export let layout: Awaited<ReturnType<typeof loadQuartzLayout>>

export default await loadQuartzConfig(undefined, (loadedLayout) => {
  const contentLayout = loadedLayout.byPageType.content ?? loadedLayout.defaults
  contentLayout.afterBody = [...(contentLayout.afterBody ?? []), GardenSunrise]
  layout = loadedLayout
})
