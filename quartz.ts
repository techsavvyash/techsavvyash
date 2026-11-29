import { loadQuartzConfig, loadQuartzLayout } from "./quartz/plugins/loader/config-loader"
import * as ExternalPlugin from "./.quartz/plugins"

// Must run before loadQuartzConfig(). Keeps /get-in-touch out of the sidebar tree;
// it's linked from the homepage intro instead. The function is stringified
// and run in the browser, so it can't reference anything outside itself.
ExternalPlugin.Explorer({
  filterFn: (node) => node.slugSegment !== "tags" && node.slugSegment !== "get-in-touch",
})

const config = await loadQuartzConfig()
// Local proofreading only: `QUARTZ_DRAFTS=1 npx quartz build --serve` renders
// `draft: true` pages. Production never sets it, so drafts stay unpublished.
if (process.env.QUARTZ_DRAFTS === "1") {
  config.plugins.filters = config.plugins.filters.filter((f) => f.name !== "Drafts")
}
export default config
export const layout = await loadQuartzLayout()
