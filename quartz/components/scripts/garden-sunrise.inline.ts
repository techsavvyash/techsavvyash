document.addEventListener("nav", () => {
  const canvas = document.querySelector<HTMLCanvasElement>(".garden-sunrise canvas")
  const button = document.querySelector<HTMLButtonElement>(".garden-sunrise button")
  const ctx = canvas?.getContext("2d")
  if (!ctx || !button) return

  const motion = matchMedia("(prefers-reduced-motion: reduce)")
  let sunriseFrame = 0

  const ridges = [
    [77, 73, 69, 75, 71, 74, 60, 68, 65, 73, 68, 74, 69, 72, 58, 67, 63, 73, 69, 76, 71],
    [89, 81, 84, 75, 80, 87, 83, 89, 78, 85, 81, 91, 85, 89, 77, 80, 85, 81, 87, 81, 87],
    [95, 92, 89, 92, 94, 90, 94, 96, 91, 95, 91, 90, 94, 92, 96, 89, 94, 92, 94, 91, 96],
  ]
  const ridgeColors = ["#682948", "#401d37", "#211424"]

  const drawSunrise = (progress: number) => {
    const glow = ctx.createLinearGradient(0, 0, 0, 94)
    glow.addColorStop(0, "#201224")
    glow.addColorStop(0.48, "#452038")
    glow.addColorStop(1, "#c34e49")
    ctx.fillStyle = "#201224"
    ctx.fillRect(0, 0, 320, 100)
    ctx.globalAlpha = 0.43 + progress * 0.57
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, 320, 100)
    ctx.globalAlpha = 1

    ctx.fillStyle = "#87354b"
    for (const [x, y, w] of [
      [38, 32, 34],
      [115, 23, 24],
      [246, 29, 30],
      [278, 43, 18],
    ]) {
      ctx.fillRect(x, y, w, 2)
      ctx.fillRect(x + 6, y - 2, w - 13, 2)
    }

    const centerY = Math.round(91 - progress * 44)
    ctx.fillStyle = "#ff9b4c"
    for (let y = -17; y <= 17; y++) {
      const halfWidth = Math.floor(Math.sqrt(18 ** 2 - y ** 2))
      ctx.fillRect(221 - halfWidth, centerY + y, halfWidth * 2 + 1, 1)
    }

    ridges.forEach((points, layer) => {
      ctx.fillStyle = ridgeColors[layer]
      for (let x = 0; x < 320; x += 2) {
        const position = (x / 320) * (points.length - 1)
        const index = Math.floor(position)
        const height = points[index] + (points[index + 1] - points[index]) * (position - index)
        const depth = (1 - progress) * (layer + 1) * 1.8
        const top = Math.round((height + depth) / 2) * 2
        ctx.fillRect(x, top, 2, 100 - top)
      }
    })
  }

  function playSunrise() {
    cancelAnimationFrame(sunriseFrame)
    if (motion.matches) {
      drawSunrise(1)
      return
    }
    const start = performance.now()
    function frame(time: number) {
      const progress = Math.max(0, Math.min((time - start) / 3400, 1))
      drawSunrise(progress * progress * (3 - 2 * progress))
      if (progress < 1) sunriseFrame = requestAnimationFrame(frame)
    }
    drawSunrise(0)
    sunriseFrame = requestAnimationFrame(frame)
  }

  drawSunrise(1)
  button.hidden = motion.matches
  button.addEventListener("click", playSunrise)
  const onMotionChange = () => {
    button.hidden = motion.matches
    if (motion.matches) {
      cancelAnimationFrame(sunriseFrame)
      drawSunrise(1)
    }
  }
  motion.addEventListener("change", onMotionChange)
  window.addCleanup(() => {
    cancelAnimationFrame(sunriseFrame)
    button.removeEventListener("click", playSunrise)
    motion.removeEventListener("change", onMotionChange)
  })
})
