const appearanceKey = "retrace.appearance.v1";
const systemDark = matchMedia("(prefers-color-scheme: dark)");
let appearance: string | null = null;
try {
  appearance = localStorage.getItem(appearanceKey);
} catch {}
function applyAppearance() {
  const dark =
    appearance === "dark" || (appearance !== "light" && systemDark.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content =
    dark ? "#191914" : "#F4F1E8";
  document
    .querySelector("#theme-switch")
    ?.setAttribute("aria-pressed", String(dark));
}
applyAppearance();
systemDark.addEventListener("change", applyAppearance);
document.addEventListener("DOMContentLoaded", () => {
  applyAppearance();
  document.querySelector("#theme-switch")!.addEventListener("click", () => {
    appearance =
      document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    try {
      localStorage.setItem(appearanceKey, appearance);
    } catch {}
    applyAppearance();
  });
});
