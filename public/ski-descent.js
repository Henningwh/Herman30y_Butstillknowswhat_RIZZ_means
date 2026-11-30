export async function playSkiDescent(swap) {
  const overlay = document.getElementById("ski-descent");
  const photo = overlay.querySelector("img");
  let deadline;
  try {
    const ready = await Promise.race([
      photo.decode().then(() => true),
      new Promise(resolve => { deadline = setTimeout(() => resolve(false), 1600); })
    ]);
    if (!ready) return swap();
  } catch {
    return swap();
  } finally {
    clearTimeout(deadline);
  }

  overlay.hidden = false;
  try {
    await overlay.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 185, easing: "ease-out" }).finished;
    const whiteout = overlay.querySelector(".ski-whiteout").getAnimations()[0];
    if (whiteout) await whiteout.finished;
    swap();
    await overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, easing: "ease-out" }).finished;
  } finally {
    overlay.hidden = true;
  }
}
