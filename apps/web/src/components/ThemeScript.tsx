const THEME_SCRIPT = `
(function() {
  var root = document.documentElement;
  var theme = "light";
  try {
    var cookieTheme = document.cookie.match(/(?:^|;\\s*)teachify-theme=(dark|light)(?:;|$)/);
    var stored = JSON.parse(localStorage.getItem("ui-state") || "{}");
    var storedTheme = stored && stored.state && stored.state.theme;
    theme = cookieTheme ? cookieTheme[1] : (storedTheme === "dark" || storedTheme === "light" ? storedTheme : (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  } catch (e) {
    theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  root.classList.toggle("dark", theme === "dark");
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  try {
    var baseDomain = ${JSON.stringify(process.env.NEXT_PUBLIC_APP_BASE_DOMAIN ?? "")}.toLowerCase();
    var host = location.hostname.toLowerCase();
    var domain = baseDomain && (host === baseDomain || host.endsWith("." + baseDomain)) ? "; Domain=." + baseDomain : "";
    var secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = "teachify-theme=; Path=/; Max-Age=0; SameSite=Lax" + secure;
    document.cookie = "teachify-theme=" + theme + "; Path=/; Max-Age=31536000; SameSite=Lax" + domain + secure;
  } catch (e) {}
})();
`;

export function ThemeScript() {
  return (
    <script id="theme-bootstrap" dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
  );
}
