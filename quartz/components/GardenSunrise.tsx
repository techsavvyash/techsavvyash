// @ts-ignore
import script from "./scripts/garden-sunrise.inline"
import { QuartzComponent } from "./types"

const GardenSunrise: QuartzComponent = ({ fileData }) =>
  fileData.slug === "index" ? (
    <div class="garden-sunrise">
      <button type="button" hidden>
        Replay sunrise
      </button>
      <canvas width={320} height={100} role="img" aria-label="Pixel sunrise behind layered hills">
        Pixel sunrise behind layered hills.
      </canvas>
    </div>
  ) : null

GardenSunrise.afterDOMLoaded = script
export default GardenSunrise
