// Plain ESM so Quartz can load it without a build step.
import { jsx, jsxs } from "preact/jsx-runtime"

const css = `
.resume-link {
  cursor: pointer;
  padding: 0;
  background: none;
  border: none;
  width: 20px;
  height: 32px;
  margin: 0;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.resume-link svg {
  width: 20px;
  height: 20px;
  stroke: var(--darkgray);
  transition: stroke 0.2s ease;
}
.resume-link:hover svg {
  stroke: var(--secondary);
}
`

const Resume = ({ displayClass }) =>
  jsx("a", {
    href: "/static/resume.pdf",
    target: "_blank",
    rel: "noopener noreferrer",
    class: ["resume-link", displayClass].filter(Boolean).join(" "),
    "aria-label": "Resume",
    children: jsxs("svg", {
      xmlns: "http://www.w3.org/2000/svg",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      viewBox: "0 0 24 24",
      "aria-hidden": "true",
      children: [
        jsx("title", { children: "Resume" }),
        jsx("path", { d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" }),
        jsx("polyline", { points: "14 2 14 8 20 8" }),
        jsx("line", { x1: "9", y1: "13", x2: "15", y2: "13" }),
        jsx("line", { x1: "9", y1: "17", x2: "15", y2: "17" }),
        jsx("line", { x1: "9", y1: "9", x2: "10", y2: "9" }),
      ],
    }),
  })
Resume.css = css

const ResumeConstructor = () => Resume
export { ResumeConstructor as Resume }
