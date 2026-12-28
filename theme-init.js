(() => {
  try {
    const raw = localStorage.getItem("campusHubTheme");
    const pref = raw === "light" || raw === "dark" || raw === "system" ? raw : "dark";
    const resolved = pref === "system"
      ? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")
      : pref;
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.themePref = pref;
  } catch {
    document.documentElement.dataset.theme = "dark";
    document.documentElement.dataset.themePref = "dark";
  }
})();
