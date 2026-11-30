const downhillTime = 3050;
const landingTime = 1050;

export async function playSkiDescent(swap) {
  const overlay = document.getElementById("ski-descent");
  const scene = overlay.querySelector(".ski-scene");
  const skier = overlay.querySelector(".ski-character");
  const skipButton = overlay.querySelector(".ski-skip");
  let deadline;
  let ready;
  try {
    ready = await Promise.race([
      Promise.all([scene.querySelector("img"), skier].map(image => image.decode())).then(() => true),
      new Promise(resolve => { deadline = setTimeout(() => resolve(false), 850); })
    ]);
  } catch {
    ready = false;
  } finally {
    clearTimeout(deadline);
  }
  if (!ready) return swap();

  let revealed = false;
  function revealInfo() {
    if (revealed) return;
    revealed = true;
    swap();
  }

  const events = new AbortController();
  const skipped = new Promise(resolve => {
    skipButton.addEventListener("click", () => resolve(true), { signal: events.signal });
    overlay.addEventListener("keydown", event => {
      if (event.key === "Escape" || event.key === "Tab") event.preventDefault();
      if (event.key === "Escape") resolve(true);
    }, { signal: events.signal });
  });
  const animations = [];
  const animate = (element, frames, duration, easing = "ease-out") => {
    const animation = element.animate(frames, { duration, easing, fill: "both" });
    animations.push(animation);
    const finished = animation.finished;
    finished.catch(() => {});
    return finished;
  };

  overlay.style.setProperty("--ski-duration", `${downhillTime}ms`);
  overlay.hidden = false;
  skipButton.focus({ preventScroll: true });
  try {
    const { clientWidth: width, clientHeight: height } = overlay;
    const { offsetWidth: skierWidth, offsetHeight: skierHeight } = skier;
    const pose = (x, y, scale, angle) => ({
      transform: `translate(${x - skierWidth / 2}px, ${y - skierHeight / 2}px) rotate(${angle}deg) scale(${scale})`
    });
    const lastPose = pose(width * 0.72, height * 0.70, 0.88, 9);
    animate(scene, [{ opacity: 0 }, { opacity: 1 }], 200);
    const descent = animate(skier, [
      { ...pose(width * 0.05, height * 0.29, 0.28, -12), opacity: 0 },
      { ...pose(width * 0.22, height * 0.38, 0.56, -8), opacity: 1, offset: 0.19 },
      { ...pose(width * 0.49, height * 0.52, 0.77, 7), opacity: 1, offset: 0.53 },
      { ...pose(width * 0.56, height * 0.61, 0.93, -8), opacity: 1, offset: 0.76 },
      { ...lastPose, opacity: 1 }
    ], downhillTime, "ease-in-out");

    if (await Promise.race([descent.then(() => false), skipped])) return;
    revealInfo();
    const bounds = document.getElementById("ski-landing").getBoundingClientRect();
    const targetX = Math.max(35, Math.min(width - 35, bounds.left + bounds.width / 2));
    const targetY = Math.max(35, Math.min(height - 65, bounds.top + bounds.height / 2));
    animate(scene, [{ opacity: 1 }, { opacity: 0 }], 590);
    const landing = animate(skier, [
      { ...lastPose, opacity: 1 },
      { ...pose(targetX + 24, targetY - 28, 0.37, -12), opacity: 1, offset: 0.68 },
      { ...pose(targetX, targetY, 0.035, 19), opacity: 0 }
    ], landingTime, "cubic-bezier(.35,.05,.5,1)");
    await Promise.race([landing, skipped]);
  } finally {
    events.abort();
    overlay.hidden = true;
    animations.forEach(animation => animation.cancel());
    revealInfo();
    document.getElementById("info-heading").focus({ preventScroll: true });
  }
}
