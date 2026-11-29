// Plain ESM so Quartz can load it without a build step.
// created  = first commit that added the file, following renames/moves
// modified = latest commit touching the file at its current path (a move counts)
// Frontmatter `created` / `modified` still win. Runs after CreatedModifiedDate.
import { execFile } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { promisify } from "node:util"
import { jsx } from "preact/jsx-runtime"

const run = promisify(execFile)

async function gitDates(file) {
  const real = fs.realpathSync(file)
  const { stdout } = await run("git", ["log", "--follow", "--format=%aI", "--", path.basename(real)], {
    cwd: path.dirname(real),
  })
  const lines = stdout.trim().split("\n").filter(Boolean)
  if (lines.length === 0) return null // untracked
  return { created: new Date(lines.at(-1)), modified: new Date(lines[0]) }
}

const GitDates = () => ({
  name: "GitDates",
  markdownPlugins(ctx) {
    return [
      () => {
        run("git", ["rev-parse", "--is-shallow-repository"], { cwd: ctx.argv.directory })
          .then(({ stdout }) => {
            if (stdout.trim() === "true")
              console.warn("git-dates: shallow clone, created dates will be wrong for older pages")
          })
          .catch(() => {})
        return async (_tree, file) => {
          const data = file.data
          if (!data.dates || !data.filePath) return
          let dates
          try {
            dates = await gitDates(data.filePath)
          } catch {
            return // not a git repo
          }
          if (!dates) return
          const fm = data.frontmatter ?? {}
          if (!fm.created) data.dates.created = dates.created
          if (!fm.modified) data.dates.modified = dates.modified
          data.fallbackDates = (data.fallbackDates ?? []).filter(
            (t) => t !== "created" && t !== "modified",
          )
        }
      },
    ]
  },
})

const fmt = (d, locale) =>
  d.toLocaleDateString(locale, { year: "numeric", month: "short", day: "2-digit" })

const time = (d, locale) => jsx("time", { datetime: d.toISOString(), children: fmt(d, locale) })

// Replaces @quartz-community/content-meta:
// "Apr 11, 2026 (last updated Apr 12, 2026), 3 min read"
const PostMeta = ({ fileData, cfg, displayClass }) => {
  const text = fileData.text
  if (!text) return null
  const locale = cfg.locale || "en-US"
  const { created, modified } = fileData.dates ?? {}
  const parts = []
  if (created) {
    const updated = modified && fmt(created, locale) !== fmt(modified, locale)
    parts.push(
      jsx("span", {
        children: updated
          ? [time(created, locale), " (last updated ", time(modified, locale), ")"]
          : time(created, locale),
      }),
    )
  }
  // same rule as reading-time: 200 words per minute, rounded up
  const words = text.trim().split(/\s+/).filter(Boolean).length
  parts.push(jsx("span", { children: `${Math.ceil(words / 200)} min read` }))
  return jsx("p", {
    "show-comma": true,
    class: ["content-meta", displayClass].filter(Boolean).join(" "),
    children: parts,
  })
}
PostMeta.css = `
.content-meta { margin-top: 0; color: var(--darkgray); }
.content-meta[show-comma=true] > *:not(:last-child) { margin-right: 8px; }
.content-meta[show-comma=true] > *:not(:last-child)::after { content: ","; }
`

const PostMetaConstructor = () => PostMeta

export default GitDates
export { PostMetaConstructor as PostMeta }
