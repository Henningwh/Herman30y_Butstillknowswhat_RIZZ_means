const downhillTime = 2480;
const jumpTime = 480;
const impactTime = 560;

export async function playSkiDescent(swap) {
  const overlay = document.getElementById("ski-descent");
  const hill = overlay.querySelector(".ski-hill");
  const skier = overlay.querySelector(".ski-character");
  const impact = overlay.querySelector(".ski-impact");
  const infoTab = document.querySelector('nav a[href="#info"]');
  const skipButton = overlay.querySelector(".ski-skip");
  let deadline;
  let ready;
  try {
    ready = await Promise.race([
      skier.querySelector("img").decode().then(() => true),
      new Promise(resolve => { deadline = setTimeout(() => resolve(false), 850); })
    ]);
  } catch {
    ready = false;
  } finally {
    clearTimeout(deadline);
  }
  if (!ready) return swap();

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
  const endOf = finished => Promise.race([finished.then(() => false), skipped]);
  function tabCenter() {
    const rect = infoTab.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }

  overlay.hidden = false;
  skipButton.focus({ preventScroll: true });
  try {
    const { clientWidth: width, clientHeight: height } = overlay;
    const { offsetWidth: skierWidth, offsetHeight: skierHeight } = skier;
    const target = tabCenter();
    const start = { x: Math.max(10, target.x - width * 0.54), y: height * 0.24 };
    const lip = { x: target.x - Math.min(width * 0.14, 105), y: target.y - 106 };
    const runs = [
      start,
      { x: start.x + (lip.x - start.x) * 0.26, y: start.y + (lip.y - start.y) * 0.18 },
      { x: start.x + (lip.x - start.x) * 0.57, y: start.y + (lip.y - start.y) * 0.55 },
      { x: start.x + (lip.x - start.x) * 0.80, y: start.y + (lip.y - start.y) * 0.84 },
      lip
    ];
    const underside = [...runs].reverse().map(({ x, y }, index) => ({ x: x + 21, y: y + (index === 0 ? 12 : 82) }));
    hill.style.clipPath = `polygon(${[...runs, ...underside].map(({ x, y }) => `${x}px ${y}px`).join(", ")})`;
    const pose = ({ x, y }, scale, angle) => ({
      transform: `translate(${x - skierWidth / 2}px, ${y - skierHeight * 0.84}px) rotate(${angle}deg) scale(${scale})`
    });

    animate(hill, [{ opacity: 0 }, { opacity: 1 }], 330);
    const launch = pose(lip, 0.86, 20);
    const downhill = animate(skier, [
      { ...pose(runs[0], 0.48, 4), opacity: 0 },
      { ...pose(runs[1], 0.63, 12), opacity: 1, offset: 0.29 },
      { ...pose(runs[2], 0.73, 18), opacity: 1, offset: 0.58 },
      { ...pose(runs[3], 0.79, 26), opacity: 1, offset: 0.82 },
      { ...launch, opacity: 1 }
    ], downhillTime, "ease-in");
    if (await endOf(downhill)) return;

    const hit = tabCenter();
    const contact = pose(hit, 0.42, 43);
    const jump = animate(skier, [
      launch,
      { ...pose({ x: (lip.x + hit.x) / 2, y: lip.y - 13 }, 0.70, -7), offset: 0.46 },
      contact
    ], jumpTime, "ease-in");
    if (await endOf(jump)) return;

    impact.style.left = `${hit.x}px`;
    impact.style.top = `${hit.y}px`;
    impact.classList.add("is-hit");
    for (let index = 0; index < 16; index++) {
      const snow = document.createElement("span");
      impact.append(snow);
      const angle = index * Math.PI / 8;
      const radius = 28 + (index % 5) * 10;
      animate(snow, [
        { transform: "scale(.6)", opacity: 1 },
        { transform: `translate(${Math.cos(angle) * radius}px, ${Math.sin(angle) * radius}px) scale(.15)`, opacity: 0 }
      ], 460);
    }
    animate(infoTab, [
      { transform: "scale(1)" },
      { transform: "translate(5px, 5px) rotate(12deg) scale(1.30, .73)", backgroundColor: "#77dfff", offset: 0.18 },
      { transform: "translate(-3px, -5px) rotate(-8deg) scale(.91, 1.20)", offset: 0.43 },
      { transform: "scale(1)" }
    ], impactTime);
    const recoil = animate(skier, [
      { ...contact, opacity: 1 },
      { ...pose({ x: hit.x - 35, y: hit.y - 27 }, 0.34, -24), opacity: 1, offset: 0.37 },
      { ...pose(hit, 0.05, 77), opacity: 0 }
    ], impactTime);
    animate(hill, [{ opacity: 1 }, { opacity: 0 }], impactTime);
    await endOf(recoil);
  } finally {
    events.abort();
    overlay.hidden = true;
    animations.forEach(animation => animation.cancel());
    impact.classList.remove("is-hit");
    impact.replaceChildren();
    swap();
    document.getElementById("info-heading").focus({ preventScroll: true });
  }
}
