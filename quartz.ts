import GardenSunrise from "./quartz/components/GardenSunrise"
import { loadQuartzConfig, loadQuartzLayout } from "./quartz/plugins/loader/config-loader"

export default await loadQuartzConfig()
const loadedLayout = await loadQuartzLayout()
const contentLayout = loadedLayout.byPageType.content ?? loadedLayout.defaults
contentLayout.afterBody = [...(contentLayout.afterBody ?? []), GardenSunrise]
export const layout = loadedLayout
