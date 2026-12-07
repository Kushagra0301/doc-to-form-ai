// Runs in <head> before the page paints, so the first frame already has the right theme.
// It also marks <html> when the intro preloader already played in this browser session.
// If the user picked a theme before, use it; otherwise follow the operating system.
export const themeScript = `(function(){try{var t=localStorage.getItem("theme");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.classList.toggle("dark",t==="dark");if(sessionStorage.getItem("preloader-seen")==="1")document.documentElement.classList.add("no-preloader")}catch(e){}})()`;
