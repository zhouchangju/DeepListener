// Canvas needs resolved colors. Repaint on theme changes without reloading the audio.
export function waveTheme(element: HTMLElement, wave = "--wave-muted", progress = "--primary") {
  const style = getComputedStyle(element);
  const resolve = (value: string) =>
    value.startsWith("--") ? style.getPropertyValue(value).trim() : value;
  return { waveColor: resolve(wave), progressColor: resolve(progress) };
}

export function observeWaveTheme(repaint: () => void) {
  const observer = new MutationObserver(repaint);
  observer.observe(document.documentElement, { attributeFilter: ["class", "style"] });
  return () => observer.disconnect();
}
