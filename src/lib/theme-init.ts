export const THEME_KEY = "ass.theme";

/** Runs in <head> before first paint so there is no flash of the wrong theme. */
export const THEME_INIT = `(function(){try{var p=localStorage.getItem("${THEME_KEY}")||"dark";var t=p==="system"?(matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"):p;document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme="dark";}})();`;

